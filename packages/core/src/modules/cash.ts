import { and, desc, eq, gte, isNotNull, isNull, lt, lte, ne } from "drizzle-orm";
import { cashMovements, cashSessions, diningTables, orders, payments } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { fromCents, toCents } from "../money";
import { assertCan, requireModule } from "../permissions";
import { cashMoveIn, closeCashIn, openCashIn, parse, paymentIn } from "../schemas";
import { paidByOrder } from "./bill";
import { inBranch, scope, type TenantContext } from "../tenant";
import { queueReceipt } from "./print";
import { refreshTableStatus } from "./floor";
import { checkPin, getBranchSettings } from "./settings";
import { addDays, dayStart, DEFAULT_TZ } from "../local-day";
import { creditPaidOrder } from "./loyalty";

export async function openSession(ctx: TenantContext) {
  const [s] = await ctx.db.select().from(cashSessions).where(and(inBranch(ctx, cashSessions), isNull(cashSessions.closedAt)));
  return s ?? null;
}

export async function cashSummary(ctx: TenantContext) {
  requireModule(ctx, "cash");
  assertCan(ctx, "cash:read");
  const session = await openSession(ctx);
  const empty = { byMethod: {} as Record<string, number>, countByMethod: {} as Record<string, number>, tipsByMethod: {} as Record<string, number>, tips: 0, total: 0, expectedCash: 0, count: 0, movements: [] as (typeof cashMovements.$inferSelect)[], cashIn: 0, cashOut: 0 };
  if (!session) return { session: null, ...empty };
  const [pays, movements] = await Promise.all([
    ctx.db.select().from(payments).where(eq(payments.cashSessionId, session.id)),
    ctx.db.select().from(cashMovements).where(eq(cashMovements.cashSessionId, session.id)).orderBy(desc(cashMovements.createdAt)),
  ]);
  const add = (m: Record<string, number>, k: string, v: number) => { m[k] = fromCents(toCents(m[k] ?? 0) + toCents(v)); };
  const byMethod: Record<string, number> = {}, tipsByMethod: Record<string, number> = {}, countByMethod: Record<string, number> = {};
  // Un pago dividido entre varios pedidos se guarda en varias filas: se cuenta una vez por solicitud
  const seen = new Set<string>();
  for (const p of pays) {
    add(byMethod, p.method, Number(p.amount));
    if (Number(p.tip)) add(tipsByMethod, p.method, Number(p.tip));
    const key = p.requestId ?? p.id;
    if (!seen.has(key)) { seen.add(key); countByMethod[p.method] = (countByMethod[p.method] ?? 0) + 1; }
  }
  const total = fromCents(pays.reduce((a, p) => a + toCents(p.amount), 0));
  const tips = fromCents(pays.reduce((a, p) => a + toCents(p.tip), 0));
  const cashIn = fromCents(movements.filter((m) => m.kind === "in").reduce((a, m) => a + toCents(m.amount), 0));
  const cashOut = fromCents(movements.filter((m) => m.kind === "out").reduce((a, m) => a + toCents(m.amount), 0));
  // Debe haber = inicial + ventas en efectivo + propinas en efectivo + entradas − salidas
  const expectedCash = fromCents(toCents(session.openingCash) + toCents(byMethod.cash ?? 0) + toCents(tipsByMethod.cash ?? 0) + toCents(cashIn) - toCents(cashOut));
  return { session, byMethod, countByMethod, tipsByMethod, tips, total, count: seen.size, expectedCash, movements, cashIn, cashOut };
}

/** Entrada o salida de efectivo que no es venta: cambio, compra de insumos, retiro */
export async function addCashMovement(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "cash:operate");
  const m = parse(cashMoveIn, input);
  const session = await openSession(ctx);
  if (!session) throw new AppError("CONFLICT", "Abre la caja primero");
  const [row] = await ctx.db.insert(cashMovements).values({ ...scope(ctx), cashSessionId: session.id, kind: m.kind, amount: m.amount, reason: m.reason, createdBy: ctx.userId }).returning();
  await audit(ctx.db, ctx, m.kind === "in" ? "cash_in" : "cash_out", "cash_session", session.id, { amount: m.amount, reason: m.reason });
  return row;
}

export async function openCash(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "cash:operate");
  const { openingCash } = parse(openCashIn, input);
  if (await openSession(ctx)) throw new AppError("CONFLICT", "La caja ya está abierta");
  try {
    const [s] = await ctx.db.insert(cashSessions).values({ ...scope(ctx), openingCash, openedBy: ctx.userId }).returning();
    await audit(ctx.db, ctx, "open", "cash_session", s.id, { openingCash });
    return s;
  } catch {
    throw new AppError("CONFLICT", "La caja ya está abierta");
  }
}

export async function closeCash(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "cash:operate");
  const { countedCash, notes } = parse(closeCashIn, input);
  const { session, expectedCash } = await cashSummary(ctx);
  if (!session) throw new AppError("CONFLICT", "No hay caja abierta");
  const [s] = await ctx.db.update(cashSessions)
    .set({ closedAt: new Date(), closedBy: ctx.userId, countedCash, expectedCash, notes })
    .where(and(eq(cashSessions.id, session.id), isNull(cashSessions.closedAt))).returning();
  await audit(ctx.db, ctx, "close", "cash_session", session.id, { countedCash, expectedCash });
  return s;
}

export async function cashHistory(ctx: TenantContext, range: { from?: string; to?: string } = {}) {
  requireModule(ctx, "cash");
  assertCan(ctx, "cash:read");
  const cond = [inBranch(ctx, cashSessions), isNotNull(cashSessions.closedAt)];
  const tz = (await getBranchSettings(ctx)).timezone || DEFAULT_TZ;
  if (range.from) cond.push(gte(cashSessions.closedAt, dayStart(range.from, tz)));
  if (range.to) cond.push(lt(cashSessions.closedAt, dayStart(addDays(range.to, 1), tz)));
  return ctx.db.select().from(cashSessions).where(and(...cond)).orderBy(desc(cashSessions.closedAt)).limit(100);
}

/** Cuentas sin pagar (para cobrar en caja) */
export async function unpaidOrders(ctx: TenantContext) {
  assertCan(ctx, "cash:read");
  return ctx.db.select({ o: orders, tableNumber: diningTables.number }).from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
    .where(and(inBranch(ctx, orders), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")))
    .orderBy(desc(orders.createdAt))
    .then(async (r) => {
      const paid = await paidByOrder(ctx.db, r.map((x) => x.o.id));
      return r.map((x) => ({ ...x.o, tableNumber: x.tableNumber, paid: paid.get(x.o.id) ?? 0 }));
    });
}

export async function recordPayment(ctx: TenantContext, orderId: string, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "payments:record");
  const { method, discount, pin, tip } = parse(paymentIn, input);
  const session = await openSession(ctx);
  if (!session) throw new AppError("CONFLICT", "Abre la caja antes de cobrar");
  const [o] = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), eq(orders.id, orderId)));
  if (!o) throw notFound("Pedido");
  if (o.payStatus === "paid") throw new AppError("CONFLICT", "Este pedido ya está pagado");
  if (o.status === "cancelled") throw new AppError("CONFLICT", "El pedido está cancelado");
  if (discount > 0) await checkPin(ctx, pin);
  // Si la mesa ya abonó una parte (pago dividido), se cobra solo lo que falta
  const already = toCents((await paidByOrder(ctx.db, [orderId])).get(orderId) ?? 0);
  if (toCents(discount) > toCents(o.total) - already) throw new AppError("VALIDATION_ERROR", "El descuento es mayor que lo que falta por pagar");
  const newTotal = fromCents(toCents(o.total) - toCents(discount));
  const amount = fromCents(toCents(newTotal) - already);
  const terminal = o.status === "served" || o.status === "delivered";

  return ctx.db.transaction(async (tx) => {
    const [row] = await tx.update(orders)
      .set({ payStatus: "paid", discount, total: newTotal, ...(terminal ? { closedAt: new Date() } : {}) })
      .where(and(eq(orders.id, orderId), ne(orders.payStatus, "paid"))).returning();
    if (!row) throw new AppError("CONFLICT", "Este pedido ya está pagado");
    const [p] = await tx.insert(payments).values({ ...scope(ctx), orderId, cashSessionId: session.id, method, amount, tip, createdBy: ctx.userId }).returning();
    if (discount > 0) await audit(tx, ctx, "discount", "order", orderId, { discount });
    if (o.tableId) await refreshTableStatus(tx, ctx, o.tableId);
    await queueReceipt(tx, ctx, orderId, method);
    const earned = await creditPaidOrder(tx, ctx, orderId);
    await emit(tx, ctx, "payment.recorded", { orderId, method, amount });
    if (earned) return { order: row, payment: p, pointsEarned: earned.points };
    return { order: row, payment: p };
  });
}

/** "Pagos por confirmar": el cliente avisó "Ya pagué" */
export async function claimedPayments(ctx: TenantContext) {
  assertCan(ctx, "orders:read");
  return ctx.db.select({ o: orders, tableNumber: diningTables.number }).from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
    .where(and(inBranch(ctx, orders), eq(orders.payStatus, "claimed")))
    .then((r) => r.map((x) => ({ ...x.o, tableNumber: x.tableNumber })));
}
