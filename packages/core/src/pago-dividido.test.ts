import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, orders, qrCodes, waiterCalls, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, bill, cash, floor, publicSvc, resolveTenant, toCents, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const tokenOf = async (tableId: string) => (await db.select().from(qrCodes).where(eq(qrCodes.tableId, tableId)))[0].token;
const account = async (token: string, device?: string) => publicSvc.publicLive(db, token, device ?? null);

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("cuenta y pago dividido", () => {
  it("sin caja abierta no se puede confirmar; rechazar no cobra nada; el mismo celular reemplaza su solicitud", async () => {
    const table = A.tables[0];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const o = await publicSvc.publicCreateOrder(db, token, { items: [{ productId: A.products[0].id, qty: 2 }] });

    await expectCode(publicSvc.publicPayRequest(db, token, { deviceId: "cel-ana-0001", mode: "custom", amount: Number(o.total) + 1, kind: "cash_table" }), "VALIDATION_ERROR");
    await publicSvc.publicPayRequest(db, token, { deviceId: "cel-ana-0001", mode: "custom", amount: 10, kind: "cash_table" });
    const r = await publicSvc.publicPayRequest(db, token, { deviceId: "cel-ana-0001", mode: "custom", amount: 20, kind: "cash_table" });
    const pend = (await bill.pendingPayments(ctxA)).filter((p) => p.tableId === table.id);
    expect(pend).toHaveLength(1); // la segunda reemplazó a la primera
    expect(Number(pend[0].amount)).toBe(20);
    // Pedir pagar abre el "Pide la cuenta" en el salón
    expect((await floor.floorView(ctxA)).calls.some((c) => c.tableId === table.id && c.reason === "bill")).toBe(true);

    await expectCode(bill.confirmPayment(ctxA, r.id, { method: "cash" }), "CONFLICT");
    await bill.rejectPayment(ctxA, r.id);
    const live = await account(token, "cel-ana-0001");
    expect(live.myPayments[0].status).toBe("rejected");
    expect(live.account.paid).toBe(0);
    expect(live.account.remaining).toBe(Number(o.total));
  });

  it("partes iguales, propina aparte y la mesa queda libre al pagar todo", async () => {
    await cash.openCash(ctxA, { openingCash: 100 });
    const table = A.tables[1];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const o = await publicSvc.publicCreateOrder(db, token, { items: [{ productId: A.products[0].id, qty: 3 }] });
    const total = toCents(Number(o.total));

    const r1 = await publicSvc.publicPayRequest(db, token, { deviceId: "cel-luis-0002", payerName: "Luis", mode: "equal", parts: 2, tipPct: 10, kind: "cash_table" });
    expect(toCents(Number(r1.amount))).toBe(Math.ceil(total / 2));
    expect(toCents(Number(r1.tip))).toBe(Math.round(Math.ceil(total / 2) * 0.1));
    const c1 = await bill.confirmPayment(ctxA, r1.id, { method: "cash" });
    expect(c1.fullyPaid).toBe(false);
    let live = await account(token, "cel-luis-0002");
    expect(live.myPayments[0].status).toBe("confirmed");
    expect(toCents(live.account.paid)).toBe(Math.ceil(total / 2));
    expect(toCents(live.account.remaining)).toBe(total - Math.ceil(total / 2));
    // En el salón el consumo ya descuenta lo abonado y la mesa no se puede liberar
    expect(toCents((await floor.floorView(ctxA)).tables.find((t) => t.id === table.id)!.consumo)).toBe(total - Math.ceil(total / 2));

    const r2 = await publicSvc.publicPayRequest(db, token, { deviceId: "cel-eva-0003", payerName: "Eva", mode: "all", tip: 15, kind: "cash_register" });
    expect(toCents(Number(r2.amount))).toBe(total - Math.ceil(total / 2));
    const c2 = await bill.confirmPayment(ctxA, r2.id, { method: "card" });
    expect(c2.fullyPaid).toBe(true);

    const [ord] = await db.select().from(orders).where(eq(orders.id, o.id));
    expect(ord.payStatus).toBe("paid");
    expect(Number(ord.total)).toBe(Number(o.total)); // la propina no cambia el total del pedido
    // El "Pide la cuenta" se cierra al quedar la cuenta en cero
    const open = await db.select().from(waiterCalls).where(eq(waiterCalls.tableId, table.id));
    expect(open.every((c) => c.attendedAt)).toBe(true);
    expect((await floor.floorView(ctxA)).tables.find((t) => t.id === table.id)!.status).toBe("free");

    const s = await cash.cashSummary(ctxA);
    expect(s.count).toBe(2);
    expect(s.countByMethod).toEqual({ cash: 1, card: 1 });
    expect(toCents(s.total)).toBe(total); // ventas sin propina
    expect(toCents(s.tips)).toBe(toCents(Number(r1.tip)) + 1500);
    // Debe haber = inicial + efectivo + propinas en efectivo
    expect(toCents(s.expectedCash)).toBe(10000 + Math.ceil(total / 2) + toCents(Number(r1.tip)));
  });

  it("lo que pedí: cada comensal paga sus platos por nombre", async () => {
    const table = A.tables[2];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const pA = A.products[0], pB = A.products[1];
    await publicSvc.publicCreateOrder(db, token, { items: [{ productId: pA.id, qty: 1, dinerName: "Ana" }, { productId: pB.id, qty: 2, dinerName: "Beto" }] });
    const live = await account(token);
    const ana = live.account.byDiner.find((d) => d.name === "Ana")!;
    const beto = live.account.byDiner.find((d) => d.name === "Beto")!;
    expect(toCents(ana.total) + toCents(beto.total)).toBeGreaterThanOrEqual(toCents(live.account.total) - 1);

    const r = await publicSvc.publicPayRequest(db, token, { deviceId: "cel-ana-0004", payerName: "ana", mode: "mine", kind: "cash_table" });
    expect(Number(r.amount)).toBe(ana.total);
    await bill.confirmPayment(ctxA, r.id, { method: "cash" });
    // Ana ya pagó lo suyo: no puede volver a pagar "lo que pedí"
    await expectCode(publicSvc.publicPayRequest(db, token, { deviceId: "cel-ana-0004", payerName: "Ana", mode: "mine", kind: "cash_table" }), "CONFLICT");
    await expectCode(publicSvc.publicPayRequest(db, token, { deviceId: "cel-x-0005", mode: "mine", kind: "cash_table" }), "VALIDATION_ERROR");
  });

  it("en caja se cobra solo lo que falta después de un abono, y las entradas y salidas cuadran el efectivo", async () => {
    const table = A.tables[3];
    const token = await tokenOf(table.id);
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const o = await publicSvc.publicCreateOrder(db, token, { items: [{ productId: A.products[2].id, qty: 1 }] });
    const r = await publicSvc.publicPayRequest(db, token, { deviceId: "cel-z-0006", mode: "custom", amount: 50, kind: "cash_table" });
    await bill.confirmPayment(ctxA, r.id, { method: "cash" });
    const unpaid = (await cash.unpaidOrders(ctxA)).find((u) => u.id === o.id)!;
    expect(unpaid.paid).toBe(50);
    const before = (await cash.cashSummary(ctxA)).expectedCash;
    const pay = await cash.recordPayment(ctxA, o.id, { method: "cash" });
    expect(Number(pay.payment.amount)).toBe(Number(o.total) - 50);
    // Cobrar el resto en caja libera la mesa y cierra su "Pide la cuenta"
    expect((await db.select().from(waiterCalls).where(eq(waiterCalls.tableId, table.id))).every((c) => c.attendedAt)).toBe(true);

    await cash.addCashMovement(ctxA, { kind: "in", amount: 200, reason: "Cambio del banco" });
    await cash.addCashMovement(ctxA, { kind: "out", amount: 80, reason: "Hielo" });
    await expectCode(cash.addCashMovement(ctxA, { kind: "out", amount: 0, reason: "Nada" }), "VALIDATION_ERROR");
    const s = await cash.cashSummary(ctxA);
    expect(s.cashIn).toBe(200);
    expect(s.cashOut).toBe(80);
    expect(toCents(s.expectedCash)).toBe(toCents(before) + toCents(Number(o.total) - 50) + 12000);
  });
});
