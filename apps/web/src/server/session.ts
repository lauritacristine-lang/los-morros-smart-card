import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { accessibleBranches, AppError, can, resolveTenant, settings, type Permission, type TenantContext } from "@fro/core";
import { NAV } from "@/lib/nav";
import { auth } from "./auth";
import { db } from "./db";

export const currentUserId = cache(async () => {
  const s = await auth();
  return s?.user?.id ?? null;
});

export const requireUser = cache(async () => {
  const id = await currentUserId();
  if (!id) redirect("/login");
  return id;
});

/** Contexto de tenant para páginas del panel (validado en servidor). */
export const pageTenant = cache(async (org: string, branch: string): Promise<TenantContext> => {
  const userId = await requireUser();
  try {
    return await resolveTenant(await db(), userId, org, branch);
  } catch (e) {
    if (e instanceof AppError) redirect("/select?error=acceso");
    throw e;
  }
});

export async function shellData(ctx: TenantContext) {
  const s = await auth();
  const [branding, branches] = await Promise.all([settings.getBranding(ctx), accessibleBranches(ctx.db, ctx.userId!)]);
  return {
    org: ctx.organizationSlug,
    branch: ctx.branchSlug,
    role: ctx.role,
    modules: ctx.modules,
    user: { name: s?.user?.name ?? s?.user?.email ?? "", email: s?.user?.email ?? "" },
    branding: branding ? { displayName: branding.displayName, primaryColor: branding.primaryColor, logoUrl: branding.logoUrl, terminology: branding.terminology } : null,
    branches,
    nav: NAV.filter((n) => (!n.module || ctx.modules.includes(n.module)) && (!n.perm || can(ctx, n.perm as Permission))).map((n) => n.key),
  };
}
export type ShellData = Awaited<ReturnType<typeof shellData>>;

/** Para páginas: si la sección no está permitida (rol o módulo apagado) lleva a la primera sección permitida */
export async function requireSection(org: string, branch: string, key: string) {
  const ctx = await pageTenant(org, branch);
  const allowed = (n: (typeof NAV)[number]) => (!n.module || ctx.modules.includes(n.module)) && (!n.perm || can(ctx, n.perm as Permission));
  const item = NAV.find((n) => n.key === key);
  if (item && !allowed(item)) {
    const first = NAV.find((n) => n.key !== key && allowed(n));
    redirect(first ? `/${org}/${branch}${first.path ? `/${first.path}` : ""}` : "/select?error=acceso");
  }
  return ctx;
}
