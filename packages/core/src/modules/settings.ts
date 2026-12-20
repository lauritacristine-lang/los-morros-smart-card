import { and, asc, eq } from "drizzle-orm";
import { brandingSettings, branchSettings, featureFlags, memberships, paymentMethods, users, type ModuleKey } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { assertCan, guard } from "../permissions";
import { hashPin, verifyPin } from "../pin";
import { branchSettingsIn, brandingIn, memberIn, memberPatchIn, moduleIn, parse, paymentMethodsIn, pinIn } from "../schemas";
import { enabledModules, inBranch, scope, type TenantContext } from "../tenant";
import { assertOwnBranches } from "./branches";

export async function getBranchSettings(ctx: TenantContext) {
  const [row] = await ctx.db.select().from(branchSettings).where(inBranch(ctx, branchSettings));
  if (row) return row;
  const [created] = await ctx.db.insert(branchSettings).values(scope(ctx)).returning();
  return created;
}

/** Ajustes sin datos sensibles, para cualquier rol */
export async function publicBranchSettings(ctx: TenantContext) {
  const { pinHash, printBridgeTokenHash, ...rest } = await getBranchSettings(ctx);
  return { ...rest, hasPin: !!pinHash, hasPrintBridge: !!printBridgeTokenHash };
}

export async function updateBranchSettings(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "settings:manage");
  const data = parse(branchSettingsIn, input);
  await getBranchSettings(ctx);
  const [row] = await ctx.db.update(branchSettings).set(data).where(inBranch(ctx, branchSettings)).returning();
  await audit(ctx.db, ctx, "update", "branch_settings", row.id, data);
  const { pinHash, printBridgeTokenHash, ...rest } = row;
  return { ...rest, hasPin: !!pinHash, hasPrintBridge: !!printBridgeTokenHash };
}

export async function setPin(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "settings:manage");
  const { pin, currentPin } = parse(pinIn, input);
  const s = await getBranchSettings(ctx);
  if (s.pinHash && ctx.role !== "owner" && !verifyPin(currentPin, s.pinHash)) throw new AppError("PIN_REQUIRED", "PIN actual incorrecto");
  await ctx.db.update(branchSettings).set({ pinHash: hashPin(pin) }).where(inBranch(ctx, branchSettings));
  await audit(ctx.db, ctx, "set_pin", "branch_settings", s.id);
  return { ok: true };
}

export async function checkPin(ctx: TenantContext, pin: string | undefined) {
  const s = await getBranchSettings(ctx);
  if (!s.pinHash) throw new AppError("PIN_REQUIRED", "Primero crea un PIN de autorización en Ajustes");
  if (!verifyPin(pin, s.pinHash)) throw new AppError("PIN_REQUIRED", "PIN de autorización incorrecto");
}

export async function getBranding(ctx: Pick<TenantContext, "db" | "organizationId">) {
  const [row] = await ctx.db.select().from(brandingSettings).where(eq(brandingSettings.organizationId, ctx.organizationId));
  return row ?? null;
}

export async function updateBranding(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "settings:manage");
  const data = parse(brandingIn, input);
  const [row] = await ctx.db
    .insert(brandingSettings)
    .values({ organizationId: ctx.organizationId, ...data })
    .onConflictDoUpdate({ target: brandingSettings.organizationId, set: data })
    .returning();
  await audit(ctx.db, ctx, "update", "branding", row.id);
  return row;
}

export async function listPaymentMethods(ctx: TenantContext) {
  return ctx.db.select().from(paymentMethods).where(inBranch(ctx, paymentMethods)).orderBy(asc(paymentMethods.sort));
}

export async function replacePaymentMethods(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "settings:manage");
  const { methods } = parse(paymentMethodsIn, input);
  return ctx.db.transaction(async (tx) => {
    await tx.delete(paymentMethods).where(inBranch(ctx, paymentMethods));
    const rows = methods.length
      ? await tx.insert(paymentMethods).values(methods.map((m, i) => ({ ...m, ...scope(ctx), sort: i }))).returning()
      : [];
    await audit(tx, ctx, "replace", "payment_methods", undefined, { count: rows.length });
    return rows;
  });
}

/* Equipo */
export async function listMembers(ctx: TenantContext) {
  assertCan(ctx, "shifts:read");
  return ctx.db
    .select({ id: memberships.id, displayName: memberships.displayName, role: memberships.role, active: memberships.active, email: users.email, invitedEmail: memberships.invitedEmail, branchIds: memberships.branchIds, pending: memberships.userId })
    .from(memberships)
    .leftJoin(users, eq(users.id, memberships.userId))
    .where(eq(memberships.organizationId, ctx.organizationId))
    .orderBy(asc(memberships.createdAt));
}

export async function inviteMember(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "team:manage");
  const data = parse(memberIn, input);
  await assertOwnBranches(ctx, data.branchIds);
  const email = data.email.toLowerCase();
  const [existing] = await ctx.db.select().from(users).where(eq(users.email, email));
  try {
    const [row] = await ctx.db
      .insert(memberships)
      .values({ organizationId: ctx.organizationId, userId: existing?.id ?? null, invitedEmail: email, displayName: data.displayName, role: data.role, branchIds: data.branchIds ?? null })
      .returning();
    await audit(ctx.db, ctx, "invite", "membership", row.id, { email, role: data.role });
    return row;
  } catch {
    throw new AppError("CONFLICT", "Esa persona ya está en tu equipo");
  }
}

export async function updateMember(ctx: TenantContext, id: string, input: unknown) {
  assertCan(ctx, "team:manage");
  const data = parse(memberPatchIn, input);
  await assertOwnBranches(ctx, data.branchIds);
  const [m] = await ctx.db.select().from(memberships).where(and(eq(memberships.id, id), eq(memberships.organizationId, ctx.organizationId)));
  if (!m) throw notFound("Miembro");
  if (m.role === "owner" && (data.role && data.role !== "owner" || data.active === false)) {
    const owners = (await ctx.db.select().from(memberships).where(and(eq(memberships.organizationId, ctx.organizationId), eq(memberships.role, "owner"), eq(memberships.active, true))));
    if (owners.length <= 1) throw new AppError("CONFLICT", "Debe quedar al menos un dueño activo");
  }
  const [row] = await ctx.db.update(memberships).set(data).where(eq(memberships.id, id)).returning();
  await audit(ctx.db, ctx, "update", "membership", id, data);
  return row;
}

/* Módulos */
export async function listModules(ctx: TenantContext) {
  return enabledModules(ctx.db, ctx.organizationId);
}

export async function setModule(ctx: TenantContext, input: unknown) {
  guard(ctx, null, "modules:manage");
  const { module, enabled } = parse(moduleIn, input);
  await ctx.db
    .insert(featureFlags)
    .values({ organizationId: ctx.organizationId, module, enabled })
    .onConflictDoUpdate({ target: [featureFlags.organizationId, featureFlags.module], set: { enabled } });
  await audit(ctx.db, ctx, enabled ? "enable" : "disable", "module", module);
  return enabledModules(ctx.db, ctx.organizationId) as Promise<ModuleKey[]>;
}
