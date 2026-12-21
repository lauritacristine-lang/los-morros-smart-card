import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { createDb, orderItems, qrCodes, type DB } from "@fro/db";
import { migrate } from "../../db/src/migrate";
import { seedOrganization } from "../../db/src/seed";
import { AppError, floor, ordersSvc, publicSvc, resolveTenant, settings, type TenantContext } from "./index";

let db: DB;
let A: Awaited<ReturnType<typeof seedOrganization>>;
let ctxA: TenantContext;
const expectCode = async (p: Promise<unknown>, code: string) =>
  expect(p).rejects.toSatisfy((e: unknown) => e instanceof AppError && e.code === code);
const tokenOf = async (tableId: string) => (await db.select().from(qrCodes).where(eq(qrCodes.tableId, tableId)))[0].token;

beforeAll(async () => {
  db = createDb({ memory: true });
  await migrate(db);
  A = await seedOrganization(db, { slug: "a", name: "Org A", ownerEmail: "a@example.com" });
  ctxA = await resolveTenant(db, A.owner.id, "a", "centro");
});

describe("pedido compartido de la mesa", () => {
  it("con la mesa cerrada no se puede agregar", async () => {
    const token = await tokenOf(A.tables[0].id);
    await expectCode(publicSvc.publicCartAdd(db, token, { productId: A.products[0].id, dinerName: "Ana" }), "TABLE_CLOSED");
  });

  it("dos personas comparten el carrito, se envía una vez y cada plato dice quién lo pidió", async () => {
    const table = A.tables[1];
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const token = await tokenOf(table.id);
    const [p1, p2] = A.products;

    await publicSvc.publicCartAdd(db, token, { productId: p1.id, dinerName: "Ana" });
    await publicSvc.publicCartAdd(db, token, { productId: p1.id, dinerName: "Ana" }); // se suma a la misma línea
    await publicSvc.publicCartAdd(db, token, { productId: p2.id, dinerName: "Luis", notes: "sin cebolla" });
    const cart = await publicSvc.publicCart(db, token);
    expect(cart).toHaveLength(2);
    expect(cart.find((i) => i.dinerName === "Ana")!.qty).toBe(2);

    // Lo que ve otro celular de la misma mesa es lo mismo (vista completa)
    const view = await publicSvc.publicTable(db, token);
    expect(view.cart.map((i) => i.dinerName).sort()).toEqual(["Ana", "Luis"]);

    // Luis baja la cantidad de Ana: cualquiera en la mesa puede ajustar
    const ana = cart.find((i) => i.dinerName === "Ana")!;
    await publicSvc.publicCartUpdate(db, token, ana.id, { qty: 1 });
    expect((await publicSvc.publicCart(db, token)).find((i) => i.id === ana.id)!.qty).toBe(1);

    // Ambos tocan "Enviar" al mismo tiempo: solo sale un pedido
    const results = await Promise.allSettled([
      publicSvc.publicCartSend(db, token, { idempotencyKey: "envio-ana-123" }),
      publicSvc.publicCartSend(db, token, { idempotencyKey: "envio-luis-456" }),
    ]);
    const okOnes = results.filter((r) => r.status === "fulfilled");
    expect(okOnes).toHaveLength(1);
    const order = (okOnes[0] as PromiseFulfilledResult<{ id: string; tableId: string | null }>).value;
    expect(order.tableId).toBe(table.id);
    const rej = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(rej.reason).toBeInstanceOf(AppError);
    expect((rej.reason as AppError).code).toBe("CONFLICT");

    const items = await db.select().from(orderItems).where(eq(orderItems.orderId, order.id));
    expect(items.map((i) => [i.dinerName, i.qty, i.notes]).sort()).toEqual([["Ana", 1, null], ["Luis", 1, "sin cebolla"]]);
    expect(await publicSvc.publicCart(db, token)).toHaveLength(0);

    // Reintento del mismo envío (se cortó la red): devuelve el mismo pedido, no crea otro
    const winnerKey = results[0].status === "fulfilled" ? "envio-ana-123" : "envio-luis-456";
    const again = await publicSvc.publicCartSend(db, token, { idempotencyKey: winnerKey });
    expect(again.id).toBe(order.id);

    // La cuenta de la mesa muestra quién pidió cada plato
    const acc = (await publicSvc.publicTable(db, token)).account;
    expect(acc.orders[0].items.map((i) => i.dinerName).sort()).toEqual(["Ana", "Luis"]);
  });

  it("si el envío falla, el carrito vuelve intacto", async () => {
    const table = A.tables[2];
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    const token = await tokenOf(table.id);
    await publicSvc.publicCartAdd(db, token, { productId: A.products[0].id, dinerName: "Eva" });
    await settings.updateBranchSettings(ctxA, { isOpen: false });
    await expectCode(publicSvc.publicCartSend(db, token, { idempotencyKey: "cerrado-0001" }), "CONFLICT");
    await settings.updateBranchSettings(ctxA, { isOpen: true });
    const cart = await publicSvc.publicCart(db, token);
    expect(cart).toHaveLength(1);
    expect(cart[0].dinerName).toBe("Eva");
  });

  it("al liberar la mesa se descarta lo que no se envió", async () => {
    const table = A.tables[2];
    const token = await tokenOf(table.id);
    expect(await publicSvc.publicCart(db, token)).toHaveLength(1);
    await floor.setTableStatus(ctxA, table.id, { status: "free" });
    expect(await publicSvc.publicCart(db, token)).toHaveLength(0);
  });

  it("no se puede tocar el carrito de otra mesa", async () => {
    const t1 = await tokenOf(A.tables[1].id);
    await publicSvc.publicCartAdd(db, t1, { productId: A.products[0].id, dinerName: "Ana" });
    const [item] = await publicSvc.publicCart(db, t1);
    await floor.setTableStatus(ctxA, A.tables[3].id, { status: "occupied" });
    const t3 = await tokenOf(A.tables[3].id);
    await publicSvc.publicCartUpdate(db, t3, item.id, { qty: 0 });
    expect(await publicSvc.publicCart(db, t1)).toHaveLength(1);
  });

  it("el comensal ve avanzar su pedido: Enviado → Aceptado → Preparando → Listo → Entregado", async () => {
    const table = A.tables[4];
    await floor.setTableStatus(ctxA, table.id, { status: "occupied" });
    await settings.updateBranchSettings(ctxA, { autoAcceptOrders: false });
    const token = await tokenOf(table.id);
    await publicSvc.publicCartAdd(db, token, { productId: A.products[0].id, dinerName: "Eva" });
    const order = await publicSvc.publicCartSend(db, token, { idempotencyKey: "seguimiento-001" });
    const stage = async () => (await publicSvc.publicLive(db, token)).tracking.find((o) => o.id === order.id)?.stage;

    expect(await stage()).toBe(0);
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "in_kitchen" });
    expect(await stage()).toBe(1);
    await ordersSvc.startPreparing(ctxA, order.id);
    expect(await stage()).toBe(2);
    await expectCode(ordersSvc.startPreparing(ctxA, order.id), "CONFLICT"); // no se empieza dos veces
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "ready" });
    expect(await stage()).toBe(3);
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "served" });
    expect(await stage()).toBe(4); // entregado pero sin pagar: sigue a la vista

    const live = await publicSvc.publicLive(db, token);
    const t = live.tracking.find((o) => o.id === order.id)!;
    expect(t.items[0].dinerName).toBe("Eva");
    expect(t.times.accepted && t.times.preparing && t.times.ready).toBeTruthy();
  });

  it("si la cocina marca Listo sin pasar por Preparando, la línea de tiempo no se salta pasos", async () => {
    const table = A.tables[4];
    const token = await tokenOf(table.id);
    await publicSvc.publicCartAdd(db, token, { productId: A.products[0].id });
    const order = await publicSvc.publicCartSend(db, token, { idempotencyKey: "seguimiento-002" });
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "in_kitchen" });
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "ready" });
    const t = (await publicSvc.publicLive(db, token)).tracking.find((o) => o.id === order.id)!;
    expect(t.stage).toBe(3);
    expect(t.times.preparing).toBeTruthy();
  });

  it("la cocina solo ve lo que el encargado envió desde Pedidos, ordenado por cuándo entró", async () => {
    const table = A.tables[4];
    const token = await tokenOf(table.id);
    await publicSvc.publicCartAdd(db, token, { productId: A.products[0].id });
    const order = await publicSvc.publicCartSend(db, token, { idempotencyKey: "cocina-0001" });
    const inBoard = async () => (await ordersSvc.kitchenBoard(ctxA)).tickets.find((t) => t.id === order.id);
    expect(await inBoard()).toBeUndefined(); // sigue en Recibidos
    await ordersSvc.transitionOrder(ctxA, order.id, { to: "in_kitchen" });
    const t = await inBoard();
    expect(t?.startedAt).toBeNull(); // Por preparar
    expect((await ordersSvc.kitchenBoard(ctxA)).stats.oldestSince).toBeTruthy();
  });
});
