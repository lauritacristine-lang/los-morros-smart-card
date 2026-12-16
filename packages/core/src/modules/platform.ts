import { and, desc, eq, gte, inArray, sql } from "drizzle-orm";
import {
  auditLogs, branches, branchSettings, brandingSettings, brands, featureFlags, memberships, MODULES, orders, organizations, users,
  type DB, type ModuleKey,
} from "@fro/db";
import { z } from "zod";
import { AppError, notFound } from "../errors";
import { parse } from "../schemas";
import { DEFAULT_MODULES, enabledModules } from "../tenant";
import { slugify } from "./branches";

/** Contexto de la plataforma Funnelmatic (administradores, no restaurantes) */
export type PlatformContext = { db: DB; userId: string };

export async function requirePlatformAdmin(db: DB, userId: string | null): Promise<PlatformContext> {
  if (!userId) throw new AppError("UNAUTHENTICATED", "Inicia sesión");
  const [u] = await db.select({ admin: users.isPlatformAdmin }).from(users).where(eq(users.id, userId));
  if (!u?.admin) throw new AppError("FORBIDDEN", "Solo para administradores de la plataforma");
  return { db, userId };
}

/** Marca como administradores a los correos de PLATFORM_ADMIN_EMAILS (se llama al iniciar sesión) */
export async function syncPlatformAdmin(db: DB, userId: string, email: string | null | undefined, list = process.env.PLATFORM_ADMIN_EMAILS ?? "") {
  if (!email) return false;
  const admins = list.split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
  const isAdmin = admins.includes(email.toLowerCase());
  if (isAdmin) await db.update(users).set({ isPlatformAdmin: true }).where(eq(users.id, userId));
  return isAdmin;
}

async function log(p: PlatformContext, organizationId: string, action: string, data?: unknown) {
  await p.db.insert(auditLogs).values({ organizationId, userId: p.userId, action, entity: "platform", entityId: organizationId, data: data ?? null });
}

export async function listOrganizations(p: PlatformContext) {
  const orgs = await p.db.select().from(organizations).orderBy(desc(organizations.createdAt));
  if (!orgs.length) return [];
  const ids = orgs.map((o) => o.id);
  const since = new Date(Date.now() - 30 * 86400_000);
  const [br, mem, ord, flags, owners] = await Promise.all([
    p.db.select({ org: branches.organizationId, n: sql<number>`count(*)::int`, active: sql<number>`count(*) filter (where ${branches.active})::int` }).from(branches).where(inArray(branches.organizationId, ids)).groupBy(branches.organizationId),
    p.db.select({ org: memberships.organizationId, n: sql<number>`count(*)::int` }).from(memberships).where(and(inArray(memberships.organizationId, ids), eq(memberships.active, true))).groupBy(memberships.organizationId),
    p.db.select({ org: orders.organizationId, n: sql<number>`count(*)::int`, last: sql<Date | null>`max(${orders.createdAt})` }).from(orders).where(and(inArray(orders.organizationId, ids), gte(orders.createdAt, since))).groupBy(orders.organizationId),
    p.db.select().from(featureFlags).where(inArray(featureFlags.organizationId, ids)),
    p.db.select({ org: memberships.organizationId, email: sql<string>`coalesce(${users.email}, ${memberships.invitedEmail})` }).from(memberships)
      .leftJoin(users, eq(users.id, memberships.userId)).where(and(inArray(memberships.organizationId, ids), eq(memberships.role, "owner"))),
  ]);
  const firstBranch = await p.db.select({ org: branches.organizationId, slug: branches.slug, createdAt: branches.createdAt }).from(branches).where(inArray(branches.organizationId, ids)).orderBy(branches.createdAt);
  return orgs.map((o) => {
    const byKey = new Map(flags.filter((f) => f.organizationId === o.id).map((f) => [f.module, f.enabled]));
    return {
      id: o.id, name: o.name, slug: o.slug, status: o.status, contactEmail: o.contactEmail, createdAt: o.createdAt,
      branches: br.find((x) => x.org === o.id)?.n ?? 0,
      activeBranches: br.find((x) => x.org === o.id)?.active ?? 0,
      members: mem.find((x) => x.org === o.id)?.n ?? 0,
      orders30: ord.find((x) => x.org === o.id)?.n ?? 0,
      lastOrderAt: ord.find((x) => x.org === o.id)?.last ?? null,
      owners: owners.filter((x) => x.org === o.id).map((x) => x.email),
      firstBranchSlug: firstBranch.find((b) => b.org === o.id)?.slug ?? null,
      modules: MODULES.filter((m) => byKey.get(m) ?? DEFAULT_MODULES.includes(m)),
    };
  });
}

export const clientIn = z.object({
  name: z.string().trim().min(2, "Escribe el nombre del restaurante").max(120),
  ownerEmail: z.email("Correo del dueño inválido"),
  ownerName: z.string().trim().min(2).max(120),
  branchName: z.string().trim().min(2).max(80).default("Principal"),
  modules: z.array(z.enum(MODULES)).optional(),
});

/** Alta de un restaurante cliente. El dueño entra con su correo (enlace mágico). */
export async function createClient(p: PlatformContext, input: unknown) {
  const data = parse(clientIn, input);
  const email = data.ownerEmail.toLowerCase();
  const [existingUser] = await p.db.select().from(users).where(eq(users.email, email));
  return p.db.transaction(async (tx) => {
    const base = slugify(data.name);
    let slug = base;
    for (let i = 2; (await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, slug))).length; i++) slug = `${base}-${i}`;
    const [o] = await tx.insert(organizations).values({ name: data.name, slug, contactEmail: email }).returning();
    const [brand] = await tx.insert(brands).values({ organizationId: o.id, name: data.name }).returning();
    const [b] = await tx.insert(branches).values({ organizationId: o.id, brandId: brand.id, name: data.branchName, slug: slugify(data.branchName) }).returning();
    await tx.insert(branchSettings).values({ organizationId: o.id, branchId: b.id });
    await tx.insert(brandingSettings).values({ organizationId: o.id, displayName: data.name });
    await tx.insert(memberships).values({ organizationId: o.id, userId: existingUser?.id ?? null, invitedEmail: email, displayName: data.ownerName, role: "owner" });
    if (data.modules) {
      await tx.insert(featureFlags).values(MODULES.map((m) => ({ organizationId: o.id, module: m, enabled: data.modules!.includes(m) || m === "dashboard" })));
    }
    await tx.insert(auditLogs).values({ organizationId: o.id, userId: p.userId, action: "create_client", entity: "platform", entityId: o.id, data: { ownerEmail: email } });
    return { ...o, branchSlug: b.slug };
  });
}

export async function setOrganizationStatus(p: PlatformContext, id: string, status: "active" | "suspended") {
  if (status !== "active" && status !== "suspended") throw new AppError("VALIDATION_ERROR", "Estado inválido");
  const [o] = await p.db.update(organizations).set({ status }).where(eq(organizations.id, id)).returning();
  if (!o) throw notFound("Restaurante");
  await log(p, id, status === "active" ? "reactivate" : "suspend");
  return o;
}

export async function setOrganizationModule(p: PlatformContext, id: string, module: ModuleKey, enabled: boolean) {
  if (!MODULES.includes(module)) throw new AppError("VALIDATION_ERROR", "Módulo inválido");
  if (module === "dashboard" && !enabled) throw new AppError("CONFLICT", "Inicio no se puede apagar");
  const [o] = await p.db.select({ id: organizations.id }).from(organizations).where(eq(organizations.id, id));
  if (!o) throw notFound("Restaurante");
  await p.db.insert(featureFlags).values({ organizationId: id, module, enabled: !!enabled })
    .onConflictDoUpdate({ target: [featureFlags.organizationId, featureFlags.module], set: { enabled: !!enabled } });
  await log(p, id, enabled ? "enable_module" : "disable_module", { module });
  return enabledModules(p.db, id);
}

export async function platformStats(p: PlatformContext) {
  const since = new Date(Date.now() - 30 * 86400_000);
  const [orgs, active, ord] = await Promise.all([
    p.db.$count(organizations),
    p.db.$count(organizations, eq(organizations.status, "active")),
    p.db.$count(orders, gte(orders.createdAt, since)),
  ]);
  return { organizations: orgs, active, orders30: ord };
}
