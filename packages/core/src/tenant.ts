import { and, eq } from "drizzle-orm";
import { branches, featureFlags, memberships, MODULES, organizations, users, type DB, type ModuleKey, type Role } from "@fro/db";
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
  (m) => !["crm", "loyalty", "ai_agents", "whatsapp", "marketing", "analytics", "integrations"].includes(m),
);

export async function enabledModules(db: DB, organizationId: string): Promise<ModuleKey[]> {
  const flags = await db.select().from(featureFlags).where(eq(featureFlags.organizationId, organizationId));
  const byKey = new Map(flags.map((f) => [f.module, f.enabled]));
  return MODULES.filter((m) => byKey.get(m) ?? DEFAULT_MODULES.includes(m));
}

/** Construye el contexto desde la sesión: valida org, sucursal y membresía en el servidor. */
export async function resolveTenant(db: DB, userId: string, orgSlug: string, branchSlug: string): Promise<TenantContext> {
  const [row] = await db
    .select({ org: organizations, branch: branches, m: memberships })
    .from(organizations)
    .innerJoin(branches, and(eq(branches.organizationId, organizations.id), eq(branches.slug, branchSlug)))
    .innerJoin(memberships, and(eq(memberships.organizationId, organizations.id), eq(memberships.userId, userId)))
    .where(eq(organizations.slug, orgSlug))
    .limit(1);
  if (!row) {
    const [u] = await db.select({ admin: users.isPlatformAdmin }).from(users).where(eq(users.id, userId));
    if (!u?.admin) throw new AppError("FORBIDDEN", "No tienes acceso a esta sucursal");
    const [o] = await db.select().from(organizations).where(eq(organizations.slug, orgSlug));
    const [b] = o ? await db.select().from(branches).where(and(eq(branches.organizationId, o.id), eq(branches.slug, branchSlug))) : [];
    if (!o || !b) throw new AppError("NOT_FOUND", "Sucursal no encontrada");
    return { db, userId, membershipId: null, organizationId: o.id, organizationSlug: o.slug, branchId: b.id, branchSlug: b.slug, role: "owner", modules: await enabledModules(db, o.id) };
  }
  if (!row.m.active) throw new AppError("FORBIDDEN", "Tu acceso está desactivado");
  if (row.m.branchIds && !row.m.branchIds.includes(row.branch.id)) throw new AppError("FORBIDDEN", "No tienes acceso a esta sucursal");
  return {
    db, userId, membershipId: row.m.id,
    organizationId: row.org.id, organizationSlug: row.org.slug,
    branchId: row.branch.id, branchSlug: row.branch.slug,
    role: row.m.role, modules: await enabledModules(db, row.org.id),
  };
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
    .filter((r) => !r.m.branchIds || r.m.branchIds.includes(r.branch.id))
    .map((r) => ({ orgSlug: r.org.slug, orgName: r.org.name, branchSlug: r.branch.slug, branchName: r.branch.name, role: r.m.role }));
}

/** Helpers de filtro por tenant */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const inOrg = (ctx: TenantContext, t: any) => eq(t.organizationId, ctx.organizationId);
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export const inBranch = (ctx: TenantContext, t: any) => and(eq(t.organizationId, ctx.organizationId), eq(t.branchId, ctx.branchId))!;
export const scope = (ctx: TenantContext) => ({ organizationId: ctx.organizationId, branchId: ctx.branchId });
