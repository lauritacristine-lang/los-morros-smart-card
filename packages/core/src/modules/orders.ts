import { and, asc, desc, eq, gte, inArray, isNull, max, ne, sql } from "drizzle-orm";
import {
  barTabs,
  diningTables, ingredients, menuCategories, orderItems, orders, orderStatusHistory, productModifiers, products,
  productVariants, recipeItems, type Executor, type OrderStatus,
} from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit, notify } from "../events";
import { fromCents, pct, toCents } from "../money";
import { assertCan, requireModule } from "../permissions";
import { orderIn, parse, transitionIn } from "../schemas";
import { canTransition, cancelNeedsPin, isDelivery } from "../state/order";
import { effective, inMenu, localIngredientMap, localStationMap, overridesFor } from "../menu-scope";
import { inBranch, scope, type TenantContext } from "../tenant";
import { queueKitchenTickets } from "./print";
import { refreshTableStatus } from "./floor";
import { categoryOpen, localHHMM } from "./menu";
import { checkPin, getBranchSettings } from "./settings";
import { DEFAULT_TZ, todayStart } from "../local-day";

const CHANNEL_MODULE = { qr: "orders", waiter: "waiter_orders", counter: "orders", delivery: "delivery", takeaway: "delivery" } as const;

export async function createOrder(ctx: TenantContext, input: unknown, opts: { public?: boolean } = {}) {
  const data = parse(orderIn, input);
  requireModule(ctx, "orders");
  requireModule(ctx, CHANNEL_MODULE[data.channel]);
  if (!opts.public) assertCan(ctx, "orders:create");
  if (opts.public && data.channel !== "qr" && data.channel !== "delivery" && data.channel !== "takeaway")
    throw new AppError("FORBIDDEN", "Canal no permitido");

  const settings = await getBranchSettings(ctx);
  if (opts.public && !settings.isOpen) throw new AppError("CONFLICT", "El restaurante está cerrado en este momento");
  if (data.channel === "counter" && !settings.counterEnabled) throw new AppError("CONFLICT", "La venta en mostrador está apagada");
  if (opts.public && isDelivery(data.channel) && !settings.deliveryEnabled) throw new AppError("CONFLICT", "Los pedidos a domicilio no están activos");

  if (data.idempotencyKey) {
    const [dup] = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), eq(orders.idempotencyKey, data.idempotencyKey)));
    if (dup) return dup;
  }

  if (data.tabId) {
    if (opts.public) throw new AppError("FORBIDDEN", "Canal no permitido");
    if (!settings.tabsEnabled) throw new AppError("CONFLICT", "Las cuentas de barra están apagadas en Ajustes");
    const [tab] = await ctx.db.select().from(barTabs).where(and(inBranch(ctx, barTabs), eq(barTabs.id, data.tabId)));
    if (!tab) throw new AppError("VALIDATION_ERROR", "Cuenta inválida");
    if (tab.status !== "open") throw new AppError("CONFLICT", "Esa cuenta ya se cerró");
  }

  let tableNumber: number | null = null;
  if (data.tableId) {
    const [t] = await ctx.db.select().from(diningTables).where(and(inBranch(ctx, diningTables), eq(diningTables.id, data.tableId)));
    if (!t) throw new AppError("VALIDATION_ERROR", "Mesa inválida");
    tableNumber = t.number;
  }

  // Precios siempre desde la base de datos
  const ids = [...new Set(data.items.map((i) => i.productId))];
  const rawProds = await ctx.db.select().from(products).where(and(await inMenu(ctx, products), inArray(products.id, ids)));
  if (rawProds.length !== ids.length) throw new AppError("VALIDATION_ERROR", "Hay platos que no existen");
  const ov = await overridesFor(ctx, ids);
  const prods = rawProds.map((p) => effective(p, ov)); // precio y agotado de ESTA sucursal
  const stationOf = await localStationMap(ctx.db, ctx, prods.map((p) => p.stationId).filter((x): x is string => !!x));
  const cats = await ctx.db.select().from(menuCategories).where(await inMenu(ctx, menuCategories));
  const vars = await ctx.db.select().from(productVariants).where(inArray(productVariants.productId, ids));
  const mods = await ctx.db.select().from(productModifiers).where(inArray(productModifiers.productId, ids));
  const now = localHHMM(settings.timezone);

  const lines = data.items.map((i) => {
    const p = prods.find((x) => x.id === i.productId)!;
    if (!p.isAvailable) throw new AppError("CONFLICT", `${p.name} está agotado`);
    const cat = cats.find((c) => c.id === p.categoryId);
    if (cat && !categoryOpen(cat, now)) throw new AppError("CONFLICT", `${p.name} no está disponible a esta hora`);
    const pVars = vars.filter((v) => v.productId === p.id);
    let variant = null;
    if (i.variantId) {
      variant = pVars.find((v) => v.id === i.variantId);
      if (!variant) throw new AppError("VALIDATION_ERROR", `Tamaño inválido para ${p.name}`);
    } else if (pVars.length) {
      throw new AppError("VALIDATION_ERROR", `Elige un tamaño para ${p.name}`);
    }
    const chosen = i.modifierIds.map((mid) => {
      const m = mods.find((x) => x.id === mid && x.productId === p.id);
      if (!m) throw new AppError("VALIDATION_ERROR", `Extra inválido para ${p.name}`);
      return m;
    });
    const unit = toCents(p.price) + toCents(variant?.priceDelta ?? 0) + chosen.reduce((a, m) => a + toCents(m.priceDelta), 0);
    if (unit < 0) throw new AppError("VALIDATION_ERROR", "Precio inválido");
    return { p, variant, chosen, qty: i.qty, notes: i.notes ?? null, dinerName: i.dinerName ?? null, unit, line: unit * i.qty };
  });

  const subtotal = lines.reduce((a, l) => a + l.line, 0);
  const onSite = data.channel === "qr" || data.channel === "waiter";
  const service = onSite && settings.serviceEnabled ? pct(subtotal, settings.servicePct) : 0;
  const delivery = data.channel === "delivery" ? toCents(settings.deliveryFee) : 0;
  const direct = data.channel === "waiter" || data.channel === "counter" || settings.autoAcceptOrders;
  const status: OrderStatus = direct ? "in_kitchen" : "new";

  const order = await ctx.db.transaction(async (tx) => {
    const [{ n }] = await tx.select({ n: max(orders.number) }).from(orders).where(eq(orders.branchId, ctx.branchId));
    const [o] = await tx
      .insert(orders)
      .values({
        ...scope(ctx),
        number: (n ?? 0) + 1,
        channel: data.channel,
        tableId: data.tableId ?? null,
        customerName: data.customerName,
        customerPhone: data.customerPhone,
        address: data.address,
        notes: data.notes,
        status,
        subtotal: fromCents(subtotal),
        service: fromCents(service),
        deliveryFee: fromCents(delivery),
        total: fromCents(subtotal + service + delivery),
        createdBy: ctx.userId,
        acceptedAt: direct ? new Date() : null,
        idempotencyKey: data.idempotencyKey ?? null,
        tabId: data.tabId ?? null,
      })
      .returning();
    await tx.insert(orderItems).values(
      lines.map((l) => ({
        organizationId: ctx.organizationId,
        orderId: o.id,
        productId: l.p.id,
        stationId: l.p.stationId ? stationOf.get(l.p.stationId) ?? null : null,
        name: l.p.name,
        variantName: l.variant?.name ?? null,
        modifiers: l.chosen.map((m) => m.name),
        unitPrice: fromCents(l.unit),
        qty: l.qty,
        lineTotal: fromCents(l.line),
        notes: l.notes,
        dinerName: l.dinerName,
      })),
    );
    await tx.insert(orderStatusHistory).values({ organizationId: ctx.organizationId, orderId: o.id, fromStatus: null, toStatus: status, userId: ctx.userId });
    await adjustInventory(tx, ctx, lines.map((l) => ({ productId: l.p.id, qty: l.qty })), -1);
    if (o.tableId) await refreshTableStatus(tx, ctx, o.tableId);
    if (status === "in_kitchen") await queueKitchenTickets(tx, ctx, o.id);
    await emit(tx, ctx, "order.created", { orderId: o.id, number: o.number, channel: o.channel, total: o.total });
    if (opts.public) await notify(tx, ctx, "order", tableNumber ? `Pedido nuevo · Mesa ${tableNumber}` : `Pedido nuevo #${o.number}`, "pedidos");
    return o;
  });
  return order;
}

/** Descuenta (sign = -1) o devuelve (sign = 1) insumos según la receta */
async function adjustInventory(tx: Executor, ctx: TenantContext, lines: { productId: string; qty: number }[], sign: 1 | -1) {
  const ids = [...new Set(lines.map((l) => l.productId))];
  if (!ids.length) return;
  const recipe = await tx.select().from(recipeItems).where(and(eq(recipeItems.organizationId, ctx.organizationId), inArray(recipeItems.productId, ids)));
  const local = await localIngredientMap(tx, ctx, [...new Set(recipe.map((r) => r.ingredientId))]); // carta compartida: insumo del local por nombre
  const delta = new Map<string, number>();
  for (const l of lines) for (const r of recipe.filter((x) => x.productId === l.productId)) {
    const ing = local.get(r.ingredientId);
    if (ing) delta.set(ing, (delta.get(ing) ?? 0) + r.qty * l.qty);
  }
  for (const [ingredientId, qty] of delta)
    await tx.update(ingredients).set({ stock: sql`greatest(${ingredients.stock} + ${sign * qty}, 0)` }).where(and(inBranch(ctx, ingredients), eq(ingredients.id, ingredientId)));
}

export async function transitionOrder(ctx: TenantContext, id: string, input: unknown) {
  requireModule(ctx, "orders");
  assertCan(ctx, "orders:transition");
  const { to, pin } = parse(transitionIn, input);
  const [o] = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), eq(orders.id, id)));
  if (!o) throw notFound("Pedido");
  if (!canTransition(o.channel, o.status, to)) throw new AppError("INVALID_TRANSITION", `No se puede pasar de "${o.status}" a "${to}"`);
  if (to === "cancelled") {
    if (o.payStatus === "paid") throw new AppError("CONFLICT", "El pedido ya está pagado");
    if (cancelNeedsPin(o.status)) await checkPin(ctx, pin);
  }
  const now = new Date();
  const patch: Partial<typeof orders.$inferInsert> = { status: to };
  if (to === "in_kitchen") patch.acceptedAt = now;
  if (to === "ready") { patch.readyAt = now; if (!o.startedAt) patch.startedAt = now; }
  if (to === "cancelled" || ((to === "served" || to === "delivered") && o.payStatus === "paid")) patch.closedAt = now;

  return ctx.db.transaction(async (tx) => {
    const [row] = await tx.update(orders).set(patch).where(and(eq(orders.id, id), eq(orders.status, o.status))).returning();
    if (!row) throw new AppError("CONFLICT", "El pedido cambió, recarga la pantalla");
    await tx.insert(orderStatusHistory).values({ organizationId: ctx.organizationId, orderId: id, fromStatus: o.status, toStatus: to, userId: ctx.userId });
    if (to === "cancelled") {
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, id));
      await adjustInventory(tx, ctx, items.filter((i) => i.productId).map((i) => ({ productId: i.productId!, qty: i.qty })), 1);
      await audit(tx, ctx, "cancel", "order", id);
    }
    if (to === "in_kitchen") await queueKitchenTickets(tx, ctx, id);
    if (o.tableId) await refreshTableStatus(tx, ctx, o.tableId);
    await emit(tx, ctx, "order.status_changed", { orderId: id, from: o.status, to });
    return row;
  });
}

/** La cocina empieza a preparar un pedido ya aceptado: el comensal lo ve pasar a "Preparando". */
export async function startPreparing(ctx: TenantContext, id: string) {
  requireModule(ctx, "orders");
  assertCan(ctx, "orders:transition");
  const [row] = await ctx.db.update(orders).set({ startedAt: new Date() })
    .where(and(inBranch(ctx, orders), eq(orders.id, id), eq(orders.status, "in_kitchen"), isNull(orders.startedAt))).returning();
  if (!row) {
    const [o] = await ctx.db.select({ id: orders.id }).from(orders).where(and(inBranch(ctx, orders), eq(orders.id, id)));
    if (!o) throw notFound("Pedido");
    throw new AppError("CONFLICT", "El pedido cambió, recarga la pantalla");
  }
  return row;
}

export type OrderFilter = "all" | "active" | "served" | "cancelled" | "delivery";

export async function listOrders(ctx: TenantContext, opts: { filter?: OrderFilter; sinceHours?: number; limit?: number } = {}) {
  assertCan(ctx, "orders:read");
  const since = new Date(Date.now() - (opts.sinceHours ?? 24) * 3600_000);
  const rows = await ctx.db
    .select({ o: orders, tableNumber: diningTables.number })
    .from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
    .where(and(inBranch(ctx, orders), gte(orders.createdAt, since)))
    .orderBy(desc(orders.createdAt))
    .limit(opts.limit ?? 300);
  const ids = rows.map((r) => r.o.id);
  const items = ids.length ? await withImages(ctx, await ctx.db.select().from(orderItems).where(inArray(orderItems.orderId, ids))) : [];
  let list = rows.map((r) => ({ ...r.o, tableNumber: r.tableNumber, items: items.filter((i) => i.orderId === r.o.id) }));
  const f = opts.filter ?? "all";
  if (f === "active") list = list.filter((o) => ["new", "in_kitchen", "ready", "on_the_way"].includes(o.status));
  if (f === "served") list = list.filter((o) => o.status === "served" || o.status === "delivered");
  if (f === "cancelled") list = list.filter((o) => o.status === "cancelled");
  if (f === "delivery") list = list.filter((o) => isDelivery(o.channel));
  else list = list.filter((o) => !isDelivery(o.channel));
  return list;
}

export async function getOrder(ctx: TenantContext, id: string) {
  assertCan(ctx, "orders:read");
  const [row] = await ctx.db.select({ o: orders, tableNumber: diningTables.number }).from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId)).where(and(inBranch(ctx, orders), eq(orders.id, id)));
  if (!row) throw notFound("Pedido");
  const items = await ctx.db.select().from(orderItems).where(eq(orderItems.orderId, id));
  const history = await ctx.db.select().from(orderStatusHistory).where(eq(orderStatusHistory.orderId, id)).orderBy(asc(orderStatusHistory.at));
  return { ...row.o, tableNumber: row.tableNumber, items, history };
}

/** Inicio del día en la hora de la sucursal (el servidor puede estar en UTC) */
const startOfDay = async (ctx: TenantContext, offset = 0) => todayStart((await getBranchSettings(ctx)).timezone || DEFAULT_TZ, offset);
const minutes = (a: Date | null, b: Date | null) => (a && b ? (b.getTime() - a.getTime()) / 60000 : null);
const avg = (xs: (number | null)[]) => {
  const v = xs.filter((x): x is number => x !== null);
  return v.length ? Math.round(v.reduce((s, x) => s + x, 0) / v.length) : null;
};

export async function orderStats(ctx: TenantContext) {
  assertCan(ctx, "orders:read");
  const [d0, d1] = await Promise.all([startOfDay(ctx), startOfDay(ctx, -1)]);
  const today = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), gte(orders.createdAt, d0), ne(orders.status, "cancelled")));
  const yest = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), gte(orders.createdAt, d1), sql`${orders.createdAt} < ${d0}`, ne(orders.status, "cancelled")));
  const sales = (l: typeof today) => fromCents(l.filter((o) => o.payStatus === "paid").reduce((a, o) => a + toCents(o.total), 0));
  return {
    ordersToday: today.length,
    ordersYesterday: yest.length,
    salesToday: sales(today),
    salesYesterday: sales(yest),
    avgPrepMinutes: avg(today.map((o) => minutes(o.acceptedAt, o.readyAt))),
    lastHour: today.filter((o) => o.createdAt.getTime() > Date.now() - 3600_000).length,
  };
}

/** Agrega la foto del plato a cada línea (para las tarjetas de Pedidos y Cocina). */
async function withImages<T extends { productId: string | null }>(ctx: TenantContext, items: T[]) {
  const pids = [...new Set(items.map((i) => i.productId).filter((x): x is string => !!x))];
  if (!pids.length) return items.map((i) => ({ ...i, imageUrl: null as string | null }));
  const imgs = await ctx.db.select({ id: products.id, imageUrl: products.photoUrl }).from(products).where(inArray(products.id, pids));
  const m = new Map(imgs.map((x) => [x.id, x.imageUrl]));
  return items.map((i) => ({ ...i, imageUrl: (i.productId && m.get(i.productId)) || null }));
}

export async function kitchenBoard(ctx: TenantContext, stationId?: string | null) {
  requireModule(ctx, "kitchen_display");
  assertCan(ctx, "kitchen:read");
  const settings = await getBranchSettings(ctx);
  const active = await ctx.db
    .select({ o: orders, tableNumber: diningTables.number })
    .from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId))
    .where(and(inBranch(ctx, orders), inArray(orders.status, ["in_kitchen", "ready"])))
    .orderBy(asc(orders.acceptedAt), asc(orders.createdAt));
  const ids = active.map((a) => a.o.id);
  const items = ids.length ? await withImages(ctx, await ctx.db.select().from(orderItems).where(inArray(orderItems.orderId, ids))) : [];
  const tickets = active
    .map((a) => ({ ...a.o, tableNumber: a.tableNumber, items: items.filter((i) => i.orderId === a.o.id && (!stationId || i.stationId === stationId)) }))
    .filter((t) => t.items.length);
  const urgentMs = settings.kdsUrgentMinutes * 60_000;
  const urgent = tickets.filter((t) => t.status === "in_kitchen" && t.acceptedAt && Date.now() - t.acceptedAt.getTime() > urgentMs);
  const doneToday = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), gte(orders.readyAt, await startOfDay(ctx))));
  const pending = tickets.filter((t) => t.status !== "ready");
  const total = doneToday.length + pending.length;
  return {
    tickets,
    urgentIds: urgent.map((u) => u.id),
    stats: {
      inKitchen: tickets.filter((t) => t.status === "in_kitchen").length,
      readyToday: doneToday.length,
      avgPrepMinutes: avg(doneToday.map((o) => minutes(o.acceptedAt, o.readyAt))),
      oldestMinutes: pending.length ? Math.round((Date.now() - (pending[0].acceptedAt ?? pending[0].createdAt).getTime()) / 60000) : null,
      /** Desde cuándo espera la comanda más antigua (la pantalla lo muestra como reloj que corre). */
      oldestSince: pending.length ? (pending[0].acceptedAt ?? pending[0].createdAt) : null,
      progressPct: total ? Math.round((doneToday.length / total) * 100) : 100,
    },
    settings: { soundRepeats: settings.kdsSoundRepeats, urgentMinutes: settings.kdsUrgentMinutes },
  };
}
