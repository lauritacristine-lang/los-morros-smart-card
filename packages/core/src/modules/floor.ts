import { randomBytes } from "node:crypto";
import { and, asc, desc, eq, inArray, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { diningTables, orders, payments, printers, qrCodes, stations, tableCartItems, tableGuests, waiterCalls, zones, type Executor } from "@fro/db";
import { scopedCrud } from "../crud";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { guard } from "../permissions";
import { guestCountIn, parse, printerIn, stationIn, tableIn, tableStatusIn, zoneIn } from "../schemas";
import { tableStatusFor } from "../state/table";
import { inBranch, scope, type TenantContext } from "../tenant";
import { getBranchSettings } from "./settings";

export const zonesCrud = scopedCrud({ table: zones, entity: "Zona", schema: zoneIn, module: "tables_qr", read: "floor:read", write: "tables:manage", orderBy: "sort" });
export const stationsCrud = scopedCrud({ table: stations, entity: "Estación", schema: stationIn, module: null, read: "kitchen:read", write: "settings:manage", orderBy: "name" });
export const printersCrud = scopedCrud({ table: printers, entity: "Impresora", schema: printerIn, module: null, read: "settings:read", write: "settings:manage", refs: { stationId: stations }, orderBy: "name" });

export const newQrToken = () => randomBytes(12).toString("base64url");

/** Al ocupar una mesa se guarda la hora una sola vez; liberarla la borra (ver resetTableSession). */
export const occupiedNow = sql`coalesce(${diningTables.occupiedAt}, now())`;

/** Comensales de cada mesa: el número que puso el mesero o, si no, los celulares que abrieron su QR. */
export async function guestCounts(db: Executor, tables: { id: string; guestCount: number | null }[]) {
  const out = new Map<string, number>();
  const ids = tables.filter((t) => t.guestCount == null).map((t) => t.id);
  if (ids.length) {
    const rows = await db.select({ tableId: tableGuests.tableId, n: sql<number>`count(*)::int` }).from(tableGuests)
      .where(inArray(tableGuests.tableId, ids)).groupBy(tableGuests.tableId);
    for (const r of rows) out.set(r.tableId, r.n);
  }
  for (const t of tables) if (t.guestCount != null) out.set(t.id, t.guestCount);
  return out;
}

export async function listTables(ctx: TenantContext) {
  guard(ctx, null, "floor:read");
  return ctx.db
    .select({ table: diningTables, qrToken: qrCodes.token, qrActive: qrCodes.active, scans: qrCodes.scans })
    .from(diningTables)
    .leftJoin(qrCodes, eq(qrCodes.tableId, diningTables.id))
    .where(inBranch(ctx, diningTables))
    .orderBy(asc(diningTables.number))
    .then((rows) => rows.map((r) => ({ ...r.table, qrToken: r.qrToken, qrActive: r.qrActive, scans: r.scans })));
}

async function assertZone(ctx: TenantContext, zoneId?: string | null) {
  if (!zoneId) return;
  const [z] = await ctx.db.select({ id: zones.id }).from(zones).where(and(inBranch(ctx, zones), eq(zones.id, zoneId)));
  if (!z) throw new AppError("VALIDATION_ERROR", "Zona inválida");
}

export async function createTable(ctx: TenantContext, input: unknown) {
  guard(ctx, "tables_qr", "tables:manage");
  const data = parse(tableIn, input);
  await assertZone(ctx, data.zoneId);
  try {
    return await ctx.db.transaction(async (tx) => {
      const [t] = await tx.insert(diningTables).values({ ...data, ...scope(ctx) }).returning();
      await tx.insert(qrCodes).values({ ...scope(ctx), tableId: t.id, token: newQrToken() });
      await audit(tx, ctx, "create", "table", t.id);
      return t;
    });
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("CONFLICT", `Ya existe la mesa ${data.number}`);
  }
}

export async function updateTable(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "tables_qr", "tables:manage");
  const data = parse(tableIn.partial(), input);
  await assertZone(ctx, data.zoneId);
  try {
    const [t] = await ctx.db.update(diningTables).set(data).where(and(inBranch(ctx, diningTables), eq(diningTables.id, id))).returning();
    if (!t) throw notFound("Mesa");
    await audit(ctx.db, ctx, "update", "table", id, data);
    return t;
  } catch (e) {
    if (e instanceof AppError) throw e;
    throw new AppError("CONFLICT", "Ese número de mesa ya existe");
  }
}

export async function deleteTable(ctx: TenantContext, id: string) {
  guard(ctx, "tables_qr", "tables:manage");
  const open = await ctx.db.select({ id: orders.id }).from(orders)
    .where(and(inBranch(ctx, orders), eq(orders.tableId, id), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled"))).limit(1);
  if (open.length) throw new AppError("CONFLICT", "La mesa tiene una cuenta abierta");
  const rows = await ctx.db.delete(diningTables).where(and(inBranch(ctx, diningTables), eq(diningTables.id, id))).returning({ id: diningTables.id });
  if (!rows.length) throw notFound("Mesa");
  await audit(ctx.db, ctx, "delete", "table", id);
  return { id };
}

export async function regenerateQr(ctx: TenantContext, tableId: string) {
  guard(ctx, "tables_qr", "tables:manage");
  const [row] = await ctx.db.update(qrCodes).set({ token: newQrToken(), scans: 0 }).where(and(inBranch(ctx, qrCodes), eq(qrCodes.tableId, tableId))).returning();
  if (!row) throw notFound("QR");
  await audit(ctx.db, ctx, "regenerate", "qr", row.id);
  return row;
}

/** Recalcula el estado de una mesa a partir de sus pedidos abiertos.
 *  Sin pedidos abiertos la mesa queda libre (se pagó o se canceló todo). */
export async function refreshTableStatus(tx: Executor, ctx: TenantContext, tableId: string, opts: { billRequested?: boolean } = {}) {
  const [t] = await tx.select().from(diningTables).where(and(inBranch(ctx, diningTables), eq(diningTables.id, tableId)));
  if (!t) return;
  const open = await tx.select({ status: orders.status, payStatus: orders.payStatus }).from(orders)
    .where(and(eq(orders.tableId, tableId), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")));
  const billRequested = opts.billRequested ?? t.status === "bill_requested";
  const status = open.length ? tableStatusFor(open, billRequested) : "free";
  await tx.update(diningTables)
    .set({ status, lastActivityAt: new Date(), ...(status === "free" ? { waiterCallAt: null } : { occupiedAt: occupiedNow }) })
    .where(eq(diningTables.id, tableId));
  if (status === "free") await clearTableCarts(tx, [tableId]);
  return status;
}

export async function setTableStatus(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "floor", "floor:update");
  const { status } = parse(tableStatusIn, input);
  if (status === "free") {
    const open = await ctx.db.select({ id: orders.id }).from(orders)
      .where(and(eq(orders.tableId, id), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled"))).limit(1);
    if (open.length) throw new AppError("CONFLICT", "No puedes liberar una mesa con cuenta pendiente");
  }
  const [t] = await ctx.db.update(diningTables).set({ status, lastActivityAt: new Date(), ...(status === "free" ? { waiterCallAt: null } : { occupiedAt: occupiedNow }) })
    .where(and(inBranch(ctx, diningTables), eq(diningTables.id, id))).returning();
  if (!t) throw notFound("Mesa");
  if (status === "free") await clearTableCarts(ctx.db, [id]);
  await audit(ctx.db, ctx, "set_status", "table", id, { status });
  return t;
}

/** Vista de salón: mesas, zonas, llamados abiertos y atendidos recientes */
export async function floorView(ctx: TenantContext) {
  guard(ctx, "floor", "floor:read");
  await autoReleaseTables(ctx);
  const [tables, zoneRows, calls, attended] = await Promise.all([
    listTables(ctx),
    ctx.db.select().from(zones).where(inBranch(ctx, zones)).orderBy(asc(zones.sort), asc(zones.name)),
    ctx.db.select({ id: waiterCalls.id, tableId: waiterCalls.tableId, reason: waiterCalls.reason, createdAt: waiterCalls.createdAt, number: diningTables.number })
      .from(waiterCalls).innerJoin(diningTables, eq(diningTables.id, waiterCalls.tableId))
      .where(and(inBranch(ctx, waiterCalls), isNull(waiterCalls.attendedAt))).orderBy(asc(waiterCalls.createdAt)),
    ctx.db.select({ id: waiterCalls.id, tableId: waiterCalls.tableId, reason: waiterCalls.reason, createdAt: waiterCalls.createdAt, attendedAt: waiterCalls.attendedAt, number: diningTables.number })
      .from(waiterCalls).innerJoin(diningTables, eq(diningTables.id, waiterCalls.tableId))
      .where(and(inBranch(ctx, waiterCalls), isNotNull(waiterCalls.attendedAt))).orderBy(desc(waiterCalls.attendedAt)).limit(8),
  ]);
  const [guests, debt] = await Promise.all([
    guestCounts(ctx.db, tables),
    // Consumo de la mesa: lo que suman sus pedidos sin pagar
    ctx.db.select({ tableId: orders.tableId, total: sql<string>`sum(${orders.total})` }).from(orders)
      .where(and(inBranch(ctx, orders), isNotNull(orders.tableId), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")))
      .groupBy(orders.tableId),
  ]);
  // Menos lo que ya abonaron con pago dividido
  const partial = await ctx.db.select({ tableId: orders.tableId, paid: sql<string>`sum(${payments.amount})` }).from(payments)
    .innerJoin(orders, eq(orders.id, payments.orderId))
    .where(and(inBranch(ctx, orders), isNotNull(orders.tableId), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")))
    .groupBy(orders.tableId);
  const paidMap = new Map(partial.map((d) => [d.tableId, Number(d.paid)]));
  const consumo = new Map(debt.map((d) => [d.tableId, Math.max(0, Math.round((Number(d.total) - (paidMap.get(d.tableId) ?? 0)) * 100) / 100)]));
  const rows = tables.map((t) => ({ ...t, guests: guests.get(t.id) ?? 0, consumo: consumo.get(t.id) ?? 0 }));
  const occupied = rows.filter((t) => t.status !== "free").length;
  const waiting = rows.filter((t) => t.status === "awaiting_payment" || t.status === "bill_requested").length;
  return { tables: rows, zones: zoneRows, calls, attended, stats: { total: rows.length, occupied, free: rows.length - occupied, waiting } };
}

export async function attendCall(ctx: TenantContext, callId: string) {
  guard(ctx, "floor", "floor:update");
  const [c] = await ctx.db.update(waiterCalls).set({ attendedAt: new Date(), attendedBy: ctx.userId })
    .where(and(inBranch(ctx, waiterCalls), eq(waiterCalls.id, callId), isNull(waiterCalls.attendedAt))).returning();
  if (!c) throw notFound("Llamado");
  const pending = await ctx.db.select({ id: waiterCalls.id }).from(waiterCalls).where(and(eq(waiterCalls.tableId, c.tableId), isNull(waiterCalls.attendedAt))).limit(1);
  if (!pending.length) await ctx.db.update(diningTables).set({ waiterCallAt: null }).where(eq(diningTables.id, c.tableId));
  return c;
}

/** Libera mesas sin movimiento y sin deuda tras X minutos (ajuste de la sucursal) */
export async function autoReleaseTables(ctx: TenantContext) {
  const s = await getBranchSettings(ctx);
  if (!s.autoCloseMinutes) return 0;
  const limit = new Date(Date.now() - s.autoCloseMinutes * 60_000);
  const candidates = await ctx.db.select({ id: diningTables.id }).from(diningTables)
    .where(and(inBranch(ctx, diningTables), ne(diningTables.status, "free"), or(isNull(diningTables.lastActivityAt), lt(diningTables.lastActivityAt, limit))));
  if (!candidates.length) return 0;
  const ids = candidates.map((c) => c.id);
  const withDebt = await ctx.db.selectDistinct({ tableId: orders.tableId }).from(orders)
    .where(and(inArray(orders.tableId, ids), ne(orders.payStatus, "paid"), ne(orders.status, "cancelled")));
  const debt = new Set(withDebt.map((d) => d.tableId));
  const free = ids.filter((id) => !debt.has(id));
  if (free.length) {
    await ctx.db.update(diningTables).set({ status: "free", waiterCallAt: null }).where(inArray(diningTables.id, free));
    await clearTableCarts(ctx.db, free);
  }
  return free.length;
}

/** Mesa liberada: su pedido compartido sin enviar se descarta para que la siguiente mesa empiece limpia. */
export async function clearTableCarts(tx: Executor, tableIds: string[]) {
  if (!tableIds.length) return;
  await tx.delete(tableCartItems).where(inArray(tableCartItems.tableId, tableIds));
  // Termina la visita: se borran los comensales contados y la hora en que se ocupó
  await tx.delete(tableGuests).where(inArray(tableGuests.tableId, tableIds));
  await tx.update(diningTables).set({ occupiedAt: null, guestCount: null }).where(inArray(diningTables.id, tableIds));
  // Una mesa libre no tiene a quién atender: se cierran sus llamados abiertos (p. ej. "Pide la cuenta" tras cobrar en caja)
  await tx.update(waiterCalls).set({ attendedAt: new Date() }).where(and(inArray(waiterCalls.tableId, tableIds), isNull(waiterCalls.attendedAt)));
}

/** El mesero corrige cuántos comensales hay (null vuelve a contar los celulares). */
export async function setGuestCount(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "floor", "floor:update");
  const { guests } = parse(guestCountIn, input);
  const [t] = await ctx.db.update(diningTables).set({ guestCount: guests, lastActivityAt: new Date() })
    .where(and(inBranch(ctx, diningTables), eq(diningTables.id, id))).returning();
  if (!t) throw notFound("Mesa");
  return { id, guests: (await guestCounts(ctx.db, [t])).get(id) ?? 0 };
}
