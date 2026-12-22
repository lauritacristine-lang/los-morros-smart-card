import { and, asc, eq, gte } from "drizzle-orm";
import { diningTables, reservations, waitlistEntries } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { guard } from "../permissions";
import { parse, reservationIn, reservationStatusIn, waitlistIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";
import { occupiedNow } from "./floor";

const g = (ctx: TenantContext) => guard(ctx, "reservations", "reservations:manage");

async function assertTable(ctx: TenantContext, tableId?: string | null) {
  if (!tableId) return;
  const [t] = await ctx.db.select({ id: diningTables.id }).from(diningTables).where(and(inBranch(ctx, diningTables), eq(diningTables.id, tableId)));
  if (!t) throw new AppError("VALIDATION_ERROR", "Mesa inválida");
}
async function seatTable(ctx: TenantContext, tableId?: string | null) {
  if (!tableId) return;
  const [t] = await ctx.db.select().from(diningTables).where(eq(diningTables.id, tableId));
  if (t.status !== "free") throw new AppError("CONFLICT", `La mesa ${t.number} no está libre`);
  await ctx.db.update(diningTables).set({ status: "occupied", lastActivityAt: new Date(), occupiedAt: occupiedNow }).where(eq(diningTables.id, tableId));
}

export async function listReservations(ctx: TenantContext, fromDate: string) {
  g(ctx);
  return ctx.db.select().from(reservations).where(and(inBranch(ctx, reservations), gte(reservations.date, fromDate))).orderBy(asc(reservations.date), asc(reservations.time));
}

export async function createReservation(ctx: TenantContext, input: unknown) {
  g(ctx);
  const data = parse(reservationIn, input);
  const [r] = await ctx.db.insert(reservations).values({ ...data, ...scope(ctx) }).returning();
  await emit(ctx.db, ctx, "reservation.created", { reservationId: r.id });
  await audit(ctx.db, ctx, "create", "reservation", r.id);
  return r;
}

export async function updateReservationStatus(ctx: TenantContext, id: string, input: unknown) {
  g(ctx);
  const { status, tableId } = parse(reservationStatusIn, input);
  const [r] = await ctx.db.select().from(reservations).where(and(inBranch(ctx, reservations), eq(reservations.id, id)));
  if (!r) throw notFound("Reserva");
  if (r.status !== "booked") throw new AppError("INVALID_TRANSITION", "La reserva ya fue cerrada");
  await assertTable(ctx, tableId);
  if (status === "seated") await seatTable(ctx, tableId);
  const [row] = await ctx.db.update(reservations).set({ status, tableId: tableId ?? r.tableId }).where(eq(reservations.id, id)).returning();
  await emit(ctx.db, ctx, "reservation.status_changed", { reservationId: id, status });
  return row;
}

export async function listWaitlist(ctx: TenantContext) {
  g(ctx);
  return ctx.db.select().from(waitlistEntries).where(and(inBranch(ctx, waitlistEntries), eq(waitlistEntries.status, "waiting"))).orderBy(asc(waitlistEntries.createdAt));
}

export async function addToWaitlist(ctx: TenantContext, input: unknown) {
  g(ctx);
  const data = parse(waitlistIn, input);
  const [w] = await ctx.db.insert(waitlistEntries).values({ ...data, ...scope(ctx) }).returning();
  return w;
}

export async function resolveWaitlist(ctx: TenantContext, id: string, action: "seat" | "leave", tableId?: string | null) {
  g(ctx);
  const [w] = await ctx.db.select().from(waitlistEntries).where(and(inBranch(ctx, waitlistEntries), eq(waitlistEntries.id, id), eq(waitlistEntries.status, "waiting")));
  if (!w) throw notFound("Registro de lista de espera");
  await assertTable(ctx, tableId);
  if (action === "seat") await seatTable(ctx, tableId);
  const [row] = await ctx.db.update(waitlistEntries)
    .set(action === "seat" ? { status: "seated", seatedAt: new Date(), tableId: tableId ?? null } : { status: "left" })
    .where(eq(waitlistEntries.id, id)).returning();
  return row;
}
