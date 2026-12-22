import { and, desc, eq, gte, inArray, lt, ne, isNull } from "drizzle-orm";
import { diningTables, orderItems, orders, reviews, stations, zones } from "@fro/db";
import { fromCents, toCents } from "../money";
import { guard } from "../permissions";
import { inBranch, type TenantContext } from "../tenant";
import { onboardingSteps } from "./onboarding";
import { getBranchSettings } from "./settings";
import { DEFAULT_TZ, hourIn, localDate, todayStart } from "../local-day";

const delta = (a: number, b: number) => (b ? Math.round(((a - b) / b) * 100) : a ? 100 : 0);

async function window(ctx: TenantContext, from: Date, to: Date, tz: string) {
  const rows = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), gte(orders.createdAt, from), lt(orders.createdAt, to), ne(orders.status, "cancelled")));
  const sales = rows.filter((o) => o.payStatus === "paid").reduce((a, o) => a + toCents(o.total), 0);
  const customers = new Set(rows.map((o) => o.tableId ? `t${o.tableId}:${hourIn(o.createdAt, tz)}` : o.customerPhone ?? o.id)).size;
  return { rows, orders: rows.length, sales, customers, ticket: rows.length ? Math.round(sales / rows.length) : 0 };
}

export async function dashboard(ctx: TenantContext, days: 7 | 30 | 90 = 7) {
  guard(ctx, "dashboard", "dashboard:read");
  const settings = await getBranchSettings(ctx);
  // "Hoy" y "ayer" se cortan a medianoche de la sucursal, no del servidor
  const tz = settings.timezone || DEFAULT_TZ;
  const dayStart = (n = 0) => todayStart(tz, n);
  const [today, yest] = await Promise.all([window(ctx, dayStart(0), dayStart(1), tz), window(ctx, dayStart(-1), dayStart(0), tz)]);
  const range = await window(ctx, dayStart(-(days - 1)), dayStart(1), tz);
  const series = Array.from({ length: days }, (_, i) => {
    const from = dayStart(i - days + 1), to = dayStart(i - days + 2);
    const s = range.rows.filter((o) => o.payStatus === "paid" && o.createdAt >= from && o.createdAt < to).reduce((a, o) => a + toCents(o.total), 0);
    return { date: localDate(from, tz), sales: fromCents(s) };
  });

  const week = range.rows.filter((o) => o.createdAt >= dayStart(-6)).map((o) => o.id);
  const items = week.length ? await ctx.db.select().from(orderItems).where(inArray(orderItems.orderId, week)) : [];
  const topMap = new Map<string, { name: string; qty: number; sales: number }>();
  for (const i of items) {
    const t = topMap.get(i.name) ?? { name: i.name, qty: 0, sales: 0 };
    t.qty += i.qty;
    t.sales = fromCents(toCents(t.sales) + toCents(i.lineTotal));
    topMap.set(i.name, t);
  }
  const top = [...topMap.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);

  const [tables, zoneCount, stationCount, activity, revs] = await Promise.all([
    ctx.db.select({ status: diningTables.status }).from(diningTables).where(inBranch(ctx, diningTables)),
    ctx.db.$count(zones, inBranch(ctx, zones)),
    ctx.db.$count(stations, inBranch(ctx, stations)),
    ctx.db.select({ id: orders.id, number: orders.number, status: orders.status, channel: orders.channel, total: orders.total, createdAt: orders.createdAt, tableNumber: diningTables.number })
      .from(orders).leftJoin(diningTables, eq(diningTables.id, orders.tableId))
      .where(and(inBranch(ctx, orders), gte(orders.createdAt, dayStart(0)))).orderBy(desc(orders.createdAt)).limit(8),
    ctx.db.select().from(reviews).where(and(inBranch(ctx, reviews), isNull(reviews.productId), gte(reviews.createdAt, dayStart(-29)))).orderBy(desc(reviews.createdAt)),
  ]);
  const occupied = tables.filter((t) => t.status !== "free").length;
  return {
    currency: settings.currency,
    isOpen: settings.isOpen,
    kpis: {
      orders: { value: today.orders, delta: delta(today.orders, yest.orders) },
      sales: { value: fromCents(today.sales), delta: delta(today.sales, yest.sales) },
      customers: { value: today.customers, delta: delta(today.customers, yest.customers) },
      ticket: { value: fromCents(today.ticket), delta: delta(today.ticket, yest.ticket) },
    },
    series,
    rangeTotal: fromCents(series.reduce((a, s) => a + toCents(s.sales), 0)),
    floor: { total: tables.length, occupied, free: tables.length - occupied, zones: zoneCount, stations: stationCount },
    top,
    activity,
    reviews: {
      average: revs.length ? Math.round((revs.reduce((a, r) => a + r.rating, 0) / revs.length) * 10) / 10 : null,
      count: revs.length,
      private: revs.filter((r) => r.rating <= 3).slice(0, 5),
    },
    onboarding: await onboardingSteps(ctx),
  };
}
