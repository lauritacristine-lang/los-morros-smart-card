import { randomBytes } from "node:crypto";
import { and, desc, eq, gte, ilike, inArray, isNull, ne, or, sql } from "drizzle-orm";
import {
  customers, loyaltyAccounts, loyaltyPrograms, loyaltyTransactions, orders, organizations, outboxEvents, qrCodes, rewards,
  type DB, type Executor,
} from "@fro/db";
import { z } from "zod";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { guard, requireModule } from "../permissions";
import { parse } from "../schemas";
import { enabledModules, type TenantContext } from "../tenant";

/* ───── Validación ───── */
export function normalizePhone(raw: string) {
  const digits = String(raw ?? "").replace(/\D/g, "");
  if (digits.length < 8 || digits.length > 15) throw new AppError("VALIDATION_ERROR", "Escribe un celular válido (8 a 15 dígitos)");
  return digits;
}
const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("").transform(() => null));

export const joinIn = z.object({
  name: z.string().trim().min(2, "Escribe tu nombre").max(120),
  phone: z.string().min(8).max(25),
  email: z.email().optional().nullable().or(z.literal("").transform(() => null)),
  birthday: day,
  marketingOptIn: z.boolean().default(false),
});
export const programIn = z.object({
  enabled: z.boolean(),
  cardName: z.string().trim().min(2).max(60),
  cardColor: z.string().regex(/^#[0-9a-fA-F]{6}$/).nullable().optional(),
  pointsPerUnit: z.coerce.number().min(0).max(100),
  welcomePoints: z.coerce.number().int().min(0).max(100000),
  terms: optText(1000),
}).partial();
export const rewardIn = z.object({
  name: z.string().trim().min(2).max(80),
  description: optText(200),
  cost: z.coerce.number().int().min(1).max(1_000_000),
  active: z.boolean().default(true),
});
export const adjustIn = z.object({ points: z.coerce.number().int().min(-1_000_000).max(1_000_000).refine((n) => n !== 0, "Escribe una cantidad distinta de cero"), note: z.string().trim().min(3, "Escribe el motivo").max(200) });
export const customerPatchIn = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.email().nullable().optional().or(z.literal("").transform(() => null)),
  birthday: day,
  tags: z.array(z.string().trim().min(1).max(30)).max(20),
  notes: optText(1000),
  marketingOptIn: z.boolean(),
}).partial();
const identifierIn = z.object({ identifier: z.string().trim().min(4).max(60) });

/** Mismo número con o sin lada de país */
const samePhone = (digits: string) => or(eq(customers.phone, digits), sql`right(${customers.phone}, 10) = ${digits.slice(-10)}`);

const newToken = () => randomBytes(12).toString("base64url");

/* ───── Programa ───── */
async function programFor(db: Executor, organizationId: string) {
  const [p] = await db.select().from(loyaltyPrograms).where(eq(loyaltyPrograms.organizationId, organizationId));
  if (p) return p;
  const [created] = await db.insert(loyaltyPrograms).values({ organizationId }).onConflictDoNothing().returning();
  return created ?? (await db.select().from(loyaltyPrograms).where(eq(loyaltyPrograms.organizationId, organizationId)))[0];
}

export async function getProgram(ctx: TenantContext) {
  requireModule(ctx, "loyalty");
  return programFor(ctx.db, ctx.organizationId);
}

export async function updateProgram(ctx: TenantContext, input: unknown) {
  guard(ctx, "loyalty", "settings:manage");
  const data = parse(programIn, input);
  await programFor(ctx.db, ctx.organizationId);
  const [p] = await ctx.db.update(loyaltyPrograms).set(data).where(eq(loyaltyPrograms.organizationId, ctx.organizationId)).returning();
  await audit(ctx.db, ctx, "update", "loyalty_program", p.id, data);
  return p;
}

/** Puntos que da un monto pagado */
export const pointsFor = (amount: number, pointsPerUnit: number) => Math.max(0, Math.floor(Number(amount) * Number(pointsPerUnit) + 1e-9));

/* ───── Cuentas ───── */
async function createAccount(tx: Executor, organizationId: string, customerId: string, welcome: number, branchId: string | null, userId: string | null) {
  const [acc] = await tx.insert(loyaltyAccounts).values({ organizationId, customerId, cardToken: newToken(), points: welcome, lifetimePoints: welcome }).returning();
  if (welcome > 0) await tx.insert(loyaltyTransactions).values({ organizationId, accountId: acc.id, branchId, type: "welcome", points: welcome, note: "Puntos de bienvenida", userId });
  return acc;
}

async function addPoints(tx: Executor, organizationId: string, accountId: string, points: number, data: { type: "earn" | "trivia" | "adjust"; branchId: string | null; orderId?: string | null; note?: string | null; userId?: string | null; visit?: boolean }) {
  if (points === 0) return null;
  const [row] = await tx.insert(loyaltyTransactions)
    .values({ organizationId, accountId, branchId: data.branchId, type: data.type, points, orderId: data.orderId ?? null, note: data.note ?? null, userId: data.userId ?? null })
    .onConflictDoNothing()
    .returning();
  if (!row) return null; // ya acreditado (idempotente por pedido)
  const [acc] = await tx.update(loyaltyAccounts)
    .set({
      points: sql`${loyaltyAccounts.points} + ${points}`,
      lifetimePoints: points > 0 ? sql`${loyaltyAccounts.lifetimePoints} + ${points}` : loyaltyAccounts.lifetimePoints,
      ...(data.visit ? { visits: sql`${loyaltyAccounts.visits} + 1`, lastVisitAt: new Date() } : {}),
    })
    .where(and(eq(loyaltyAccounts.id, accountId), gte(sql`${loyaltyAccounts.points} + ${points}`, 0)))
    .returning();
  if (!acc) throw new AppError("CONFLICT", "El ajuste deja la tarjeta con saldo negativo");
  return row;
}

/** Alta de cliente (panel). Si el celular ya existe, devuelve su tarjeta. */
export async function enrollCustomer(ctx: TenantContext, input: unknown) {
  guard(ctx, "loyalty", "payments:record");
  const data = parse(joinIn, input);
  const phone = normalizePhone(data.phone);
  const program = await programFor(ctx.db, ctx.organizationId);
  return ctx.db.transaction(async (tx) => {
    const [existing] = await tx.select().from(customers).where(and(eq(customers.organizationId, ctx.organizationId), samePhone(phone)));
    if (existing) {
      const [acc] = await tx.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.customerId, existing.id));
      return { customer: existing, account: acc ?? (await createAccount(tx, ctx.organizationId, existing.id, 0, ctx.branchId, ctx.userId)), created: false };
    }
    const [c] = await tx.insert(customers).values({ organizationId: ctx.organizationId, name: data.name, phone, email: data.email ?? null, birthday: data.birthday ?? null, marketingOptIn: data.marketingOptIn }).returning();
    const acc = await createAccount(tx, ctx.organizationId, c.id, program.welcomePoints, ctx.branchId, ctx.userId);
    await emit(tx, ctx, "loyalty.joined", { customerId: c.id, channel: "staff" });
    return { customer: c, account: acc, created: true };
  });
}

/** Busca una tarjeta por celular, token de tarjeta o nombre */
export async function findAccounts(ctx: TenantContext, q: string) {
  guard(ctx, "loyalty", "payments:record");
  const term = q.trim().slice(0, 60);
  const digits = term.replace(/\D/g, "");
  const conds = [eq(loyaltyAccounts.cardToken, term), ilike(customers.name, `%${term.replace(/[%_]/g, "")}%`)];
  if (digits.length >= 4) conds.push(ilike(customers.phone, `%${digits}%`));
  return ctx.db
    .select({ accountId: loyaltyAccounts.id, customerId: customers.id, name: customers.name, phone: customers.phone, points: loyaltyAccounts.points, visits: loyaltyAccounts.visits, tags: customers.tags })
    .from(loyaltyAccounts)
    .innerJoin(customers, eq(customers.id, loyaltyAccounts.customerId))
    .where(and(eq(loyaltyAccounts.organizationId, ctx.organizationId), term ? or(...conds) : sql`true`))
    .orderBy(desc(loyaltyAccounts.lastVisitAt), desc(loyaltyAccounts.createdAt))
    .limit(50);
}

async function accountOr404(ctx: TenantContext, accountId: string) {
  const [row] = await ctx.db.select({ a: loyaltyAccounts, c: customers }).from(loyaltyAccounts)
    .innerJoin(customers, eq(customers.id, loyaltyAccounts.customerId))
    .where(and(eq(loyaltyAccounts.id, accountId), eq(loyaltyAccounts.organizationId, ctx.organizationId)));
  if (!row) throw notFound("Tarjeta");
  return row;
}

export async function accountDetail(ctx: TenantContext, accountId: string) {
  guard(ctx, "loyalty", "payments:record");
  const { a, c } = await accountOr404(ctx, accountId);
  const history = await ctx.db.select({ t: loyaltyTransactions, reward: rewards.name }).from(loyaltyTransactions)
    .leftJoin(rewards, eq(rewards.id, loyaltyTransactions.rewardId))
    .where(eq(loyaltyTransactions.accountId, a.id)).orderBy(desc(loyaltyTransactions.createdAt)).limit(50);
  return { account: a, customer: c, history: history.map((h) => ({ ...h.t, reward: h.reward })) };
}

export async function updateCustomer(ctx: TenantContext, customerId: string, input: unknown) {
  guard(ctx, "loyalty", "settings:manage");
  const data = parse(customerPatchIn, input);
  const [c] = await ctx.db.update(customers).set(data).where(and(eq(customers.id, customerId), eq(customers.organizationId, ctx.organizationId))).returning();
  if (!c) throw notFound("Cliente");
  await audit(ctx.db, ctx, "update", "customer", customerId);
  return c;
}

export async function adjustPoints(ctx: TenantContext, accountId: string, input: unknown) {
  guard(ctx, "loyalty", "settings:manage");
  const { points, note } = parse(adjustIn, input);
  await accountOr404(ctx, accountId);
  return ctx.db.transaction(async (tx) => {
    const row = await addPoints(tx, ctx.organizationId, accountId, points, { type: "adjust", branchId: ctx.branchId, note, userId: ctx.userId });
    await audit(tx, ctx, "adjust_points", "loyalty_account", accountId, { points, note });
    return row;
  });
}

/** Canje: descuenta el costo de la recompensa de forma atómica (nunca deja saldo negativo) */
export async function redeemReward(ctx: TenantContext, accountId: string, rewardId: string) {
  guard(ctx, "loyalty", "payments:record");
  await accountOr404(ctx, accountId);
  const [r] = await ctx.db.select().from(rewards).where(and(eq(rewards.id, rewardId), eq(rewards.organizationId, ctx.organizationId), eq(rewards.active, true)));
  if (!r) throw notFound("Recompensa");
  return ctx.db.transaction(async (tx) => {
    const [acc] = await tx.update(loyaltyAccounts).set({ points: sql`${loyaltyAccounts.points} - ${r.cost}` })
      .where(and(eq(loyaltyAccounts.id, accountId), gte(loyaltyAccounts.points, r.cost))).returning();
    if (!acc) throw new AppError("CONFLICT", `Faltan puntos: ${r.name} cuesta ${r.cost}`);
    const [t] = await tx.insert(loyaltyTransactions).values({ organizationId: ctx.organizationId, accountId, branchId: ctx.branchId, type: "redeem", points: -r.cost, rewardId: r.id, note: r.name, userId: ctx.userId }).returning();
    await emit(tx, ctx, "loyalty.redeemed", { accountId, rewardId: r.id, cost: r.cost });
    return { transaction: t, points: acc.points };
  });
}

/* ───── Recompensas (por organización) ───── */
export async function listRewards(ctx: TenantContext) {
  requireModule(ctx, "loyalty");
  return ctx.db.select().from(rewards).where(eq(rewards.organizationId, ctx.organizationId)).orderBy(rewards.cost);
}
export async function createReward(ctx: TenantContext, input: unknown) {
  guard(ctx, "loyalty", "settings:manage");
  const [r] = await ctx.db.insert(rewards).values({ ...parse(rewardIn, input), organizationId: ctx.organizationId }).returning();
  return r;
}
export async function updateReward(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "loyalty", "settings:manage");
  const [r] = await ctx.db.update(rewards).set(parse(rewardIn.partial(), input)).where(and(eq(rewards.id, id), eq(rewards.organizationId, ctx.organizationId))).returning();
  if (!r) throw notFound("Recompensa");
  return r;
}
export async function deleteReward(ctx: TenantContext, id: string) {
  guard(ctx, "loyalty", "settings:manage");
  const r = await ctx.db.delete(rewards).where(and(eq(rewards.id, id), eq(rewards.organizationId, ctx.organizationId))).returning({ id: rewards.id });
  if (!r.length) throw notFound("Recompensa");
  return { id };
}

/* ───── Vincular pedidos y acreditar ───── */
async function accountByIdentifier(db: Executor, organizationId: string, identifier: string) {
  const id = identifier.trim();
  const digits = id.replace(/\D/g, "");
  const [row] = await db.select({ a: loyaltyAccounts }).from(loyaltyAccounts).innerJoin(customers, eq(customers.id, loyaltyAccounts.customerId))
    .where(and(eq(loyaltyAccounts.organizationId, organizationId), or(
      eq(loyaltyAccounts.cardToken, id),
      // Coincide con o sin lada de país (compara los últimos 10 dígitos)
      digits.length >= 8 ? or(eq(customers.phone, digits), sql`right(${customers.phone}, 10) = ${digits.slice(-10)}`) : sql`false`,
    )))
    .limit(2);
  return row?.a ?? null;
}

/** El mesero o la caja ligan un pedido a una tarjeta (celular o código de tarjeta) */
export async function linkOrder(ctx: TenantContext, orderId: string, input: unknown) {
  guard(ctx, "loyalty", "payments:record");
  const { identifier } = parse(identifierIn, input);
  const acc = await accountByIdentifier(ctx.db, ctx.organizationId, identifier);
  if (!acc) throw new AppError("NOT_FOUND", "No encontramos esa tarjeta. Regístrala primero.");
  const [o] = await ctx.db.update(orders).set({ customerId: acc.customerId })
    .where(and(eq(orders.id, orderId), eq(orders.organizationId, ctx.organizationId), eq(orders.branchId, ctx.branchId), ne(orders.status, "cancelled"))).returning();
  if (!o) throw notFound("Pedido");
  // Si ya estaba pagado, acredita en ese momento
  if (o.payStatus === "paid") await ctx.db.transaction((tx) => creditPaidOrder(tx, ctx, o.id));
  return { ok: true, accountId: acc.id };
}

/** Acredita puntos de un pedido pagado con cliente vinculado. Idempotente. Se llama dentro de la transacción del cobro. */
export async function creditPaidOrder(tx: Executor, ctx: TenantContext, orderId: string) {
  if (!ctx.modules.includes("loyalty")) return null;
  const [o] = await tx.select().from(orders).where(eq(orders.id, orderId));
  if (!o?.customerId || o.payStatus !== "paid") return null;
  const program = await programFor(tx, ctx.organizationId);
  if (!program.enabled) return null;
  const [acc] = await tx.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.customerId, o.customerId));
  if (!acc) return null;
  const pts = pointsFor(o.total, program.pointsPerUnit);
  return addPoints(tx, ctx.organizationId, acc.id, pts, { type: "earn", branchId: o.branchId, orderId: o.id, note: `Pedido #${o.number}`, userId: ctx.userId, visit: true });
}

/** Premio de trivia: se acredita a la tarjeta vinculada a la mesa ganadora (pedido abierto o de hoy) */
export async function creditTrivia(ctx: TenantContext, tableId: string, points: number, gameId: string) {
  if (!ctx.modules.includes("loyalty") || points <= 0) return null;
  const since = new Date(Date.now() - 12 * 3600_000);
  const [o] = await ctx.db.select().from(orders)
    .where(and(eq(orders.tableId, tableId), gte(orders.createdAt, since), ne(orders.status, "cancelled"), sql`${orders.customerId} is not null`))
    .orderBy(desc(orders.createdAt)).limit(1);
  if (!o?.customerId) return null;
  const [acc] = await ctx.db.select().from(loyaltyAccounts).where(eq(loyaltyAccounts.customerId, o.customerId));
  if (!acc) return null;
  return ctx.db.transaction((tx) => addPoints(tx, ctx.organizationId, acc.id, points, { type: "trivia", branchId: ctx.branchId, note: `Trivia ${gameId.slice(0, 8)}`, userId: ctx.userId }));
}

/* ───── Resumen ───── */
export async function loyaltyStats(ctx: TenantContext) {
  guard(ctx, "loyalty", "payments:record");
  const since = new Date(Date.now() - 30 * 86400_000);
  const [members, outstanding, tx30] = await Promise.all([
    ctx.db.$count(loyaltyAccounts, eq(loyaltyAccounts.organizationId, ctx.organizationId)),
    ctx.db.select({ s: sql<number>`coalesce(sum(${loyaltyAccounts.points}),0)::int` }).from(loyaltyAccounts).where(eq(loyaltyAccounts.organizationId, ctx.organizationId)),
    ctx.db.select({ type: loyaltyTransactions.type, s: sql<number>`coalesce(sum(${loyaltyTransactions.points}),0)::int`, n: sql<number>`count(*)::int` })
      .from(loyaltyTransactions).where(and(eq(loyaltyTransactions.organizationId, ctx.organizationId), gte(loyaltyTransactions.createdAt, since)))
      .groupBy(loyaltyTransactions.type),
  ]);
  const newMembers = await ctx.db.$count(loyaltyAccounts, and(eq(loyaltyAccounts.organizationId, ctx.organizationId), gte(loyaltyAccounts.createdAt, since)));
  const by = (t: string) => tx30.find((x) => x.type === t);
  return {
    members, newMembers30: newMembers, pointsOutstanding: outstanding[0]?.s ?? 0,
    issued30: tx30.filter((x) => x.s > 0 && x.type !== "redeem").reduce((a, x) => a + x.s, 0),
    redeemed30: Math.abs(by("redeem")?.s ?? 0), redemptions30: by("redeem")?.n ?? 0,
  };
}

/* ───── Público: unirse y ver tarjeta ───── */
async function orgBySlug(db: DB, slug: string) {
  const [o] = await db.select().from(organizations).where(eq(organizations.slug, slug));
  if (!o) throw new AppError("NOT_FOUND", "Restaurante no encontrado");
  const modules = await enabledModules(db, o.id);
  if (!modules.includes("loyalty")) throw new AppError("MODULE_DISABLED", "Este restaurante no tiene tarjeta de puntos");
  const program = await programFor(db, o.id);
  if (!program.enabled) throw new AppError("MODULE_DISABLED", "El programa de puntos está pausado");
  return { org: o, program };
}

export async function publicProgram(db: DB, orgSlug: string) {
  const { org, program } = await orgBySlug(db, orgSlug);
  const rs = await db.select().from(rewards).where(and(eq(rewards.organizationId, org.id), eq(rewards.active, true))).orderBy(rewards.cost);
  return { orgName: org.name, cardName: program.cardName, cardColor: program.cardColor, welcomePoints: program.welcomePoints, pointsPerUnit: program.pointsPerUnit, terms: program.terms, rewards: rs.map(({ name, description, cost }) => ({ name, description, cost })) };
}

/** Registro público. Si el celular ya tiene tarjeta, NO se devuelve el enlace (evita que alguien obtenga la tarjeta de otro con solo el número). */
export async function publicJoin(db: DB, orgSlug: string, input: unknown) {
  const { org, program } = await orgBySlug(db, orgSlug);
  const data = parse(joinIn, input);
  const phone = normalizePhone(data.phone);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(customers).where(and(eq(customers.organizationId, org.id), samePhone(phone)));
    if (existing) {
      // Se le reenvía su enlace por WhatsApp (worker); aquí no se revela
      await tx.insert(outboxEvents).values({ organizationId: org.id, type: "loyalty.card_requested", payload: { customerId: existing.id } });
      return { existing: true as const, cardToken: null };
    }
    const [c] = await tx.insert(customers).values({ organizationId: org.id, name: data.name, phone, email: data.email ?? null, birthday: data.birthday ?? null, marketingOptIn: data.marketingOptIn }).returning();
    const acc = await createAccount(tx, org.id, c.id, program.welcomePoints, null, null);
    await tx.insert(outboxEvents).values({ organizationId: org.id, type: "loyalty.joined", payload: { customerId: c.id, channel: "public" } });
    return { existing: false as const, cardToken: acc.cardToken };
  });
}

/** Vista pública de la tarjeta (el token es el "dueño" de la tarjeta) */
export async function publicCard(db: DB, cardToken: string) {
  const [row] = await db.select({ a: loyaltyAccounts, c: customers, o: organizations }).from(loyaltyAccounts)
    .innerJoin(customers, eq(customers.id, loyaltyAccounts.customerId))
    .innerJoin(organizations, eq(organizations.id, loyaltyAccounts.organizationId))
    .where(eq(loyaltyAccounts.cardToken, cardToken));
  if (!row) throw new AppError("NOT_FOUND", "Tarjeta no encontrada");
  const modules = await enabledModules(db, row.o.id);
  if (!modules.includes("loyalty")) throw new AppError("MODULE_DISABLED", "Programa no disponible");
  const program = await programFor(db, row.o.id);
  const [rs, history] = await Promise.all([
    db.select().from(rewards).where(and(eq(rewards.organizationId, row.o.id), eq(rewards.active, true))).orderBy(rewards.cost),
    db.select().from(loyaltyTransactions).where(eq(loyaltyTransactions.accountId, row.a.id)).orderBy(desc(loyaltyTransactions.createdAt)).limit(15),
  ]);
  return {
    orgName: row.o.name, orgSlug: row.o.slug, cardName: program.cardName, cardColor: program.cardColor, pointsPerUnit: program.pointsPerUnit,
    customer: { firstName: row.c.name.split(" ")[0] }, points: row.a.points, lifetimePoints: row.a.lifetimePoints, visits: row.a.visits, cardToken: row.a.cardToken,
    rewards: rs.map(({ id, name, description, cost }) => ({ id, name, description, cost, available: row.a.points >= cost })),
    history: history.map(({ type, points, note, createdAt }) => ({ type, points, note, createdAt })),
  };
}

/** Desde el menú QR: el cliente liga sus pedidos abiertos de la mesa a su tarjeta (código de tarjeta o celular) */
export async function publicLinkTable(db: DB, qrToken: string, input: unknown) {
  const { identifier } = parse(identifierIn, input);
  const [qr] = await db.select().from(qrCodes).where(and(eq(qrCodes.token, qrToken), eq(qrCodes.active, true)));
  if (!qr?.tableId) throw new AppError("NOT_FOUND", "Este código QR no está activo");
  const modules = await enabledModules(db, qr.organizationId);
  if (!modules.includes("loyalty")) throw new AppError("MODULE_DISABLED", "Este restaurante no tiene tarjeta de puntos");
  const acc = await accountByIdentifier(db, qr.organizationId, identifier);
  if (!acc) throw new AppError("NOT_FOUND", "No encontramos tu tarjeta. Regístrate primero.");
  const rows = await db.update(orders).set({ customerId: acc.customerId })
    .where(and(eq(orders.tableId, qr.tableId), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled"), isNull(orders.customerId))).returning({ id: orders.id });
  return { linked: rows.length };
}

/** Qué mesa/pedidos están ligados (para mostrar en el panel) */
export async function ordersCustomers(ctx: TenantContext, orderIds: string[]) {
  if (!orderIds.length || !ctx.modules.includes("loyalty")) return [];
  return ctx.db.select({ orderId: orders.id, name: customers.name }).from(orders).innerJoin(customers, eq(customers.id, orders.customerId)).where(inArray(orders.id, orderIds));
}
