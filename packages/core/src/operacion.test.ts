import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, ingredients, integrations, outboxEvents, qrCodes, recipeItems, stations, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, createOutboxRunner, bar, branchesSvc, cash, floor, integrationsSvc, menu, ordersSvc, publicSvc, reportsSvc, resolveTenant, settings, type TenantContext } from "./index";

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

describe("mesa abierta", () => {
  it("con el ajuste apagado el QR vuelve a pedir en mesa libre", async () => {
    const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.tableId, A.tables[2].id));
    await expectCode(publicSvc.publicCreateOrder(db, qr.token, { items: [{ productId: A.products[0].id, qty: 1 }] }), "TABLE_CLOSED");
    await settings.updateBranchSettings(ctxA, { qrRequiresOpenTable: false });
    const o = await publicSvc.publicCreateOrder(db, qr.token, { items: [{ productId: A.products[0].id, qty: 1 }] });
    expect(o.tableId).toBe(A.tables[2].id);
    await settings.updateBranchSettings(ctxA, { qrRequiresOpenTable: true });
  });
});

describe("carta compartida entre sucursales", () => {
  let ctxN: TenantContext;
  let base: { id: string; name: string; price: number };
  it("la sucursal nueva ve la carta del catálogo sin copiarla", async () => {
    await branchesSvc.setSharedMenu(ctxA, { enabled: true });
    const b = await branchesSvc.createBranch(ctxA, { name: "Playa" });
    expect(b.copiedProducts).toBe(0);
    ctxN = await resolveTenant(db, A.owner.id, "a", b.slug);
    const m = await menu.listMenu(ctxN);
    expect(m.shared).toEqual({ enabled: true, isCatalog: false, catalogName: "Sucursal Centro" });
    expect(m.products.map((p) => p.id).sort()).toEqual(A.products.map((p) => p.id).sort());
    const p = m.products.find((x) => !x.variants.length)!;
    base = { id: p.id, name: p.name, price: Number(p.price) };
  });
  it("solo se edita en el catálogo; cada sucursal pone su precio y sus agotados", async () => {
    await expectCode(menu.saveProduct(ctxN, null, { name: "Nuevo", price: 10 }), "CONFLICT");
    await expectCode(menu.createCategory(ctxN, { name: "Otra" }), "CONFLICT");
    await menu.setBranchPrice(ctxN, base.id, { price: Number(base.price) + 20 });
    const m = await menu.listMenu(ctxN);
    const p = m.products.find((x) => x.id === base.id)!;
    expect(p.price).toBe(Number(base.price) + 20);
    expect(p.basePrice).toBe(Number(base.price));
    // El catálogo conserva su precio
    expect((await menu.listMenu(ctxA)).products.find((x) => x.id === base.id)!.price).toBe(Number(base.price));
    // Agotado solo en la sucursal nueva
    await menu.setAvailability(ctxN, base.id, false);
    expect((await menu.listMenu(ctxN)).products.find((x) => x.id === base.id)!.isAvailable).toBe(false);
    expect((await menu.listMenu(ctxA)).products.find((x) => x.id === base.id)!.isAvailable).toBe(true);
    await menu.setAvailability(ctxN, base.id, true);
  });
  it("el pedido cobra el precio de la sucursal, usa su estación y descuenta su insumo", async () => {
    const [srcStation] = await db.insert(stations).values({ organizationId: A.org.id, branchId: A.branch.id, name: "Parrilla" }).returning();
    const [localStation] = await db.insert(stations).values({ organizationId: A.org.id, branchId: ctxN.branchId, name: "parrilla " }).returning();
    await menu.saveProduct(ctxA, base.id, { name: base.name, price: Number(base.price), stationId: srcStation.id });
    const [srcIng] = await db.insert(ingredients).values({ organizationId: A.org.id, branchId: A.branch.id, name: "Tortilla", stock: 100 }).returning();
    const [localIng] = await db.insert(ingredients).values({ organizationId: A.org.id, branchId: ctxN.branchId, name: "Tortilla", stock: 50 }).returning();
    await db.insert(recipeItems).values({ organizationId: A.org.id, productId: base.id, ingredientId: srcIng.id, qty: 2 });
    const [t] = await floor.listTables(ctxN).then((x) => x.length ? x : floor.createTable(ctxN, { number: 1, seats: 4 }).then((r) => [r]));
    const o = await ordersSvc.createOrder(ctxN, { channel: "waiter", tableId: t.id, items: [{ productId: base.id, qty: 1 }] });
    expect(Number(o.subtotal)).toBe(Number(base.price) + 20);
    const full = await ordersSvc.getOrder(ctxN, o.id);
    expect(full.items[0].stationId).toBe(localStation.id);
    const [li] = await db.select().from(ingredients).where(eq(ingredients.id, localIng.id));
    const [si] = await db.select().from(ingredients).where(eq(ingredients.id, srcIng.id));
    expect(Number(li.stock)).toBe(48);
    expect(Number(si.stock)).toBe(100);
  });
  it("otra organización no puede usar la carta compartida ajena", async () => {
    await expectCode(ordersSvc.createOrder(ctxB, { channel: "waiter", tableId: B.tables[0].id, items: [{ productId: base.id, qty: 1 }] }), "VALIDATION_ERROR");
    await expectCode(menu.setBranchPrice(ctxB, base.id, { price: 1 }), "CONFLICT");
    await expectCode(branchesSvc.setSharedMenu({ ...ctxA, role: "admin" }, { enabled: false }), "FORBIDDEN");
    await expectCode(branchesSvc.setSharedMenu(ctxA, { enabled: true, catalogBranchId: B.branch.id }), "VALIDATION_ERROR");
  });
  it("al apagarla cada sucursal vuelve a su propia carta", async () => {
    await branchesSvc.setSharedMenu(ctxA, { enabled: false });
    const m = await menu.listMenu(await resolveTenant(db, A.owner.id, "a", ctxN.branchSlug));
    expect(m.products).toHaveLength(0);
    expect(m.shared.enabled).toBe(false);
  });
});

describe("integraciones por restaurante", () => {
  it("guarda cifrado, no devuelve el token y aísla por organización", async () => {
    process.env.ENCRYPTION_KEY = Buffer.alloc(32, 9).toString("base64");
    const st = await integrationsSvc.saveIntegration(ctxA, "ghl", { token: "pit-1234567890abcd", locationId: "LOC-A-123" });
    expect(st.providers.ghl.status).toBe("connected");
    expect(JSON.stringify(st)).not.toContain("pit-1234567890abcd");
    expect(st.providers.ghl.hint).toContain("abcd");
    const [row] = await db.select().from(integrations).where(eq(integrations.organizationId, A.org.id));
    expect(row.configEncrypted).not.toContain("pit-");
    expect(await integrationsSvc.loadCreds(db, A.org.id, "ghl")).toEqual({ token: "pit-1234567890abcd", locationId: "LOC-A-123" });
    expect(await integrationsSvc.loadCreds(db, B.org.id, "ghl")).toBeNull();
    expect((await integrationsSvc.listIntegrations(ctxB)).providers.ghl.status).toBe("sandbox");
  });
  it("solo el dueño la configura y valida los datos", async () => {
    await expectCode(integrationsSvc.saveIntegration({ ...ctxA, role: "admin" }, "ghl", { token: "x".repeat(20), locationId: "abcdef" }), "FORBIDDEN");
    await expectCode(integrationsSvc.saveIntegration(ctxA, "whatsapp", { token: "x".repeat(20), phoneNumberId: "abc" }), "VALIDATION_ERROR");
    await expectCode(integrationsSvc.saveIntegration(ctxA, "otro", {}), "VALIDATION_ERROR");
  });
  it("sin ENCRYPTION_KEY no guarda credenciales", async () => {
    const k = process.env.ENCRYPTION_KEY;
    delete process.env.ENCRYPTION_KEY;
    await expectCode(integrationsSvc.saveIntegration(ctxA, "ghl", { token: "x".repeat(20), locationId: "abcdef" }), "CONFLICT");
    expect(await integrationsSvc.loadCreds(db, A.org.id, "ghl")).toBeNull();
    process.env.ENCRYPTION_KEY = k;
  });
});

describe("mostrador, barra y reportes", () => {
  const item = () => ({ productId: A.products.find((p) => p.name !== "Agua fresca")!.id, qty: 2 });
  it("mostrador: sin caja no manda nada a cocina; con caja cobra y da número", async () => {
    await settings.updateBranchSettings(ctxA, { counterEnabled: true, tabsEnabled: true });
    const before = (await ordersSvc.listOrders(ctxA, { filter: "all" })).length;
    await expectCode(bar.counterSale(ctxA, { items: [item()], method: "cash" }), "CONFLICT");
    expect((await ordersSvc.listOrders(ctxA, { filter: "all" })).length).toBe(before);
    await cash.openCash(ctxA, { openingCash: 100 });
    const key = "venta-1";
    const r = await bar.counterSale(ctxA, { items: [item()], method: "card", customerName: "Luis", idempotencyKey: key });
    expect(r.order.payStatus).toBe("paid");
    expect(r.order.channel).toBe("counter");
    expect(r.order.status).toBe("in_kitchen");
    const again = await bar.counterSale(ctxA, { items: [item()], method: "card", idempotencyKey: key });
    expect(again.order.id).toBe(r.order.id); // reintento no cobra dos veces
  });
  it("barra: suma pedidos a la cuenta y cobra todo junto", async () => {
    const t = await bar.openTab(ctxA, { name: "Ana" });
    await ordersSvc.createOrder(ctxA, { channel: "waiter", tabId: t.id, items: [item()] });
    await ordersSvc.createOrder(ctxA, { channel: "waiter", tabId: t.id, items: [item()] });
    const [tab] = (await bar.listTabs(ctxA)).filter((x) => x.id === t.id);
    expect(tab.orders).toHaveLength(2);
    expect(tab.due).toBeGreaterThan(0);
    await expectCode(bar.closeTab(ctxA, t.id), "CONFLICT");
    const paid = await bar.payTab(ctxA, t.id, { method: "cash" });
    expect(paid.orders).toBe(2);
    expect(paid.amount).toBe(tab.due);
    expect((await bar.listTabs(ctxA)).some((x) => x.id === t.id)).toBe(false);
    await expectCode(ordersSvc.createOrder(ctxA, { channel: "waiter", tabId: t.id, items: [item()] }), "CONFLICT");
  });
  it("barra: aislamiento y permisos", async () => {
    const t = await bar.openTab(ctxA, { name: "Beto" });
    await expectCode(ordersSvc.createOrder(ctxB, { channel: "waiter", tabId: t.id, items: [{ productId: B.products[0].id, qty: 1 }] }), "CONFLICT");
    await expectCode(bar.payTab(ctxB, t.id, { method: "cash" }), "NOT_FOUND");
    await expectCode(bar.openTab({ ...ctxA, role: "kitchen" }, { name: "X" }), "FORBIDDEN");
    await expectCode(publicSvc.publicCreateOrder(db, "x", { items: [], tabId: t.id }), "NOT_FOUND");
  });
  it("reportes: suman lo cobrado; todas las sucursales solo para el dueño", async () => {
    // "Hoy" en la hora de la sucursal (México), no en UTC: de noche en México en UTC ya es el día siguiente
    const d = new Intl.DateTimeFormat("en-CA", { timeZone: "America/Mexico_City" }).format(new Date());
    const r = await reportsSvc.salesReport(ctxA, { from: d, to: d });
    expect(r.summary.sales).toBeGreaterThan(0);
    expect(r.byMethod.map((m) => m.method).sort()).toEqual(expect.arrayContaining(["card", "cash"]));
    expect(r.byChannel.some((c) => c.channel === "counter")).toBe(true);
    const sum = r.byDay.reduce((a, x) => a + x.sales, 0);
    expect(Math.round(sum * 100)).toBe(Math.round(r.summary.sales * 100));
    const org = await reportsSvc.salesReport(ctxA, { from: d, to: d, scope: "org" });
    expect(org.byBranch.length).toBeGreaterThan(1);
    await expectCode(reportsSvc.salesReport({ ...ctxA, role: "admin" }, { from: d, to: d, scope: "org" }), "FORBIDDEN");
    await expectCode(reportsSvc.salesReport({ ...ctxA, role: "waiter" }, { from: d, to: d }), "FORBIDDEN");
    await expectCode(reportsSvc.salesReport(ctxA, { from: "2020-01-01", to: d }), "VALIDATION_ERROR");
    expect((await reportsSvc.salesReport(ctxB, { from: d, to: d })).summary.sales).toBe(0);
  });
});

describe("cola de eventos dentro de la app", () => {
  it("procesa los eventos pendientes una sola vez", async () => {
    const pending = await db.select().from(outboxEvents).where(eq(outboxEvents.status, "pending"));
    expect(pending.length).toBeGreaterThan(0);
    const a = createOutboxRunner(db), b = createOutboxRunner(db);
    const [n1, n2] = await Promise.all([a.tick(), b.tick()]);
    let total = n1 + n2;
    for (let i = 0; i < 20; i++) { const n = await a.tick(); total += n; if (!n) break; }
    expect(total).toBe(pending.length);
    const left = await db.select().from(outboxEvents).where(eq(outboxEvents.status, "pending"));
    expect(left).toHaveLength(0);
    expect(await a.tick()).toBe(0);
  });
});
