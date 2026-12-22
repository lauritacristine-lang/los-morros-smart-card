import { and, desc, eq, ilike, isNull, or, sql } from "drizzle-orm";
import { diningTables, notifications, orders, paymentRequests, products } from "@fro/db";
import { assertCan } from "../permissions";
import { inMenu } from "../menu-scope";
import { inBranch, type TenantContext } from "../tenant";

export async function headerCounts(ctx: TenantContext) {
  const [oldClaims, requests, unread] = await Promise.all([
    ctx.db.$count(orders, and(inBranch(ctx, orders), eq(orders.payStatus, "claimed"))),
    ctx.db.$count(paymentRequests, and(inBranch(ctx, paymentRequests), eq(paymentRequests.status, "pending"))),
    ctx.db.$count(notifications, and(inBranch(ctx, notifications), isNull(notifications.readAt))),
  ]);
  return { claims: oldClaims + requests, unread };
}

export async function listNotifications(ctx: TenantContext) {
  return ctx.db.select().from(notifications).where(inBranch(ctx, notifications)).orderBy(desc(notifications.createdAt)).limit(30);
}

export async function markAllRead(ctx: TenantContext) {
  await ctx.db.update(notifications).set({ readAt: new Date() }).where(and(inBranch(ctx, notifications), isNull(notifications.readAt)));
  return { ok: true };
}

export async function search(ctx: TenantContext, q: string) {
  assertCan(ctx, "orders:read");
  const term = q.trim().slice(0, 60);
  if (term.length < 1) return { products: [], tables: [], orders: [] };
  const like = `%${term.replace(/[%_]/g, "")}%`;
  const num = Number(term.replace("#", ""));
  const [p, t, o] = await Promise.all([
    ctx.db.select({ id: products.id, name: products.name, price: products.price }).from(products).where(and(await inMenu(ctx, products), ilike(products.name, like))).limit(6),
    Number.isFinite(num) && num > 0
      ? ctx.db.select({ id: diningTables.id, number: diningTables.number, status: diningTables.status }).from(diningTables).where(and(inBranch(ctx, diningTables), eq(diningTables.number, num))).limit(3)
      : Promise.resolve([]),
    ctx.db.select({ id: orders.id, number: orders.number, status: orders.status, customerName: orders.customerName }).from(orders)
      .where(and(inBranch(ctx, orders), or(ilike(orders.customerName, like), Number.isFinite(num) && num > 0 ? eq(orders.number, num) : sql`false`)))
      .orderBy(desc(orders.createdAt)).limit(6),
  ]);
  return { products: p, tables: t, orders: o };
}
