import { and, eq } from "drizzle-orm";
import { branches, branchSettings, brandingSettings, brands, featureFlags, memberships, MODULES, organizations, users, type DB, type ModuleKey, type Role } from "@fro/db";
import { AppError } from "./errors";

export type TenantContext = {
  db: DB;
  userId: string | null;
  membershipId: string | null;
  organizationId: string;
  organizationSlug: string;
  branchId: string;
  branchSlug: string;
  role: Role;
  modules: ModuleKey[];
};

export const DEFAULT_MODULES: ModuleKey[] = MODULES.filter(
  (m) => !["crm", "loyalty", "ai_agents", "whatsapp", "marketing", "analytics", "integrations"].includes(m), // fidelización se activa en Módulos
);

export async function enabledModules(db: DB, organizationId: string): Promise<ModuleKey[]> {
  const flags = await db.select().from(featureFlags).where(eq(featureFlags.organizationId, organizationId));
  const byKey = new Map(flags.map((f) => [f.module, f.enabled]));
  return MODULES.filter((m) => byKey.get(m) ?? DEFAULT_MODULES.includes(m));
}

/** Construye el contexto desde la sesión: valida org, sucursal y membresía en el servidor.
 *  Un administrador de la plataforma entra a cualquier restaurante (incluso suspendido) como dueño. */
export async function resolveTenant(db: DB, userId: string, orgSlug: string, branchSlug: string): Promise<TenantContext> {
  const [target] = await db
    .select({ org: organizations, branch: branches })
    .from(organizations)
    .innerJoin(branches, and(eq(branches.organizationId, organizations.id), eq(branches.slug, branchSlug)))
    .where(eq(organizations.slug, orgSlug))
    .limit(1);
  const [m] = target
    ? await db.select().from(memberships).where(and(eq(memberships.organizationId, target.org.id), eq(memberships.userId, userId)))
    : [];
  const ctxFor = async (role: Role, membershipId: string | null): Promise<TenantContext> => ({
    db, userId, membershipId,
    organizationId: target!.org.id, organizationSlug: target!.org.slug,
    branchId: target!.branch.id, branchSlug: target!.branch.slug,
    role, modules: await enabledModules(db, target!.org.id),
  });

  const memberOk = m && m.active && (!m.branchIds || m.branchIds.includes(target!.branch.id));
  if (target && memberOk && target.org.status === "active" && (target.branch.active || m.role === "owner")) return ctxFor(m.role, m.id);

  const [u] = await db.select({ admin: users.isPlatformAdmin }).from(users).where(eq(users.id, userId));
  if (u?.admin) {
    if (!target) throw new AppError("NOT_FOUND", "Sucursal no encontrada");
    return ctxFor("owner", m?.id ?? null);
  }
  if (target && m && target.org.status !== "active") throw new AppError("FORBIDDEN", "Este restaurante está suspendido. Contacta a soporte.");
  if (target && m && !m.active) throw new AppError("FORBIDDEN", "Tu acceso está desactivado");
  if (target && memberOk && !target.branch.active) throw new AppError("FORBIDDEN", "Esta sucursal está desactivada");
  throw new AppError("FORBIDDEN", "No tienes acceso a esta sucursal");
}

/** Sucursales a las que el usuario tiene acceso (para el selector). */
export async function accessibleBranches(db: DB, userId: string) {
  const rows = await db
    .select({ org: organizations, branch: branches, m: memberships })
    .from(memberships)
    .innerJoin(organizations, eq(organizations.id, memberships.organizationId))
    .innerJoin(branches, eq(branches.organizationId, organizations.id))
    .where(and(eq(memberships.userId, userId), eq(memberships.active, true)));
  return rows
    .filter((r) => r.org.status === "active" && (r.branch.active || r.m.role === "owner"))
    .filter((r) => !r.m.branchIds || r.m.branchIds.includes(r.branch.id))
    .map((r) => ({ orgSlug: r.org.slug, orgName: r.org.name, branchSlug: r.branch.slug, branchName: r.branch.name, role: r.m.role }));
}

/** Helpers de filtro por tenant */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const inOrg = (ctx: TenantContext, t: any) => eq(t.organizationId, ctx.organizationId);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const inBranch = (ctx: TenantContext, t: any) => and(eq(t.organizationId, ctx.organizationId), eq(t.branchId, ctx.branchId))!;
export const scope = (ctx: TenantContext) => ({ organizationId: ctx.organizationId, branchId: ctx.branchId });

/** Alta de un restaurante nuevo (registro): organización, marca, sucursal y membresía de dueño. */
export async function createOrganization(db: DB, userId: string, input: { name: string; branchName?: string; displayName?: string }) {
  const name = input.name.trim().slice(0, 120);
  if (name.length < 2) throw new AppError("VALIDATION_ERROR", "Escribe el nombre del restaurante");
  const base = name.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "restaurante";
  return db.transaction(async (tx) => {
    let slug = base;
    for (let i = 2; (await tx.select({ id: organizations.id }).from(organizations).where(eq(organizations.slug, slug))).length; i++) slug = `${base}-${i}`;
    const [o] = await tx.insert(organizations).values({ name, slug }).returning();
    const [brand] = await tx.insert(brands).values({ organizationId: o.id, name }).returning();
    const [b] = await tx.insert(branches).values({ organizationId: o.id, brandId: brand.id, name: input.branchName?.trim() || "Principal", slug: "principal" }).returning();
    await tx.insert(memberships).values({ organizationId: o.id, userId, displayName: input.displayName?.trim() || "Dueño", role: "owner" });
    await tx.insert(brandingSettings).values({ organizationId: o.id, displayName: name });
    await tx.insert(branchSettings).values({ organizationId: o.id, branchId: b.id });
    return { orgSlug: o.slug, branchSlug: b.slug };
  });
}
