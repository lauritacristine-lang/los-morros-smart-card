import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, diningTables, ingredients, qrCodes, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import {
  AppError, canTransition, cash, dashboardSvc, floor, inventory, menu, ordersSvc, publicSvc, reservationsSvc, resolveTenant,
  settings, trivia, type TenantContext,
} from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let B: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
let ctxB: TenantContext;

const expectCode = async (p: Promise<unknown>, code: string) => {
  await expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
};
const as = (ctx: TenantContext, role: TenantContext["role"]): TenantContext => ({ ...ctx, role });

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  B = await seedOrganization(db, { slug: "b", name: "Org B", ownerEmail: "b@example.com", tables: 3 });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
  ctxB = await resolveTenant(db, B.owner.id, "b", "centro");
});

describe("máquina de estados de pedidos", () => {
  it("permite y bloquea transiciones", () => {
    expect(canTransition("qr", "new", "in_kitchen")).toBe(true);
    expect(canTransition("qr", "new", "served")).toBe(false);
    expect(canTransition("qr", "ready", "on_the_way")).toBe(false);
    expect(canTransition("delivery", "ready", "on_the_way")).toBe(true);
    expect(canTransition("qr", "served", "cancelled")).toBe(false);
  });
});

describe("aislamiento de tenants", () => {
  it("un usuario no entra a otra organización", async () => {
    await expectCode(resolveTenant(db, A.owner.id, "b", "centro"), "FORBIDDEN");
  });
  it("no lista ni edita mesas de otra organización", async () => {
    const tables = await floor.listTables(ctxA);
    expect(tables.every((t) => t.organizationId === A.org.id)).toBe(true);
    await expectCode(floor.updateTable(ctxA, B.tables[0].id, { seats: 2 }), "NOT_FOUND");
  });
  it("no puede pedir platos ni usar mesas de otra organización", async () => {
    await expectCode(ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[0].id, items: [{ productId: B.products[0].id, qty: 1 }] }), "VALIDATION_ERROR");
    await expectCode(ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: B.tables[0].id, items: [{ productId: A.products[0].id, qty: 1 }] }), "VALIDATION_ERROR");
  });
  it("no puede asignar una categoría ajena a un plato", async () => {
    const { categories } = await menu.listMenu(ctxB);
    await expectCode(menu.saveProduct(ctxA, null, { name: "X", price: 10, categoryId: categories[0].id }), "VALIDATION_ERROR");
  });
});

describe("permisos y módulos", () => {
  it("cocina no crea pedidos ni edita el menú", async () => {
    await expectCode(ordersSvc.createOrder(as(ctxA, "kitchen"), { channel: "waiter", tableId: A.tables[0].id, items: [{ productId: A.products[0].id, qty: 1 }] }), "FORBIDDEN");
    await expectCode(menu.saveProduct(as(ctxA, "waiter"), null, { name: "X", price: 10 }), "FORBIDDEN");
  });
  it("un módulo apagado bloquea su API", async () => {
    await expectCode(inventory.ingredientsCrud.list({ ...ctxA, modules: ctxA.modules.filter((m) => m !== "inventory") }), "MODULE_DISABLED");
  });
});

describe("flujo de pedido en mesa, caja y salón", () => {
  let orderId: string;
  const burger = () => A.products.find((p) => p.name === "Hamburguesa")!;

  it("calcula el total en el servidor con extras y servicio, y descuenta inventario", async () => {
    const { products } = await menu.listMenu(ctxA);
    const b = products.find((p) => p.name === "Hamburguesa")!;
    const [before] = await db.select().from(ingredients).where(eq(ingredients.id, A.ingredients.find((i) => i.name === "Pan de hamburguesa")!.id));
    const o = await ordersSvc.createOrder(ctxA, {
      channel: "waiter", tableId: A.tables[0].id,
      items: [{ productId: b.id, qty: 2, modifierIds: [b.modifiers[0].id], notes: "término medio" }],
    });
    orderId = o.id;
    expect(o.subtotal).toBe(430); // (190 + 25) × 2
    expect(o.service).toBe(43); // 10 %
    expect(o.total).toBe(473);
    expect(o.status).toBe("in_kitchen"); // mesero → directo a cocina
    const [after] = await db.select().from(ingredients).where(eq(ingredients.id, before.id));
    expect(after.stock).toBe(before.stock - 2);
    const [t] = await db.select().from(diningTables).where(eq(diningTables.id, A.tables[0].id));
    expect(t.status).toBe("ordered");
  });

  it("exige tamaño cuando el plato tiene variantes y rechaza agotados", async () => {
    const agua = A.products.find((p) => p.name === "Agua fresca")!;
    await expectCode(ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[1].id, items: [{ productId: agua.id, qty: 1 }] }), "VALIDATION_ERROR");
    await menu.setAvailability(ctxA, burger().id, false);
    await expectCode(ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[1].id, items: [{ productId: burger().id, qty: 1 }] }), "CONFLICT");
    await menu.setAvailability(ctxA, burger().id, true);
  });

  it("rechaza transiciones inválidas y pone la mesa en 'comida lista'", async () => {
    await expectCode(ordersSvc.transitionOrder(ctxA, orderId, { to: "served" }), "INVALID_TRANSITION");
    await ordersSvc.transitionOrder(ctxA, orderId, { to: "ready" });
    const [t] = await db.select().from(diningTables).where(eq(diningTables.id, A.tables[0].id));
    expect(t.status).toBe("food_ready");
  });

  it("no cobra sin caja abierta; cobra, libera la mesa y cuadra la caja", async () => {
    await expectCode(cash.recordPayment(ctxA, orderId, { method: "cash" }), "CONFLICT");
    await cash.openCash(ctxA, { openingCash: 500 });
    await expectCode(cash.openCash(ctxA, { openingCash: 1 }), "CONFLICT");
    await ordersSvc.transitionOrder(ctxA, orderId, { to: "served" });
    const r = await cash.recordPayment(ctxA, orderId, { method: "cash" });
    expect(r.order.payStatus).toBe("paid");
    await expectCode(cash.recordPayment(ctxA, orderId, { method: "cash" }), "CONFLICT");
    const [t] = await db.select().from(diningTables).where(eq(diningTables.id, A.tables[0].id));
    expect(t.status).toBe("free");
    const sum = await cash.cashSummary(ctxA);
    expect(sum.expectedCash).toBe(973);
  });

  it("descuento y anulación de pedido aceptado exigen PIN", async () => {
    const o = await ordersSvc.createOrder(ctxA, { channel: "waiter", tableId: A.tables[2].id, items: [{ productId: A.products[0].id, qty: 1 }] });
    await expectCode(ordersSvc.transitionOrder(ctxA, o.id, { to: "cancelled" }), "PIN_REQUIRED");
    await settings.setPin(ctxA, { pin: "4321" });
    await expectCode(ordersSvc.transitionOrder(ctxA, o.id, { to: "cancelled", pin: "0000" }), "PIN_REQUIRED");
    await expectCode(cash.recordPayment(ctxA, o.id, { method: "card", discount: 10 }), "PIN_REQUIRED");
    const c = await ordersSvc.transitionOrder(ctxA, o.id, { to: "cancelled", pin: "4321" });
    expect(c.status).toBe("cancelled");
    const [t] = await db.select().from(diningTables).where(eq(diningTables.id, A.tables[2].id));
    expect(t.status).toBe("free");
  });

  it("es idempotente con la misma clave", async () => {
    const body = { channel: "waiter", tableId: A.tables[3].id, items: [{ productId: A.products[0].id, qty: 1 }], idempotencyKey: "k-1" };
    const a = await ordersSvc.createOrder(ctxA, body);
    const b = await ordersSvc.createOrder(ctxA, body);
    expect(a.id).toBe(b.id);
  });

  it("cierra la caja con el efectivo esperado", async () => {
    const s = await cash.closeCash(ctxA, { countedCash: 970 });
    expect(s.expectedCash).toBe(973);
    expect((await cash.cashHistory(ctxA)).length).toBe(1);
  });

  it("el tablero de inicio refleja los pedidos", async () => {
    const d = await dashboardSvc.dashboard(ctxA, 7);
    expect(d.kpis.orders.value).toBeGreaterThan(0);
    expect(d.series).toHaveLength(7);
  });
});

describe("cliente por QR", () => {
  it("ve la carta, pide, llama, avisa 'Ya pagué' y reseña", async () => {
    const [qr] = await db.select().from(qrCodes).where(eq(qrCodes.tableId, A.tables[5].id));
    const view = await publicSvc.publicTable(db, qr.token);
    expect(view.table.number).toBe(6);
    expect(view.menu.products.length).toBeGreaterThan(0);
    expect(JSON.stringify(view)).not.toContain("pinHash");
    // Mesa libre: desde el QR se ve la carta pero no se puede pedir hasta que el equipo abre la mesa
    expect(view.canOrder).toBe(false);
    expect(view.table.closed).toBe(true);
    await expectCode(publicSvc.publicCreateOrder(db, qr.token, { items: [{ productId: A.products[0].id, qty: 1 }] }), "TABLE_CLOSED");
    await floor.setTableStatus(ctxA, A.tables[5].id, { status: "occupied" });
    expect((await publicSvc.publicTable(db, qr.token)).canOrder).toBe(true);
    const o = await publicSvc.publicCreateOrder(db, qr.token, { items: [{ productId: A.products[0].id, qty: 1 }], tableId: B.tables[0].id });
    expect(o.tableId).toBe(A.tables[5].id); // ignora la mesa que mande el cliente
    expect(o.channel).toBe("qr");
    await publicSvc.publicCallWaiter(db, qr.token);
    const fl = await floor.floorView(ctxA);
    expect(fl.calls.some((c) => c.number === 6)).toBe(true);
    await publicSvc.publicClaimPaid(db, qr.token, { method: "transfer" });
    expect((await cash.claimedPayments(ctxA)).length).toBe(1);
    const good = await publicSvc.publicReview(db, qr.token, { rating: 5 });
    expect(good.googleReviewUrl).toBe("https://example.com/resenas");
    const bad = await publicSvc.publicReview(db, qr.token, { rating: 2, comment: "lento" });
    expect(bad.googleReviewUrl).toBeNull();
  });
  it("rechaza un token inválido", async () => {
    await expectCode(publicSvc.publicTable(db, "no-existe"), "NOT_FOUND");
  });
});

describe("reservas, inventario y trivia", () => {
  it("sienta una reserva y no permite sentar dos veces en la misma mesa", async () => {
    const today = new Date().toISOString().slice(0, 10);
    const r = await reservationsSvc.createReservation(ctxA, { name: "Cliente Demo", partySize: 4, date: today, time: "20:00" });
    await reservationsSvc.updateReservationStatus(ctxA, r.id, { status: "seated", tableId: A.tables[7].id });
    const w = await reservationsSvc.addToWaitlist(ctxA, { name: "Espera Demo", partySize: 2 });
    await expectCode(reservationsSvc.resolveWaitlist(ctxA, w.id, "seat", A.tables[7].id), "CONFLICT");
  });
  it("recibir una orden de compra suma al stock una sola vez", async () => {
    const carne = A.ingredients.find((i) => i.name === "Carne molida")!;
    const low = await inventory.lowStock(ctxA);
    expect(low.some((i) => i.id === carne.id)).toBe(true);
    const po = await inventory.createPurchaseOrder(ctxA, { items: [{ ingredientId: carne.id, qty: 10, unitCost: 150 }] });
    const [before] = await db.select().from(ingredients).where(eq(ingredients.id, carne.id));
    await inventory.receivePurchaseOrder(ctxA, po.id);
    await expectCode(inventory.receivePurchaseOrder(ctxA, po.id), "CONFLICT");
    const [after] = await db.select().from(ingredients).where(eq(ingredients.id, carne.id));
    expect(after.stock).toBeCloseTo(before.stock + 10);
  });
  it("trivia: 5 preguntas al azar, una respuesta por mesa y ranking", async () => {
    const g = await trivia.openGame(ctxA, { prizePoints: 50 });
    expect(g.questionIds).toHaveLength(5);
    const pub = await trivia.publicGame(ctxA);
    expect(JSON.stringify(pub)).not.toContain("correctIndex");
    const r = await trivia.submitAnswers(ctxA, A.tables[0].id, { answers: [] });
    expect(r.score).toBe(0);
    await expectCode(trivia.submitAnswers(ctxA, A.tables[0].id, { answers: [] }), "CONFLICT");
    const fin = await trivia.finishGame(ctxA);
    expect(fin.winner?.number).toBe(1);
  });
});
