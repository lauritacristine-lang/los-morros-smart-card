/* Mostrador y barra.
 * Mostrador: el cliente paga primero y el pedido entra a cocina con su número.
 * Barra: cuenta con el nombre del cliente, se van sumando pedidos y se cobra todo junto al final. */
import { and, asc, desc, eq, inArray, ne } from "drizzle-orm";
import { barTabs, orders } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { fromCents, toCents } from "../money";
import { assertCan, requireModule } from "../permissions";
import { counterSaleIn, parse, tabIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";
import { openSession, recordPayment } from "./cash";
import { createOrder } from "./orders";
import { getBranchSettings } from "./settings";

/** Venta en mostrador: valida la caja ANTES de mandar nada a cocina, crea el pedido y lo cobra. */
export async function counterSale(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "payments:record");
  const data = parse(counterSaleIn, input);
  const settings = await getBranchSettings(ctx);
  if (!settings.counterEnabled) throw new AppError("CONFLICT", "La venta en mostrador está apagada en Ajustes");
  if (!(await openSession(ctx))) throw new AppError("CONFLICT", "Abre la caja antes de cobrar");
  const order = await createOrder(ctx, { channel: "counter", items: data.items, customerName: data.customerName, notes: data.notes, idempotencyKey: data.idempotencyKey });
  if (order.payStatus === "paid") return { order, number: order.number }; // reintento con la misma clave
  const paid = await recordPayment(ctx, order.id, { method: data.method });
  return { order: paid.order, number: order.number };
}

export async function listTabs(ctx: TenantContext) {
  requireModule(ctx, "cash");
  assertCan(ctx, "orders:read");
  const tabs = await ctx.db.select().from(barTabs).where(and(inBranch(ctx, barTabs), eq(barTabs.status, "open"))).orderBy(asc(barTabs.createdAt));
  const ids = tabs.map((t) => t.id);
  const os = ids.length
    ? await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), inArray(orders.tabId, ids), ne(orders.status, "cancelled"))).orderBy(desc(orders.createdAt))
    : [];
  return tabs.map((t) => {
    const mine = os.filter((o) => o.tabId === t.id);
    const unpaid = mine.filter((o) => o.payStatus !== "paid");
    return {
      ...t,
      orders: mine.map((o) => ({ id: o.id, number: o.number, status: o.status, payStatus: o.payStatus, total: o.total, createdAt: o.createdAt })),
      total: fromCents(mine.reduce((a, o) => a + toCents(o.total), 0)),
      due: fromCents(unpaid.reduce((a, o) => a + toCents(o.total), 0)),
    };
  });
}

export async function openTab(ctx: TenantContext, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "orders:create");
  const { name } = parse(tabIn, input);
  const settings = await getBranchSettings(ctx);
  if (!settings.tabsEnabled) throw new AppError("CONFLICT", "Las cuentas de barra están apagadas en Ajustes");
  const [t] = await ctx.db.insert(barTabs).values({ ...scope(ctx), name, openedBy: ctx.userId }).returning();
  await audit(ctx.db, ctx, "open", "bar_tab", t.id, { name });
  return t;
}

async function getTab(ctx: TenantContext, id: string) {
  const [t] = await ctx.db.select().from(barTabs).where(and(inBranch(ctx, barTabs), eq(barTabs.id, id)));
  if (!t) throw notFound("Cuenta");
  return t;
}

/** Cobra todos los pedidos pendientes de la cuenta con un mismo método y la cierra. */
export async function payTab(ctx: TenantContext, id: string, input: unknown) {
  requireModule(ctx, "cash");
  assertCan(ctx, "payments:record");
  const t = await getTab(ctx, id);
  if (t.status !== "open") throw new AppError("CONFLICT", "Esa cuenta ya se cerró");
  if (!(await openSession(ctx))) throw new AppError("CONFLICT", "Abre la caja antes de cobrar");
  const method = (input as { method?: unknown })?.method;
  const pending = await ctx.db.select().from(orders)
    .where(and(inBranch(ctx, orders), eq(orders.tabId, id), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")));
  let paid = 0;
  for (const o of pending) {
    const r = await recordPayment(ctx, o.id, { method });
    paid += toCents(r.order.total);
  }
  await ctx.db.update(barTabs).set({ status: "closed", closedAt: new Date() }).where(eq(barTabs.id, id));
  await audit(ctx.db, ctx, "pay", "bar_tab", id, { orders: pending.length, amount: fromCents(paid) });
  return { ok: true, orders: pending.length, amount: fromCents(paid) };
}

/** Cierra una cuenta sin cobro (solo si no debe nada). */
export async function closeTab(ctx: TenantContext, id: string) {
  requireModule(ctx, "cash");
  assertCan(ctx, "payments:record");
  const t = await getTab(ctx, id);
  if (t.status !== "open") return { ok: true };
  const due = await ctx.db.$count(orders, and(inBranch(ctx, orders), eq(orders.tabId, id), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")));
  if (due) throw new AppError("CONFLICT", "La cuenta tiene pedidos sin cobrar");
  await ctx.db.update(barTabs).set({ status: "closed", closedAt: new Date() }).where(eq(barTabs.id, id));
  await audit(ctx.db, ctx, "close", "bar_tab", id);
  return { ok: true };
}
