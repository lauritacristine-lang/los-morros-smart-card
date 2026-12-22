import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, qrCodes, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, floor, publicSvc, resolveTenant, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const tokenOf = async (tableId: string) => (await db.select().from(qrCodes).where(eq(qrCodes.tableId, tableId)))[0].token;
const rowOf = async (tableId: string) => (await floor.floorView(ctxA)).tables.find((t) => t.id === tableId)!;

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("salón en vivo", () => {
  it("el llamado guarda el motivo, no se duplica y el celular ve cuánto lleva esperando", async () => {
    const table = A.tables[0];
    const token = await tokenOf(table.id);
    await publicSvc.publicCallWaiter(db, token, { reason: "help" });
    await publicSvc.publicCallWaiter(db, token, { reason: "help" }); // mismo motivo abierto: no se repite
    await publicSvc.publicCallWaiter(db, token, { reason: "cutlery" });
    await expectCode(publicSvc.publicCallWaiter(db, token, { reason: "fiesta" }), "VALIDATION_ERROR");

    const fl = await floor.floorView(ctxA);
    const mine = fl.calls.filter((c) => c.tableId === table.id);
    expect(mine.map((c) => c.reason).sort()).toEqual(["cutlery", "help"]);
    expect((await publicSvc.publicLive(db, token)).calls).toHaveLength(2);

    // Al atender, sale de abiertos, queda en atendidos con su hora de llamado y el celular deja de verlo
    await floor.attendCall(ctxA, mine.find((c) => c.reason === "help")!.id);
    const after = await floor.floorView(ctxA);
    const done = after.attended.find((a) => a.tableId === table.id && a.reason === "help")!;
    expect(done.createdAt).toBeTruthy();
    expect((await publicSvc.publicLive(db, token)).calls.map((c) => c.reason)).toEqual(["cutlery"]);
  });

  it("cada celular que abre el QR cuenta como comensal, el mesero corrige y al liberar se reinicia", async () => {
    const table = A.tables[2];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    expect((await rowOf(table.id)).occupiedAt).toBeTruthy();

    await publicSvc.publicHello(db, token, { deviceId: "celular-ana-123" });
    await publicSvc.publicHello(db, token, { deviceId: "celular-ana-123" }); // el mismo celular no cuenta dos veces
    await publicSvc.publicHello(db, token, { deviceId: "celular-luis-456" });
    expect((await rowOf(table.id)).guests).toBe(2);

    await floor.setGuestCount(ctxA, table.id, { guests: 4 });
    expect((await rowOf(table.id)).guests).toBe(4);
    await floor.setGuestCount(ctxA, table.id, { guests: null }); // vuelve a contar celulares
    expect((await rowOf(table.id)).guests).toBe(2);

    const occupiedAt = (await rowOf(table.id)).occupiedAt;
    await floor.setTableStatus(ctxA, table.id, { status: "ordered" }); // cambiar de estado no reinicia el tiempo en mesa
    expect((await rowOf(table.id)).occupiedAt).toEqual(occupiedAt);

    await floor.setTableStatus(ctxA, table.id, { status: "free" });
    const freed = await rowOf(table.id);
    expect(freed.guests).toBe(0);
    expect(freed.occupiedAt).toBeNull();
  });

  it("el consumo de la mesa suma sus pedidos sin pagar", async () => {
    const table = A.tables[3];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const o = await publicSvc.publicCreateOrder(db, token, { items: [{ productId: A.products[0].id, qty: 2 }] });
    expect((await rowOf(table.id)).consumo).toBe(Number(o.total));
  });
});
