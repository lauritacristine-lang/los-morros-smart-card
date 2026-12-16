import { and, asc, eq, gte, lte } from "drizzle-orm";
import { memberships, shifts } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { guard } from "../permissions";
import { parse, shiftIn, shiftPatchIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";

const iso = (d: Date) => d.toISOString().slice(0, 10);

export async function listShifts(ctx: TenantContext, days = 14) {
  guard(ctx, "shifts", "shifts:read");
  const from = iso(new Date());
  const to = iso(new Date(Date.now() + days * 86400_000));
  return ctx.db.select({ s: shifts, name: memberships.displayName, role: memberships.role }).from(shifts)
    .innerJoin(memberships, eq(memberships.id, shifts.membershipId))
    .where(and(inBranch(ctx, shifts), gte(shifts.date, from), lte(shifts.date, to)))
    .orderBy(asc(shifts.date), asc(shifts.start))
    .then((r) => r.map((x) => ({ ...x.s, name: x.name, role: x.role })));
}

export async function createShift(ctx: TenantContext, input: unknown) {
  guard(ctx, "shifts", "shifts:manage");
  const data = parse(shiftIn, input);
  const [m] = await ctx.db.select().from(memberships).where(and(eq(memberships.id, data.membershipId), eq(memberships.organizationId, ctx.organizationId), eq(memberships.active, true)));
  if (!m) throw new AppError("VALIDATION_ERROR", "Persona inválida");
  const [s] = await ctx.db.insert(shifts).values({ ...data, ...scope(ctx) }).returning();
  await audit(ctx.db, ctx, "create", "shift", s.id);
  return s;
}

export async function updateShift(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "shifts", "shifts:manage");
  const data = parse(shiftPatchIn, input);
  const [s] = await ctx.db.update(shifts).set(data).where(and(inBranch(ctx, shifts), eq(shifts.id, id))).returning();
  if (!s) throw notFound("Turno");
  return s;
}

export async function deleteShift(ctx: TenantContext, id: string) {
  guard(ctx, "shifts", "shifts:manage");
  const r = await ctx.db.delete(shifts).where(and(inBranch(ctx, shifts), eq(shifts.id, id))).returning({ id: shifts.id });
  if (!r.length) throw notFound("Turno");
  return { id };
}
