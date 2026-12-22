import { and, desc, eq, gte, isNotNull, isNull, lt, lte, ne } from "drizzle-orm";
import { cashSessions, diningTables, orders, payments } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { fromCents, toCents } from "../money";
import { assertCan, requireModule } from "../permissions";
import { closeCashIn, openCashIn, parse, paymentIn } from "../schemas";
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
  if (!session) return { session: null, byMethod: {} as Record<string, number>, total: 0, expectedCash: 0, count: 0 };
  const pays = await ctx.db.select().from(payments).where(eq(payments.cashSessionId, session.id));
  const byMethod: Record<string, number> = {};
  for (const p of pays) byMethod[p.method] = fromCents(toCents(byMethod[p.method] ?? 0) + toCents(p.amount));
  const total = fromCents(pays.reduce((a, p) => a + toCents(p.amount), 0));
  return { session, byMethod, total, count: pays.length, expectedCash: fromCents(toCents(session.openingCash) + toCents(byMethod.cash ?? 0)) };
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
    .then((r) => r.map((x) => ({ ...x.o, tableNumber: x.tableNumber })));
}

export async function recordPayment(ctx: TenantContext, orderId: string, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "payments:record");
  const { method, discount, pin } = parse(paymentIn, input);
  const session = await openSession(ctx);
  if (!session) throw new AppError("CONFLICT", "Abre la caja antes de cobrar");
  const [o] = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), eq(orders.id, orderId)));
  if (!o) throw notFound("Pedido");
  if (o.payStatus === "paid") throw new AppError("CONFLICT", "Este pedido ya está pagado");
  if (o.status === "cancelled") throw new AppError("CONFLICT", "El pedido está cancelado");
  if (discount > 0) await checkPin(ctx, pin);
  if (toCents(discount) > toCents(o.total)) throw new AppError("VALIDATION_ERROR", "El descuento es mayor que el total");
  const amount = fromCents(toCents(o.total) - toCents(discount));
  const terminal = o.status === "served" || o.status === "delivered";

  return ctx.db.transaction(async (tx) => {
    const [row] = await tx.update(orders)
      .set({ payStatus: "paid", discount, total: amount, ...(terminal ? { closedAt: new Date() } : {}) })
      .where(and(eq(orders.id, orderId), ne(orders.payStatus, "paid"))).returning();
    if (!row) throw new AppError("CONFLICT", "Este pedido ya está pagado");
    const [p] = await tx.insert(payments).values({ ...scope(ctx), orderId, cashSessionId: session.id, method, amount, createdBy: ctx.userId }).returning();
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
