/** Cuenta de la mesa y pago dividido.
 *  Un pedido puede tener varios pagos parciales: lo que falta = total de pedidos abiertos − pagos ya registrados.
 *  El comensal pide pagar desde el QR (pendiente) y el mesero o la caja lo confirma o lo rechaza. */
import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import { diningTables, orderItems, orders, paymentRequests, payments, waiterCalls, type Executor, type PAYMENT_METHOD_KEYS } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit, notify } from "../events";
import { fromCents, pct, toCents } from "../money";
import { assertCan } from "../permissions";
import { confirmPayIn, parse, payRequestIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";
import { guestCounts, refreshTableStatus } from "./floor";
import { creditPaidOrder } from "./loyalty";
import { queueReceipt } from "./print";
import { openSession } from "./cash";

type Table = { id: string; number: number; guestCount: number | null };
const norm = (s: string | null | undefined) => (s ?? "").trim().toLocaleLowerCase("es");

/** Pedidos abiertos de la mesa con lo pagado de cada uno (en centavos) */
export async function openOrdersWithPaid(db: Executor, tableId: string) {
  const open = await db.select().from(orders)
    .where(and(eq(orders.tableId, tableId), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled"))).orderBy(asc(orders.createdAt));
  if (!open.length) return [];
  const paid = await db.select({ orderId: payments.orderId, c: sql<string>`coalesce(sum(${payments.amount}), 0)` }).from(payments)
    .where(inArray(payments.orderId, open.map((o) => o.id))).groupBy(payments.orderId);
  const byOrder = new Map(paid.map((p) => [p.orderId, toCents(Number(p.c))]));
  return open.map((o) => ({ ...o, paidCents: byOrder.get(o.id) ?? 0, totalCents: toCents(Number(o.total)) }));
}

/** Lo que falta por pagar de varios pedidos (para el salón y la caja) */
export async function paidByOrder(db: Executor, orderIds: string[]) {
  if (!orderIds.length) return new Map<string, number>();
  const rows = await db.select({ orderId: payments.orderId, c: sql<string>`coalesce(sum(${payments.amount}), 0)` }).from(payments)
    .where(inArray(payments.orderId, orderIds)).groupBy(payments.orderId);
  return new Map(rows.map((r) => [r.orderId, Number(r.c)]));
}

/** Cuenta completa de la mesa: pedidos con sus platos, total, pagado, falta y pagos pendientes de confirmar */
export async function tableBill(db: Executor, table: Table) {
  const open = await openOrdersWithPaid(db, table.id);
  const items = open.length ? await db.select().from(orderItems).where(inArray(orderItems.orderId, open.map((o) => o.id))) : [];
  const pendings = await db.select().from(paymentRequests).where(and(eq(paymentRequests.tableId, table.id), eq(paymentRequests.status, "pending")));
  const totalCents = open.reduce((a, o) => a + o.totalCents, 0);
  const paidCents = open.reduce((a, o) => a + o.paidCents, 0);
  const guests = (await guestCounts(db, [table])).get(table.id) ?? 0;
  return {
    open, items, pendings, guests,
    totalCents, paidCents, remainingCents: Math.max(0, totalCents - paidCents),
    pendingCents: pendings.reduce((a, p) => a + toCents(Number(p.amount)), 0),
  };
}

/** Consumo de un comensal: sus platos (por el nombre con que pidió) con el servicio y descuento proporcionales */
export function mineCents(bill: Awaited<ReturnType<typeof tableBill>>, payerName: string | null) {
  const me = norm(payerName);
  if (!me) return 0;
  let cents = 0;
  for (const o of bill.open) {
    const sub = toCents(Number(o.subtotal));
    const ratio = sub > 0 ? o.totalCents / sub : 1;
    const mine = bill.items.filter((i) => i.orderId === o.id && norm(i.dinerName) === me).reduce((a, i) => a + toCents(Number(i.lineTotal)), 0);
    cents += Math.round(mine * ratio);
  }
  return cents;
}

/** El comensal pide pagar. Una sola solicitud pendiente por celular: la nueva reemplaza a la anterior. */
export async function requestPayment(db: Executor, ctx: TenantContext, table: Table, input: unknown) {
  const q = parse(payRequestIn, input);
  return db.transaction(async (tx) => {
    const bill = await tableBill(tx, table);
    if (!bill.remainingCents) throw new AppError("CONFLICT", "Esta mesa no tiene cuenta pendiente");
    const mineBefore = bill.pendings.filter((p) => p.deviceId === q.deviceId);
    const othersPending = bill.pendingCents - mineBefore.reduce((a, p) => a + toCents(Number(p.amount)), 0);
    const available = bill.remainingCents - othersPending;
    if (available <= 0) throw new AppError("CONFLICT", "Ya hay pagos por confirmar que cubren toda la cuenta");

    let cents: number;
    if (q.mode === "all") cents = available;
    else if (q.mode === "equal") cents = Math.ceil(bill.totalCents / (q.parts ?? Math.max(1, bill.guests)));
    else if (q.mode === "mine") {
      if (!q.payerName) throw new AppError("VALIDATION_ERROR", "Escribe tu nombre para ver lo que pediste");
      const already = (await tx.select({ c: sql<string>`coalesce(sum(${payments.amount}), 0)` }).from(payments)
        .where(and(inArray(payments.orderId, bill.open.map((o) => o.id)), sql`lower(trim(${payments.payerName})) = ${norm(q.payerName)}`)))[0];
      cents = mineCents(bill, q.payerName) - toCents(Number(already?.c ?? 0));
      if (cents <= 0) throw new AppError("CONFLICT", "No encontramos platos pendientes a tu nombre");
    } else cents = toCents(q.amount ?? 0);
    if (cents <= 0) throw new AppError("VALIDATION_ERROR", "Escribe cuánto vas a pagar");
    if (q.mode === "custom" && cents > available) throw new AppError("VALIDATION_ERROR", `El monto es mayor que lo que falta por pagar (${fromCents(available)})`);
    cents = Math.min(cents, available);
    const tipCents = q.tip !== undefined ? toCents(q.tip) : pct(cents, q.tipPct ?? 0);

    if (mineBefore.length) await tx.delete(paymentRequests).where(inArray(paymentRequests.id, mineBefore.map((p) => p.id)));
    const [req] = await tx.insert(paymentRequests).values({
      ...scope(ctx), tableId: table.id, deviceId: q.deviceId, payerName: q.payerName, mode: q.mode,
      amount: fromCents(cents), tip: fromCents(tipCents), kind: q.kind,
    }).returning();
    // Que el mesero lo vea en el salón como "Pide la cuenta"
    const [call] = await tx.select({ id: waiterCalls.id }).from(waiterCalls)
      .where(and(eq(waiterCalls.tableId, table.id), eq(waiterCalls.reason, "bill"), isNull(waiterCalls.attendedAt)));
    if (!call) await tx.insert(waiterCalls).values({ organizationId: ctx.organizationId, branchId: ctx.branchId, tableId: table.id, reason: "bill" });
    await tx.update(diningTables).set({ waiterCallAt: new Date(), lastActivityAt: new Date() }).where(eq(diningTables.id, table.id));
    await refreshTableStatus(tx, ctx, table.id, { billRequested: true });
    const who = q.payerName ? ` (${q.payerName})` : "";
    await notify(tx, ctx, "payment_claim", `Mesa ${table.number}${who} quiere pagar ${fromCents(cents + tipCents).toFixed(2)}`, "caja");
    await emit(tx, ctx, "payment.requested", { tableId: table.id, requestId: req.id });
    return req;
  });
}

/** Pagos de este celular en la mesa (últimas 6 h), para que el comensal vea si ya se confirmó */
export async function devicePayments(db: Executor, tableId: string, deviceId: string | null) {
  if (!deviceId) return [];
  return db.select({ id: paymentRequests.id, status: paymentRequests.status, amount: paymentRequests.amount, tip: paymentRequests.tip, kind: paymentRequests.kind, createdAt: paymentRequests.createdAt, resolvedAt: paymentRequests.resolvedAt })
    .from(paymentRequests)
    .where(and(eq(paymentRequests.tableId, tableId), eq(paymentRequests.deviceId, deviceId), gt(paymentRequests.createdAt, sql`now() - interval '6 hours'`)))
    .orderBy(desc(paymentRequests.createdAt)).limit(3);
}

/** "Pagos por confirmar" del panel */
export async function pendingPayments(ctx: TenantContext) {
  assertCan(ctx, "orders:read");
  return ctx.db.select({ r: paymentRequests, tableNumber: diningTables.number }).from(paymentRequests)
    .innerJoin(diningTables, eq(diningTables.id, paymentRequests.tableId))
    .where(and(inBranch(ctx, paymentRequests), eq(paymentRequests.status, "pending")))
    .orderBy(asc(paymentRequests.createdAt))
    .then((rows) => rows.map((x) => ({ ...x.r, tableNumber: x.tableNumber })));
}

/** Reparte un abono entre los pedidos abiertos de la mesa (del más antiguo al más nuevo) y cierra los que quedan cubiertos */
export async function applyTablePayment(tx: Executor, ctx: TenantContext, tableId: string, p: { cents: number; tipCents: number; method: (typeof PAYMENT_METHOD_KEYS)[number]; payerName: string | null; requestId: string | null; cashSessionId: string }) {
  const open = await openOrdersWithPaid(tx, tableId);
  const remaining = open.reduce((a, o) => a + o.totalCents - o.paidCents, 0);
  if (p.cents > remaining) throw new AppError("CONFLICT", `El pago es mayor que lo que falta por pagar (${fromCents(remaining)})`);
  let left = p.cents;
  let tip = p.tipCents;
  const closed: string[] = [];
  for (const o of open) {
    if (left <= 0) break;
    const due = o.totalCents - o.paidCents;
    if (due <= 0) continue;
    const take = Math.min(due, left);
    left -= take;
    await tx.insert(payments).values({ ...scope(ctx), orderId: o.id, cashSessionId: p.cashSessionId, method: p.method, amount: fromCents(take), tip: fromCents(tip), payerName: p.payerName, requestId: p.requestId, createdBy: ctx.userId });
    tip = 0;
    if (take === due) {
      const terminal = o.status === "served" || o.status === "delivered";
      await tx.update(orders).set({ payStatus: "paid", claimedMethod: null, ...(terminal ? { closedAt: new Date() } : {}) }).where(eq(orders.id, o.id));
      closed.push(o.id);
    }
  }
  for (const id of closed) {
    await queueReceipt(tx, ctx, id, p.method);
    await creditPaidOrder(tx, ctx, id);
  }
  const fullyPaid = p.cents === remaining;
  if (fullyPaid) {
    // La cuenta quedó en cero: se cierra el "Pide la cuenta" (DeepPilot lo dejaba abierto)
    await tx.update(waiterCalls).set({ attendedAt: new Date(), attendedBy: ctx.userId })
      .where(and(eq(waiterCalls.tableId, tableId), eq(waiterCalls.reason, "bill"), isNull(waiterCalls.attendedAt)));
  }
  await refreshTableStatus(tx, ctx, tableId);
  return { fullyPaid, closedOrders: closed.length, remaining: fromCents(remaining - p.cents) };
}

export async function confirmPayment(ctx: TenantContext, id: string, input: unknown) {
  assertCan(ctx, "payments:record");
  const { method } = parse(confirmPayIn, input);
  const session = await openSession(ctx);
  if (!session) throw new AppError("CONFLICT", "Abre la caja antes de confirmar pagos");
  return ctx.db.transaction(async (tx) => {
    const [r] = await tx.update(paymentRequests).set({ status: "confirmed", method, resolvedBy: ctx.userId, resolvedAt: new Date() })
      .where(and(inBranch(ctx, paymentRequests), eq(paymentRequests.id, id), eq(paymentRequests.status, "pending"))).returning();
    if (!r) throw notFound("Pago por confirmar");
    const out = await applyTablePayment(tx, ctx, r.tableId, { cents: toCents(Number(r.amount)), tipCents: toCents(Number(r.tip)), method, payerName: r.payerName, requestId: r.id, cashSessionId: session.id });
    await audit(tx, ctx, "confirm", "payment_request", r.id, { amount: r.amount, tip: r.tip, method });
    await emit(tx, ctx, "payment.recorded", { tableId: r.tableId, requestId: r.id, method, amount: r.amount });
    return { request: r, ...out };
  });
}

export async function rejectPayment(ctx: TenantContext, id: string) {
  assertCan(ctx, "payments:record");
  const [r] = await ctx.db.update(paymentRequests).set({ status: "rejected", resolvedBy: ctx.userId, resolvedAt: new Date() })
    .where(and(inBranch(ctx, paymentRequests), eq(paymentRequests.id, id), eq(paymentRequests.status, "pending"))).returning();
  if (!r) throw notFound("Pago por confirmar");
  await audit(ctx.db, ctx, "reject", "payment_request", r.id, { amount: r.amount });
  return r;
}
