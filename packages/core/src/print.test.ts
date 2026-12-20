import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import net from "node:net";
import { createDb, printJobs, qrCodes, stations, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, cash, floor, ordersSvc, printSvc, publicSvc, resolveTenant, settings, type TenantContext } from "./index";
// @ts-expect-error módulo JS sin tipos
import { render, send } from "../../../tools/print-bridge/index.mjs";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let B: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
let ctxB: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  B = await seedOrganization(db, { slug: "b", name: "Org B", ownerEmail: "b@example.com", tables: 3 });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
  ctxB = await resolveTenant(db, B.owner.id, "b", "centro");
});

describe("impresión", () => {
  let token = "";
  let bar: string;
  it("sin impresoras no genera trabajos", async () => {
    for (const pr of (await floor.printersCrud.list(ctxA)) as { id: string }[]) await floor.printersCrud.remove(ctxA, pr.id);
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[0].id, items: [{ productId: A.products[0].id, qty: 1 }] });
    expect(await db.select().from(printJobs).where(eq(printJobs.orderId, o.id))).toHaveLength(0);
  });
  it("comanda por estación: cada impresora recibe solo sus platos", async () => {
    const [st] = await db.insert(stations).values({ organizationId: A.org.id, branchId: A.branch.id, name: "Barra" }).returning();
    bar = st.id;
    const general = (await floor.printersCrud.create(ctxA, { name: "Cocina", paper: "80mm", address: "127.0.0.1:9100" })) as { id: string };
    const barra = (await floor.printersCrud.create(ctxA, { name: "Barra", paper: "58mm", stationId: bar, address: "127.0.0.1:9101" })) as { id: string };
    await floor.printersCrud.create(ctxA, { name: "Caja", paper: "80mm", role: "receipt", address: "127.0.0.1:9102" });
    const drink = A.products.find((p) => p.name === "Agua fresca")!;
    const food = A.products.find((p) => p.name !== "Agua fresca")!;
    const { menu } = await import("./index");
    const full = (await menu.listMenu(ctxA)).products.find((p) => p.id === drink.id)!;
    await menu.saveProduct(ctxA, drink.id, { name: full.name, price: full.price, stationId: bar, variants: full.variants.map((v) => ({ name: v.name, priceDelta: v.priceDelta })) });
    const variantId = (await menu.listMenu(ctxA)).products.find((p) => p.id === drink.id)!.variants[0].id;
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[1].id, items: [{ productId: food.id, qty: 2, notes: "sin cebolla" }, { productId: drink.id, qty: 1, variantId }] });
    const jobs = await db.select().from(printJobs).where(eq(printJobs.orderId, o.id));
    expect(jobs).toHaveLength(2);
    const g = jobs.find((j) => j.printerId === general.id)!;
    const b = jobs.find((j) => j.printerId === barra.id)!;
    const text = (j: typeof g) => j.doc.lines.map((l) => l.text).join("\n");
    expect(text(g)).toContain(`2 x ${food.name}`);
    expect(text(g)).toContain("sin cebolla");
    expect(text(g)).not.toContain(drink.name);
    expect(text(b)).toContain(drink.name);
    expect(b.doc.paper).toBe("58mm");
  });
  it("el ticket sale al cobrar en la impresora de tickets", async () => {
    await cash.openCash(ctxA, { openingCash: 0 });
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[2].id, items: [{ productId: A.products[0].id, qty: 1 }] });
    await cash.recordPayment(ctxA, o.id, { method: "card" });
    const r = (await db.select().from(printJobs).where(eq(printJobs.orderId, o.id))).find((j) => j.kind === "receipt")!;
    const txt = r.doc.lines.map((l) => l.text).join("\n");
    expect(txt).toContain("TOTAL");
    expect(txt).toContain("Pagado con tarjeta");
    expect(txt).toContain("no es un comprobante fiscal");
  });
  it("el puente necesita token válido de su sucursal y no ve trabajos ajenos", async () => {
    await expectCode(printSvc.bridgeClaim(db, null), "UNAUTHENTICATED");
    await expectCode(printSvc.bridgeClaim(db, `${A.branch.id}.${"x".repeat(32)}`), "UNAUTHENTICATED");
    token = (await printSvc.rotateBridgeToken(ctxA)).token;
    const tokenB = (await printSvc.rotateBridgeToken(ctxB)).token;
    expect(await printSvc.bridgeClaim(db, tokenB)).toHaveLength(0);
    await expectCode(printSvc.rotateBridgeToken({ ...ctxA, role: "waiter" }), "FORBIDDEN");
    expect(JSON.stringify(await settings.publicBranchSettings(ctxA))).not.toContain("printBridgeTokenHash");
    const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.tableId, A.tables[3].id));
    expect(JSON.stringify(await publicSvc.publicTable(db, qr.token))).not.toContain("printBridge");
  });
  it("reclama, reporta, reintenta y marca fallido tras 5 intentos", async () => {
    const jobs = await printSvc.bridgeClaim(db, token);
    expect(jobs.length).toBeGreaterThanOrEqual(3);
    expect(jobs[0].printer?.address).toBeTruthy();
    expect(await printSvc.bridgeClaim(db, token)).toHaveLength(0); // ya están "imprimiendo"
    await printSvc.bridgeReport(db, token, jobs[0].id, { ok: true });
    const tokenB = (await printSvc.rotateBridgeToken(ctxB)).token;
    await expectCode(printSvc.bridgeReport(db, tokenB, jobs[1].id, { ok: true }), "NOT_FOUND");
    let st = "pending";
    for (let i = 0; i < 6 && st !== "failed"; i++) {
      st = (await printSvc.bridgeReport(db, token, jobs[1].id, { ok: false, error: "sin papel" })).status;
      if (st === "pending") await printSvc.bridgeClaim(db, token);
    }
    expect(st).toBe("failed");
    const status = await printSvc.printStatus(ctxA);
    expect(status.online).toBe(true);
    expect(status.recent.some((j) => j.status === "done")).toBe(true);
  });
  it("el puente traduce a ESC/POS y lo manda por TCP", async () => {
    const got: Buffer[] = [];
    const srv = net.createServer((s) => s.on("data", (d) => got.push(Buffer.from(d))));
    await new Promise<void>((r) => srv.listen(0, "127.0.0.1", () => r()));
    const port = (srv.address() as net.AddressInfo).port;
    const bytes = render({ paper: "80mm", lines: [{ text: "Ñandú #7", bold: true, big: true, align: "center" }] });
    await send(`127.0.0.1:${port}`, bytes);
    await new Promise((r) => setTimeout(r, 50));
    srv.close();
    const all = Buffer.concat(got);
    expect(all.subarray(0, 2)).toEqual(Buffer.from([0x1b, 0x40]));
    expect(all.includes(Buffer.from("Ñandú #7", "latin1"))).toBe(true);
    expect(all.subarray(-4)).toEqual(Buffer.from([0x1d, 0x56, 0x42, 0x00]));
    await expect(send("127.0.0.1:1", bytes, 1000)).rejects.toBeTruthy();
  });
});
