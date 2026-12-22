/* Reportes de ventas por sucursal o de todo el restaurante (todas las sucursales).
 * Ventas = lo cobrado (tabla payments), por fecha de cobro. Pedidos = creados en el rango, sin cancelados. */
import { and, eq, gte, inArray, lt } from "drizzle-orm";
import { branches, orderItems, orders, payments } from "@fro/db";
import { AppError } from "../errors";
import { fromCents, toCents } from "../money";
import { assertCan, requireModule } from "../permissions";
import { parse, reportQueryIn } from "../schemas";
import type { TenantContext } from "../tenant";
import { getBranchSettings } from "./settings";
import { addDays, dayStart, hourIn } from "../local-day";

const DAY = 86_400_000;


export async function salesReport(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "dashboard");
  assertCan(ctx, "dashboard:read");
  const q = parse(reportQueryIn, input);
  if (q.scope === "org") assertCan(ctx, "branches:manage");
  const settings = await getBranchSettings(ctx);
  const tz = settings.timezone || "America/Mexico_City";
  // Los días se cortan a medianoche de la sucursal: el servidor puede estar en UTC
  const from = dayStart(q.from, tz);
  const to = dayStart(addDays(q.to, 1), tz);
  if (to <= from) throw new AppError("VALIDATION_ERROR", "La fecha final es anterior a la inicial");
  if (to.getTime() - from.getTime() > 367 * DAY) throw new AppError("VALIDATION_ERROR", "El rango máximo es de un año");

  const brs = await ctx.db.select({ id: branches.id, name: branches.name }).from(branches).where(eq(branches.organizationId, ctx.organizationId));
  const branchIds = q.scope === "org" ? brs.map((b) => b.id) : [ctx.branchId];

  const [pays, ords] = await Promise.all([
    ctx.db.select().from(payments).where(and(eq(payments.organizationId, ctx.organizationId), inArray(payments.branchId, branchIds), gte(payments.createdAt, from), lt(payments.createdAt, to))),
    ctx.db.select().from(orders).where(and(eq(orders.organizationId, ctx.organizationId), inArray(orders.branchId, branchIds), gte(orders.createdAt, from), lt(orders.createdAt, to))),
  ]);
  const live = ords.filter((o) => o.status !== "cancelled");
  const items = live.length ? await ctx.db.select().from(orderItems).where(inArray(orderItems.orderId, live.map((o) => o.id))) : [];

  const sales = pays.reduce((a, p) => a + toCents(p.amount), 0);
  const paidOrders = new Set(pays.map((p) => p.orderId)).size;
  const sum = <K extends string>(rows: { k: K; c: number }[]) => {
    const m = new Map<K, number>();
    for (const r of rows) m.set(r.k, (m.get(r.k) ?? 0) + r.c);
    return m;
  };

  const dates: string[] = [];
  for (let d = q.from; d <= q.to; d = addDays(d, 1)) dates.push(d);
  const byDay = dates.map((date) => {
    const a = dayStart(date, tz), b = dayStart(addDays(date, 1), tz);
    const p = pays.filter((x) => x.createdAt >= a && x.createdAt < b);
    return { date, sales: fromCents(p.reduce((s, x) => s + toCents(x.amount), 0)), orders: live.filter((o) => o.createdAt >= a && o.createdAt < b).length };
  });
  const channelOf = new Map(ords.map((o) => [o.id, o.channel]));
  const byChannel = [...sum(pays.map((p) => ({ k: channelOf.get(p.orderId) ?? "otro", c: toCents(p.amount) }))).entries()].map(([channel, c]) => ({ channel, sales: fromCents(c) }));
  const byMethod = [...sum(pays.map((p) => ({ k: p.method as string, c: toCents(p.amount) }))).entries()].map(([method, c]) => ({ method, sales: fromCents(c) })).sort((a, b) => b.sales - a.sales);
  const byBranch = brs.filter((b) => branchIds.includes(b.id)).map((b) => {
    const p = pays.filter((x) => x.branchId === b.id);
    const o = live.filter((x) => x.branchId === b.id);
    const s = p.reduce((a, x) => a + toCents(x.amount), 0);
    return { branchId: b.id, name: b.name, sales: fromCents(s), orders: o.length, ticket: o.length ? fromCents(Math.round(s / Math.max(1, new Set(p.map((x) => x.orderId)).size))) : 0 };
  }).sort((a, b) => b.sales - a.sales);
  const prod = new Map<string, { name: string; qty: number; sales: number }>();
  for (const i of items) {
    const t = prod.get(i.name) ?? { name: i.name, qty: 0, sales: 0 };
    t.qty += i.qty;
    t.sales += toCents(i.lineTotal);
    prod.set(i.name, t);
  }
  const topProducts = [...prod.values()].sort((a, b) => b.sales - a.sales).slice(0, 20).map((p) => ({ ...p, sales: fromCents(p.sales) }));
  const byHour = Array.from({ length: 24 }, (_, h) => ({ hour: h, orders: live.filter((o) => hourIn(o.createdAt, tz) === h).length }));

  return {
    currency: settings.currency,
    range: { from: q.from, to: q.to, scope: q.scope },
    summary: {
      sales: fromCents(sales),
      orders: live.length,
      paidOrders,
      ticket: paidOrders ? fromCents(Math.round(sales / paidOrders)) : 0,
      discounts: fromCents(live.reduce((a, o) => a + toCents(o.discount), 0)),
      cancelled: ords.length - live.length,
      unpaid: fromCents(live.filter((o) => o.payStatus !== "paid").reduce((a, o) => a + toCents(o.total), 0)),
    },
    byDay, byChannel, byMethod, byBranch, topProducts, byHour,
  };
}
