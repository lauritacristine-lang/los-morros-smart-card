import { and, asc, desc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  branches, customers, diningTables, menuCategories, orderItems, orders, organizations, paymentMethods, productModifiers, products,
  productVariants, qrCodes, reviews, tableGuests, waiterCalls, zones, type DB,
} from "@fro/db";
import { AppError } from "../errors";
import { emit, notify } from "../events";
import { callIn, cartSendIn, claimPaidIn, dinerIn, helloIn, parse, productReviewIn, reviewIn, type CallReason } from "../schemas";
import { effective, inMenu, overridesFor } from "../menu-scope";
import { enabledModules, inBranch, type TenantContext } from "../tenant";
import { refreshTableStatus } from "./floor";
import { devicePayments, mineCents, requestPayment, tableBill } from "./bill";
import { fromCents } from "../money";
import { categoryOpen, localHHMM } from "./menu";
import { createOrder } from "./orders";
import { normalizePhone } from "./loyalty";
import * as tableCart from "./table-cart";
import { getBranchSettings, getBranding } from "./settings";
import { publicGame, submitAnswers } from "./trivia";

/** Contexto público: sin usuario, solo para operaciones de cliente sobre una mesa */
async function ctxFor(db: DB, organizationId: string, branchId: string): Promise<TenantContext> {
  const [o] = await db.select().from(organizations).where(eq(organizations.id, organizationId));
  const [b] = await db.select().from(branches).where(eq(branches.id, branchId));
  return { db, userId: null, membershipId: null, organizationId, organizationSlug: o.slug, branchId, branchSlug: b.slug, role: "waiter", modules: await enabledModules(db, organizationId) };
}

async function byToken(db: DB, token: string) {
  const [qr] = await db.select().from(qrCodes).where(and(eq(qrCodes.token, token), eq(qrCodes.active, true)));
  if (!qr?.tableId) throw new AppError("NOT_FOUND", "Este código QR no está activo");
  const ctx = await ctxFor(db, qr.organizationId, qr.branchId);
  const [table] = await db.select().from(diningTables).where(eq(diningTables.id, qr.tableId));
  return { ctx, table, qr };
}

async function publicMenu(ctx: TenantContext) {
  const settings = await getBranchSettings(ctx);
  const now = localHHMM(settings.timezone);
  const cats = (await ctx.db.select().from(menuCategories).where(await inMenu(ctx, menuCategories)).orderBy(asc(menuCategories.sort))).filter((c) => categoryOpen(c, now));
  const catIds = new Set(cats.map((c) => c.id));
  const rawProds = (await ctx.db.select().from(products).where(await inMenu(ctx, products)).orderBy(asc(products.sort), asc(products.name)))
    .filter((p) => !p.categoryId || catIds.has(p.categoryId));
  const ov = await overridesFor(ctx, rawProds.map((p) => p.id));
  const prods = rawProds.map((p) => effective(p, ov));
  const vars = await ctx.db.select().from(productVariants).where(eq(productVariants.organizationId, ctx.organizationId)).orderBy(asc(productVariants.sort));
  const mods = await ctx.db.select().from(productModifiers).where(eq(productModifiers.organizationId, ctx.organizationId)).orderBy(asc(productModifiers.sort));
  // "Lo más pedido": top 4 de los últimos 30 días
  const top = await ctx.db.select({ productId: orderItems.productId, qty: sql<number>`sum(${orderItems.qty})::int` }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(inBranch(ctx, orders), ne(orders.status, "cancelled"), sql`${orders.createdAt} > now() - interval '30 days'`))
    .groupBy(orderItems.productId).orderBy(sql`2 desc`).limit(4);
  const rv = await productReviews(ctx, prods.map((p) => p.id));
  return {
    categories: cats.map(({ id, name, description }) => ({ id, name, description })),
    products: prods.map((p) => ({
      id: p.id, categoryId: p.categoryId, name: p.name, description: p.description, price: p.price, compareAtPrice: p.compareAtPrice,
      spicyLevel: p.spicyLevel, isAvailable: p.isAvailable, photoUrl: p.photoUrl, videoUrl: p.videoUrl, ingredients: p.ingredients,
      allergens: p.allergens, tags: p.tags, rating: rv.get(p.id) ?? null,
      variants: vars.filter((v) => v.productId === p.id).map(({ id, name, priceDelta }) => ({ id, name, priceDelta })),
      modifiers: mods.filter((m) => m.productId === p.id).map(({ id, name, priceDelta }) => ({ id, name, priceDelta })),
    })),
    topProductIds: top.map((t) => t.productId).filter(Boolean) as string[],
  };
}

/** Calificación de cada plato (reseñas visibles) y las 5 más recientes con comentario. Solo con el módulo de reseñas. */
async function productReviews(ctx: TenantContext, ids: string[]) {
  const out = new Map<string, { avg: number; count: number; recent: { authorName: string | null; rating: number; comment: string; createdAt: Date }[] }>();
  if (!ids.length || !ctx.modules.includes("reviews")) return out;
  const visible = and(eq(reviews.organizationId, ctx.organizationId), inArray(reviews.productId, ids), eq(reviews.hidden, false));
  const [agg, recent] = await Promise.all([
    ctx.db.select({ productId: reviews.productId, avg: sql<number>`round(avg(${reviews.rating})::numeric, 1)::float`, count: sql<number>`count(*)::int` })
      .from(reviews).where(visible).groupBy(reviews.productId),
    ctx.db.select({ productId: reviews.productId, authorName: reviews.authorName, rating: reviews.rating, comment: reviews.comment, createdAt: reviews.createdAt })
      .from(reviews).where(and(visible, sql`${reviews.comment} is not null`)).orderBy(desc(reviews.createdAt)).limit(300),
  ]);
  for (const a of agg) if (a.productId) out.set(a.productId, { avg: Number(a.avg), count: a.count, recent: [] });
  for (const r of recent) {
    const o = r.productId ? out.get(r.productId) : null;
    if (o && o.recent.length < 5) o.recent.push({ authorName: r.authorName, rating: r.rating, comment: r.comment!, createdAt: r.createdAt });
  }
  return out;
}

/** Platos que esta mesa pidió en las últimas 12 horas: solo esos se pueden calificar desde su QR. */
const REVIEW_WINDOW = sql`now() - interval '12 hours'`;
async function reviewableProducts(ctx: TenantContext, tableId: string) {
  if (!ctx.modules.includes("reviews")) return [];
  const rows = await ctx.db.selectDistinct({ productId: orderItems.productId }).from(orderItems)
    .innerJoin(orders, eq(orders.id, orderItems.orderId))
    .where(and(eq(orders.tableId, tableId), ne(orders.status, "cancelled"), sql`${orders.createdAt} > ${REVIEW_WINDOW}`));
  return rows.map((r) => r.productId).filter(Boolean) as string[];
}

async function brandFor(ctx: TenantContext) {
  const [b, s, o] = await Promise.all([getBranding(ctx), getBranchSettings(ctx), ctx.db.select().from(organizations).where(eq(organizations.id, ctx.organizationId))]);
  return {
    name: b?.displayName ?? o[0].name, primaryColor: b?.primaryColor ?? "#0F766E", secondaryColor: b?.secondaryColor ?? null,
    logoUrl: b?.logoUrl ?? null, coverUrl: b?.coverUrl ?? null, displayFontUrl: b?.displayFontUrl ?? null, displayFonts: b?.displayFonts ?? [], serifFonts: b?.serifFonts ?? [], instagramUrl: b?.instagramUrl ?? null, welcome: b?.welcomeMessage ?? null, theme: b?.menuTheme ?? "crema",
    currency: s.currency, locale: s.locale, isOpen: s.isOpen,
  };
}

export async function publicTable(db: DB, token: string, deviceId: string | null = null) {
  const { ctx, table, qr } = await byToken(db, token);
  await db.update(qrCodes).set({ scans: sql`${qrCodes.scans} + 1` }).where(eq(qrCodes.id, qr.id));
  const [menu, brand, methods, account, trivia, reviewable, cart, tracking, calls, myPayments] = await Promise.all([
    publicMenu(ctx), brandFor(ctx),
    db.select().from(paymentMethods).where(and(inBranch(ctx, paymentMethods), eq(paymentMethods.enabled, true))).orderBy(asc(paymentMethods.sort)),
    tableAccount(db, table),
    ctx.modules.includes("trivia") ? publicGame(ctx) : Promise.resolve(null),
    reviewableProducts(ctx, table.id),
    tableCart.getCart(db, table),
    tableTracking(ctx, table.id),
    openCalls(db, table.id),
    devicePayments(db, table.id, deviceId),
  ]);
  const settings = await getBranchSettings(ctx);
  const tableClosed = settings.qrRequiresOpenTable && table.status === "free";
  // La zona de la mesa da el nombre ("Mesa 3 · Terraza") y el WiFi que ve el comensal
  const [zone] = table.zoneId ? await db.select().from(zones).where(eq(zones.id, table.zoneId)) : [];
  return {
    table: { number: table.number, status: table.status, closed: tableClosed, zone: zone?.name ?? null },
    wifi: zone?.wifiName ? { name: zone.wifiName, password: zone.wifiPassword ?? null } : null,
    brand, menu, account, trivia, reviewableProductIds: reviewable, cart, tracking, calls, myPayments,
    paymentMethods: methods.map(({ kind, label, details, url, imageUrl }) => ({ kind, label, details, url, imageUrl })),
    canOrder: ctx.modules.includes("orders") && brand.isOpen && !tableClosed,
    loyalty: ctx.modules.includes("loyalty") ? { orgSlug: ctx.organizationSlug } : null,
  };
}

/** Cuenta de la mesa para el comensal: total, ya pagado, falta por pagar y cuánto consumió cada nombre */
async function tableAccount(db: DB, table: { id: string; number: number; guestCount: number | null }) {
  const b = await tableBill(db, table);
  const names = [...new Set(b.items.map((i) => i.dinerName).filter((n): n is string => !!n))];
  return {
    orders: b.open.map((o) => ({ number: o.number, status: o.status, total: o.total, items: b.items.filter((i) => i.orderId === o.id).map(({ name, qty, lineTotal, variantName, dinerName }) => ({ name, qty, lineTotal, variantName, dinerName })) })),
    total: fromCents(b.totalCents),
    paid: fromCents(b.paidCents),
    remaining: fromCents(b.remainingCents),
    pending: fromCents(b.pendingCents),
    guests: b.guests,
    byDiner: names.map((name) => ({ name, total: fromCents(mineCents(b, name)) })),
    payStatus: b.open.some((o) => o.payStatus === "claimed") ? "claimed" : b.open.length ? "unpaid" : null,
  };
}

/** Etapas que ve el comensal: 0 Enviado · 1 Aceptado · 2 Preparando · 3 Listo · 4 Entregado (-1 cancelado). */
export function orderStage(o: { status: string; startedAt: Date | null }) {
  if (o.status === "cancelled") return -1;
  if (o.status === "new") return 0;
  if (o.status === "in_kitchen") return o.startedAt ? 2 : 1;
  if (o.status === "ready" || o.status === "on_the_way") return 3;
  return 4;
}

/** Pedidos de la mesa con su etapa, para la línea de tiempo en vivo.
 *  Entran los de las últimas 12 h que siguen abiertos o sin pagar; los cancelados se muestran 30 min. */
async function tableTracking(ctx: TenantContext, tableId: string) {
  const rows = await ctx.db.select().from(orders)
    .where(and(eq(orders.tableId, tableId), gt(orders.createdAt, sql`now() - interval '12 hours'`))).orderBy(asc(orders.createdAt));
  const cancelLimit = Date.now() - 30 * 60_000;
  const list = rows.filter((o) => o.status === "cancelled" ? o.createdAt.getTime() > cancelLimit && o.payStatus !== "paid" : !(o.payStatus === "paid" && (o.status === "served" || o.status === "delivered")));
  if (!list.length) return [];
  const items = await ctx.db.select().from(orderItems).where(inArray(orderItems.orderId, list.map((o) => o.id)));
  return list.map((o) => ({
    id: o.id, number: o.number, stage: orderStage(o),
    times: { sent: o.createdAt, accepted: o.acceptedAt, preparing: o.startedAt, ready: o.readyAt },
    items: items.filter((i) => i.orderId === o.id).map(({ productId, name, qty, variantName, dinerName }) => ({ productId, name, qty, variantName, dinerName })),
  }));
}

/** Llamados de la mesa que el mesero aún no atiende: el celular muestra cuánto lleva esperando. */
async function openCalls(db: DB, tableId: string) {
  return db.select({ reason: waiterCalls.reason, createdAt: waiterCalls.createdAt }).from(waiterCalls)
    .where(and(eq(waiterCalls.tableId, tableId), isNull(waiterCalls.attendedAt))).orderBy(asc(waiterCalls.createdAt));
}

/** Lo que cada celular de la mesa consulta cada pocos segundos: pedido compartido, avance de los pedidos y llamados abiertos. */
export async function publicLive(db: DB, token: string, deviceId: string | null = null) {
  const { ctx, table } = await byToken(db, token);
  const [cart, tracking, calls, account, myPayments] = await Promise.all([
    tableCart.getCart(db, table), tableTracking(ctx, table.id), openCalls(db, table.id), tableAccount(db, table), devicePayments(db, table.id, deviceId),
  ]);
  return { cart, tracking, calls, account, myPayments };
}

/** El comensal elige cuánto y cómo pagar; queda pendiente hasta que el mesero o la caja lo confirma */
export async function publicPayRequest(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  const r = await requestPayment(db, ctx, table, input);
  return { id: r.id, amount: r.amount, tip: r.tip, kind: r.kind, status: r.status };
}

/** Cada celular que abre la carta de la mesa cuenta como un comensal (una vez por visita). */
export async function publicHello(db: DB, token: string, input: unknown) {
  const { table } = await byToken(db, token);
  const { deviceId } = parse(helloIn, input);
  await db.insert(tableGuests).values({ tableId: table.id, deviceId }).onConflictDoNothing();
  return { ok: true };
}

/** El comensal se identifica con nombre y celular: queda como cliente del restaurante (uno por celular)
 * y ligado a su celular en esta mesa. No devuelve datos de un cliente que ya existía con ese número. */
export async function publicDiner(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  const { deviceId, name, phone: raw } = parse(dinerIn, input);
  const phone = normalizePhone(raw);
  const organizationId = ctx.organizationId;
  const sameNumber = sql`(${customers.phone} = ${phone} or right(${customers.phone}, 10) = ${phone.slice(-10)})`;
  let [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.organizationId, organizationId), sameNumber)).limit(1);
  if (!c) [c] = await db.insert(customers).values({ organizationId, name, phone }).onConflictDoNothing().returning({ id: customers.id });
  if (!c) [c] = await db.select({ id: customers.id }).from(customers).where(and(eq(customers.organizationId, organizationId), eq(customers.phone, phone))).limit(1);
  await db.insert(tableGuests).values({ tableId: table.id, deviceId, customerId: c.id })
    .onConflictDoUpdate({ target: [tableGuests.tableId, tableGuests.deviceId], set: { customerId: c.id } });
  return { ok: true };
}

/** Liga el pedido al cliente del celular que lo envió (si se identificó y el pedido aún no tiene cliente) */
async function linkSender(db: DB, tableId: string, orderId: string, deviceId: string | undefined) {
  if (!deviceId) return;
  const [g] = await db.select({ customerId: tableGuests.customerId, name: customers.name, phone: customers.phone }).from(tableGuests)
    .innerJoin(customers, eq(customers.id, tableGuests.customerId))
    .where(and(eq(tableGuests.tableId, tableId), eq(tableGuests.deviceId, deviceId)));
  if (!g?.customerId) return;
  await db.update(orders).set({ customerId: g.customerId, customerName: sql`coalesce(${orders.customerName}, ${g.name})`, customerPhone: sql`coalesce(${orders.customerPhone}, ${g.phone})` })
    .where(and(eq(orders.id, orderId), isNull(orders.customerId)));
}

export async function publicCreateOrder(db: DB, token: string, input: Record<string, unknown>) {
  const { ctx, table } = await byToken(db, token);
  const settings = await getBranchSettings(ctx);
  if (settings.qrRequiresOpenTable && table.status === "free")
    throw new AppError("TABLE_CLOSED", "Pide a tu mesero que abra la mesa para poder ordenar desde aquí.");
  const order = await createOrder(ctx, { ...input, channel: "qr", tableId: table.id }, { public: true });
  await linkSender(db, table.id, order.id, typeof input.deviceId === "string" ? input.deviceId : undefined);
  return order;
}

/* Pedido compartido de la mesa (ver table-cart.ts) */
export async function publicCart(db: DB, token: string) {
  const { table } = await byToken(db, token);
  return tableCart.getCart(db, table);
}
export async function publicCartAdd(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  return tableCart.addToCart(ctx, table, input);
}
export async function publicCartUpdate(db: DB, token: string, itemId: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  return tableCart.updateCartItem(ctx, table, itemId, input);
}
export async function publicCartSend(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  const order = await tableCart.sendCart(ctx, table, input);
  await linkSender(db, table.id, order.id, parse(cartSendIn, input).deviceId);
  return order;
}

const CALL_TEXT: Record<CallReason, string> = { call: "llama al mesero", bill: "pide la cuenta", cutlery: "pide cubiertos o servilletas", help: "necesita ayuda" };

export async function publicCallWaiter(db: DB, token: string, input: unknown = {}) {
  const { reason } = parse(callIn, input);
  const { ctx, table } = await byToken(db, token);
  return db.transaction(async (tx) => {
    const [pending] = await tx.select().from(waiterCalls).where(and(eq(waiterCalls.tableId, table.id), eq(waiterCalls.reason, reason), isNull(waiterCalls.attendedAt)));
    if (!pending) await tx.insert(waiterCalls).values({ organizationId: ctx.organizationId, branchId: ctx.branchId, tableId: table.id, reason });
    await tx.update(diningTables).set({ waiterCallAt: new Date(), lastActivityAt: new Date(), ...(reason === "bill" ? { status: "bill_requested" as const } : {}) }).where(eq(diningTables.id, table.id));
    if (reason === "bill") await refreshTableStatus(tx, ctx, table.id, { billRequested: true });
    await notify(tx, ctx, "call", `Mesa ${table.number} ${CALL_TEXT[reason]}`, "salon");
    return { ok: true };
  });
}

export async function publicClaimPaid(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  const { method } = parse(claimPaidIn, input);
  return db.transaction(async (tx) => {
    const rows = await tx.update(orders).set({ payStatus: "claimed", claimedMethod: method })
      .where(and(eq(orders.tableId, table.id), eq(orders.payStatus, "unpaid"), ne(orders.status, "cancelled"))).returning({ id: orders.id });
    if (!rows.length) throw new AppError("CONFLICT", "No hay cuenta pendiente en esta mesa");
    await refreshTableStatus(tx, ctx, table.id);
    await notify(tx, ctx, "payment_claim", `Mesa ${table.number} avisó "Ya pagué"`, "caja");
    await emit(tx, ctx, "payment.claimed", { tableId: table.id, method });
    return { ok: true };
  });
}

export async function publicReview(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  const data = parse(reviewIn, input);
  await db.insert(reviews).values({ organizationId: ctx.organizationId, branchId: ctx.branchId, tableId: table.id, rating: data.rating, comment: data.comment });
  const s = await getBranchSettings(ctx);
  // 4★ o más: se invita a dejarla en Google. 3★ o menos: solo la ve el restaurante.
  return { ok: true, googleReviewUrl: data.rating >= 4 ? s.googleReviewUrl : null };
}

/** Reseña de un plato desde el QR de la mesa: solo de platos que esa mesa pidió y una por plato cada 12 horas. */
export async function publicProductReview(db: DB, token: string, input: unknown) {
  const { ctx, table } = await byToken(db, token);
  if (!ctx.modules.includes("reviews")) throw new AppError("MODULE_DISABLED", "Las reseñas no están activas");
  const data = parse(productReviewIn, input);
  if (!(await reviewableProducts(ctx, table.id)).includes(data.productId))
    throw new AppError("FORBIDDEN", "Solo puedes calificar platos que pediste en esta mesa");
  const [dup] = await db.select({ id: reviews.id }).from(reviews)
    .where(and(eq(reviews.tableId, table.id), eq(reviews.productId, data.productId), sql`${reviews.createdAt} > ${REVIEW_WINDOW}`));
  if (dup) throw new AppError("CONFLICT", "Ya calificaste este plato");
  await db.insert(reviews).values({
    organizationId: ctx.organizationId, branchId: ctx.branchId, tableId: table.id, productId: data.productId,
    authorName: data.authorName, rating: data.rating, comment: data.comment,
  });
  return { ok: true };
}

export async function publicTrivia(db: DB, token: string, input?: unknown) {
  const { ctx, table } = await byToken(db, token);
  if (!ctx.modules.includes("trivia")) throw new AppError("MODULE_DISABLED", "Trivia no disponible");
  if (input === undefined) return publicGame(ctx);
  return submitAnswers(ctx, table.id, input);
}

/* Enlace propio de domicilios: /d/[org]/[branch] */
async function byBranch(db: DB, orgSlug: string, branchSlug: string) {
  const [row] = await db.select({ o: organizations, b: branches }).from(branches).innerJoin(organizations, eq(organizations.id, branches.organizationId))
    .where(and(eq(organizations.slug, orgSlug), eq(branches.slug, branchSlug)));
  if (!row) throw new AppError("NOT_FOUND", "Restaurante no encontrado");
  return ctxFor(db, row.o.id, row.b.id);
}

export async function publicDelivery(db: DB, orgSlug: string, branchSlug: string) {
  const ctx = await byBranch(db, orgSlug, branchSlug);
  const s = await getBranchSettings(ctx);
  if (!ctx.modules.includes("delivery") || !s.deliveryEnabled) throw new AppError("MODULE_DISABLED", "Este restaurante no recibe pedidos a domicilio");
  const methods = await db.select().from(paymentMethods).where(and(inBranch(ctx, paymentMethods), eq(paymentMethods.enabled, true)));
  return {
    brand: await brandFor(ctx), menu: await publicMenu(ctx),
    delivery: { fee: s.deliveryFee, hours: s.deliveryHours, zones: s.deliveryZones },
    paymentMethods: methods.filter((m) => m.kind !== "cash_table").map(({ kind, label, details, url, imageUrl }) => ({ kind, label, details, url, imageUrl })),
  };
}

export async function publicDeliveryOrder(db: DB, orgSlug: string, branchSlug: string, input: Record<string, unknown>) {
  const ctx = await byBranch(db, orgSlug, branchSlug);
  const channel = input.channel === "takeaway" ? "takeaway" : "delivery";
  return createOrder(ctx, { ...input, channel, tableId: null }, { public: true });
}
