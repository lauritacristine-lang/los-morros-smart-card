/* Impresión de comandas y tickets.
 * El servidor arma el documento y lo deja en print_jobs. En el local corre el puente (tools/print-bridge):
 * pregunta cada pocos segundos con su token, imprime por red (ESC/POS, puerto 9100) y avisa el resultado.
 * Así funciona aunque el sistema esté en la nube y las impresoras en la red del restaurante. */
import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { and, asc, eq, inArray, lt, or, sql } from "drizzle-orm";
import { branches, branchSettings, brandingSettings, diningTables, orderItems, orders, printers, printJobs, type DB, type Executor } from "@fro/db";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { assertCan } from "../permissions";
import { inBranch, scope, type TenantContext } from "../tenant";
import { CHANNEL_LABEL, PAY_LABEL } from "./print-labels";

type Line = { text: string; bold?: boolean; big?: boolean; align?: "left" | "center" | "right" };
const MAX_ATTEMPTS = 5;
const width = (paper: string) => (paper === "58mm" ? 32 : 48);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");
const two = (label: string, value: string, w: number) => {
  const space = Math.max(1, w - label.length - value.length);
  return label.length + value.length + 1 > w ? `${label.slice(0, w - value.length - 2)}… ${value}` : `${label}${" ".repeat(space)}${value}`;
};
const hhmm = (d: Date, tz: string) => d.toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit", timeZone: tz });

async function header(tx: Executor, ctx: TenantContext, orderId: string) {
  const [row] = await tx.select({ o: orders, table: diningTables.number }).from(orders)
    .leftJoin(diningTables, eq(diningTables.id, orders.tableId)).where(and(inBranch(ctx, orders), eq(orders.id, orderId)));
  if (!row) return null;
  const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  const [st] = await tx.select({ tz: branchSettings.timezone, currency: branchSettings.currency }).from(branchSettings).where(eq(branchSettings.branchId, ctx.branchId));
  return { o: row.o, table: row.table, items, tz: st?.tz ?? "America/Mexico_City", currency: st?.currency ?? "MXN" };
}

const where = (h: { o: typeof orders.$inferSelect; table: number | null }) =>
  h.table ? `Mesa ${h.table}` : h.o.customerName ? `${CHANNEL_LABEL[h.o.channel] ?? h.o.channel} · ${h.o.customerName}` : CHANNEL_LABEL[h.o.channel] ?? h.o.channel;

/** Comandas: una por impresora de estación (o la general) con solo sus platos. Se llama al entrar a cocina. */
export async function queueKitchenTickets(tx: Executor, ctx: TenantContext, orderId: string) {
  const ps = await tx.select().from(printers).where(and(inBranch(ctx, printers), eq(printers.active, true), inArray(printers.role, ["kitchen", "both"])));
  if (!ps.length) return 0;
  const h = await header(tx, ctx, orderId);
  if (!h) return 0;
  const general = ps.filter((p) => !p.stationId);
  const groups = new Map<string, { printer: typeof ps[number]; items: typeof h.items }>();
  for (const it of h.items) {
    const targets = ps.filter((p) => p.stationId && p.stationId === it.stationId);
    for (const p of targets.length ? targets : general) {
      const g = groups.get(p.id) ?? { printer: p, items: [] };
      g.items.push(it);
      groups.set(p.id, g);
    }
  }
  const jobs = [...groups.values()].map(({ printer, items }) => {
    const lines: Line[] = [
      { text: `#${h.o.number}`, big: true, bold: true, align: "center" },
      { text: where(h), bold: true, align: "center" },
      { text: hhmm(h.o.createdAt, h.tz), align: "center" },
      { text: "-".repeat(width(printer.paper)) },
    ];
    for (const it of items) {
      lines.push({ text: `${it.qty} x ${it.name}${it.variantName ? ` (${it.variantName})` : ""}`, bold: true, big: true });
      for (const m of (it.modifiers as string[] | null) ?? []) lines.push({ text: `   + ${m}` });
      if (it.notes) lines.push({ text: `   >> ${it.notes}`, bold: true });
      if (it.dinerName) lines.push({ text: `   (${it.dinerName})` });
    }
    if (h.o.notes) lines.push({ text: "-".repeat(width(printer.paper)) }, { text: `Nota: ${h.o.notes}`, bold: true });
    return { ...scope(ctx), printerId: printer.id, orderId, kind: "kitchen" as const, doc: { paper: printer.paper, lines } };
  });
  if (jobs.length) await tx.insert(printJobs).values(jobs);
  return jobs.length;
}

/** Ticket de cobro (no es factura). Se llama al registrar el pago o al pedir reimpresión. */
export async function queueReceipt(tx: Executor, ctx: TenantContext, orderId: string, method?: string | null) {
  const ps = await tx.select().from(printers).where(and(inBranch(ctx, printers), eq(printers.active, true), inArray(printers.role, ["receipt", "both"])));
  if (!ps.length) return 0;
  const h = await header(tx, ctx, orderId);
  if (!h) return 0;
  const [brand] = await tx.select({ name: brandingSettings.displayName }).from(brandingSettings).where(eq(brandingSettings.organizationId, ctx.organizationId));
  const [br] = await tx.select({ name: branches.name, address: branches.address }).from(branches).where(eq(branches.id, ctx.branchId));
  const fmt = (n: number) => new Intl.NumberFormat("es-MX", { style: "currency", currency: h.currency }).format(Number(n));
  const jobs = ps.map((printer) => {
    const w = width(printer.paper);
    const lines: Line[] = [
      { text: brand?.name ?? br?.name ?? "", bold: true, big: true, align: "center" },
      ...(br?.address ? [{ text: br.address, align: "center" as const }] : []),
      { text: `${where(h)} · Pedido #${h.o.number}`, align: "center" },
      { text: h.o.createdAt.toLocaleString("es-MX", { timeZone: h.tz, dateStyle: "short", timeStyle: "short" }), align: "center" },
      { text: "-".repeat(w) },
      ...h.items.flatMap((it) => [{ text: two(`${it.qty} ${it.name}${it.variantName ? ` ${it.variantName}` : ""}`, fmt(it.lineTotal), w) }]),
      { text: "-".repeat(w) },
      { text: two("Subtotal", fmt(h.o.subtotal), w) },
      ...(Number(h.o.service) ? [{ text: two("Servicio", fmt(h.o.service), w) }] : []),
      ...(Number(h.o.deliveryFee) ? [{ text: two("Envío", fmt(h.o.deliveryFee), w) }] : []),
      ...(Number(h.o.discount) ? [{ text: two("Descuento", `-${fmt(h.o.discount)}`, w) }] : []),
      { text: two("TOTAL", fmt(h.o.total), w), bold: true, big: true },
      ...(method ? [{ text: `Pagado con ${PAY_LABEL[method] ?? method}`, align: "center" as const }] : []),
      { text: "" },
      { text: "Este ticket no es un comprobante fiscal.", align: "center" },
      { text: "Gracias por tu visita", align: "center" },
    ];
    return { ...scope(ctx), printerId: printer.id, orderId, kind: "receipt" as const, doc: { paper: printer.paper, lines } };
  });
  await tx.insert(printJobs).values(jobs);
  return jobs.length;
}

/* ───────── Panel ───────── */

export async function reprint(ctx: TenantContext, orderId: string, kind: "kitchen" | "receipt") {
  assertCan(ctx, "orders:read");
  const [o] = await ctx.db.select({ id: orders.id }).from(orders).where(and(inBranch(ctx, orders), eq(orders.id, orderId)));
  if (!o) throw notFound("Pedido");
  const n = kind === "kitchen" ? await queueKitchenTickets(ctx.db, ctx, orderId) : await queueReceipt(ctx.db, ctx, orderId);
  if (!n) throw new AppError("CONFLICT", kind === "kitchen" ? "No hay impresoras de comandas activas" : "No hay impresoras de tickets activas");
  return { queued: n };
}

export async function testPrinter(ctx: TenantContext, printerId: string) {
  assertCan(ctx, "settings:manage");
  const [p] = await ctx.db.select().from(printers).where(and(inBranch(ctx, printers), eq(printers.id, printerId)));
  if (!p) throw notFound("Impresora");
  await ctx.db.insert(printJobs).values({ ...scope(ctx), printerId: p.id, kind: "test", doc: { paper: p.paper, lines: [
    { text: "Prueba de impresión", big: true, bold: true, align: "center" }, { text: p.name, align: "center" }, { text: "Ñandú · acentos: áéíóú", align: "center" },
  ] } });
  return { ok: true };
}

/** Estado para Ajustes: puente conectado y trabajos recientes. */
export async function printStatus(ctx: TenantContext) {
  assertCan(ctx, "settings:read");
  const [st] = await ctx.db.select({ hash: branchSettings.printBridgeTokenHash, seen: branchSettings.printBridgeSeenAt }).from(branchSettings).where(inBranch(ctx, branchSettings));
  const recent = await ctx.db.select({ id: printJobs.id, kind: printJobs.kind, status: printJobs.status, error: printJobs.error, attempts: printJobs.attempts, createdAt: printJobs.createdAt, printerId: printJobs.printerId })
    .from(printJobs).where(inBranch(ctx, printJobs)).orderBy(sql`${printJobs.createdAt} desc`).limit(15);
  const pending = recent.filter((j) => j.status === "pending" || j.status === "printing").length;
  return { bridgeConfigured: !!st?.hash, bridgeSeenAt: st?.seen ?? null, online: !!st?.seen && Date.now() - st.seen.getTime() < 60_000, pending, recent };
}

/** Crea (o cambia) el token del puente. Se muestra UNA vez. */
export async function rotateBridgeToken(ctx: TenantContext) {
  assertCan(ctx, "settings:manage");
  const secret = randomBytes(24).toString("base64url");
  const token = `${ctx.branchId}.${secret}`;
  await ctx.db.update(branchSettings).set({ printBridgeTokenHash: sha(token), printBridgeSeenAt: null }).where(inBranch(ctx, branchSettings));
  await audit(ctx.db, ctx, "rotate", "print_bridge");
  return { token };
}

/* ───────── Puente (sin sesión; con token de sucursal) ───────── */

async function bridgeBranch(db: DB, token: string | null) {
  const m = token?.match(/^([0-9a-f-]{36})\.([A-Za-z0-9_-]{20,})$/);
  if (!m) throw new AppError("UNAUTHENTICATED", "Token inválido");
  const [st] = await db.select({ hash: branchSettings.printBridgeTokenHash, branchId: branchSettings.branchId, organizationId: branchSettings.organizationId })
    .from(branchSettings).where(eq(branchSettings.branchId, m[1]));
  const a = Buffer.from(st?.hash ?? "0".repeat(64), "hex"), b = Buffer.from(sha(token!), "hex");
  if (!st?.hash || !timingSafeEqual(a, b)) throw new AppError("UNAUTHENTICATED", "Token inválido");
  await db.update(branchSettings).set({ printBridgeSeenAt: new Date() }).where(eq(branchSettings.branchId, st.branchId));
  return st;
}

/** El puente reclama trabajos pendientes. Los que llevan >2 min "imprimiendo" se reintentan. */
export async function bridgeClaim(db: DB, token: string | null) {
  const st = await bridgeBranch(db, token);
  const stale = new Date(Date.now() - 120_000);
  const rows = await db.update(printJobs).set({ status: "printing", attempts: sql`${printJobs.attempts} + 1` })
    .where(inArray(printJobs.id, db.select({ id: printJobs.id }).from(printJobs)
      .where(and(eq(printJobs.branchId, st.branchId), or(eq(printJobs.status, "pending"), and(eq(printJobs.status, "printing"), lt(printJobs.createdAt, stale)))))
      .orderBy(asc(printJobs.createdAt)).limit(10)))
    .returning();
  const ids = [...new Set(rows.map((r) => r.printerId).filter((x): x is string => !!x))];
  const ps = ids.length ? await db.select({ id: printers.id, name: printers.name, address: printers.address }).from(printers).where(inArray(printers.id, ids)) : [];
  return rows.map((j) => {
    const p = ps.find((x) => x.id === j.printerId);
    return { id: j.id, kind: j.kind, attempts: j.attempts, printer: p ? { name: p.name, address: p.address } : null, doc: j.doc };
  });
}

export async function bridgeReport(db: DB, token: string | null, jobId: string, input: unknown) {
  const st = await bridgeBranch(db, token);
  const { ok, error } = (input ?? {}) as { ok?: boolean; error?: string };
  const [j] = await db.select().from(printJobs).where(and(eq(printJobs.id, jobId), eq(printJobs.branchId, st.branchId)));
  if (!j) throw notFound("Trabajo");
  const next = ok ? "done" : j.attempts >= MAX_ATTEMPTS ? "failed" : "pending";
  await db.update(printJobs).set({ status: next, error: ok ? null : String(error ?? "Error").slice(0, 300), printedAt: ok ? new Date() : null }).where(eq(printJobs.id, jobId));
  return { status: next };
}
