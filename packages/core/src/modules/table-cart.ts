/* Pedido compartido de la mesa.
 * Todos los que escanean el QR de una mesa ven y ajustan el mismo carrito; cada plato guarda quién lo agregó.
 * Al enviarlo se convierte en un pedido normal (mismas validaciones de precio, agotados y horario) y el carrito se vacía.
 * Si dos personas tocan "Enviar" a la vez, solo una lo envía: la otra recibe "ya se envió". */
import { and, asc, eq, gt, sql } from "drizzle-orm";
import { orders, products, tableCartItems, type DB } from "@fro/db";
import { AppError } from "../errors";
import { inMenu } from "../menu-scope";
import { cartAddIn, cartSendIn, cartUpdateIn, parse } from "../schemas";
import { inBranch, type TenantContext } from "../tenant";
import { getBranchSettings } from "./settings";
import { createOrder } from "./orders";

const MAX_ITEMS = 60;
/** Un carrito olvidado (la mesa nunca se liberó) deja de mostrarse a las 12 horas. */
const fresh = () => gt(tableCartItems.createdAt, sql`now() - interval '12 hours'`);
type Table = { id: string; status: string };

async function assertCanOrder(ctx: TenantContext, table: Table) {
  const s = await getBranchSettings(ctx);
  if (s.qrRequiresOpenTable && table.status === "free")
    throw new AppError("TABLE_CLOSED", "Pide a tu mesero que abra la mesa para poder ordenar desde aquí.");
}

export async function getCart(db: DB, table: Table) {
  return db.select({
    id: tableCartItems.id, productId: tableCartItems.productId, variantId: tableCartItems.variantId, modifierIds: tableCartItems.modifierIds,
    qty: tableCartItems.qty, notes: tableCartItems.notes, dinerName: tableCartItems.dinerName,
  }).from(tableCartItems).where(and(eq(tableCartItems.tableId, table.id), fresh())).orderBy(asc(tableCartItems.createdAt));
}

export async function addToCart(ctx: TenantContext, table: Table, input: unknown) {
  await assertCanOrder(ctx, table);
  const data = parse(cartAddIn, input);
  const [p] = await ctx.db.select({ id: products.id }).from(products).where(and(await inMenu(ctx, products), eq(products.id, data.productId)));
  if (!p) throw new AppError("VALIDATION_ERROR", "Ese plato ya no está en la carta");
  const mods = [...new Set(data.modifierIds)].sort();
  const items = await getCart(ctx.db, table);
  // Mismo plato, misma opción y misma persona: se suma a la línea que ya existe
  const same = items.find((i) => i.productId === data.productId && (i.variantId ?? null) === (data.variantId ?? null)
    && [...i.modifierIds].sort().join() === mods.join() && (i.dinerName ?? null) === data.dinerName && (i.notes ?? null) === data.notes);
  if (same) {
    await ctx.db.update(tableCartItems).set({ qty: Math.min(20, same.qty + data.qty) }).where(eq(tableCartItems.id, same.id));
  } else {
    if (items.length >= MAX_ITEMS) throw new AppError("CONFLICT", "El pedido de la mesa ya tiene muchos platos. Envíalo y sigue pidiendo");
    await ctx.db.insert(tableCartItems).values({
      organizationId: ctx.organizationId, branchId: ctx.branchId, tableId: table.id, productId: data.productId,
      variantId: data.variantId ?? null, modifierIds: mods, qty: data.qty, notes: data.notes, dinerName: data.dinerName,
    });
  }
  return getCart(ctx.db, table);
}

/** Cualquiera en la mesa puede ajustar cantidades o notas (qty 0 = quitar). */
export async function updateCartItem(ctx: TenantContext, table: Table, itemId: string, input: unknown) {
  const data = parse(cartUpdateIn, input);
  const where = and(eq(tableCartItems.id, itemId), eq(tableCartItems.tableId, table.id));
  if (data.qty === 0) await ctx.db.delete(tableCartItems).where(where);
  else await ctx.db.update(tableCartItems).set({ ...(data.qty ? { qty: data.qty } : {}), ...(input && typeof input === "object" && "notes" in input ? { notes: data.notes } : {}) }).where(where);
  return getCart(ctx.db, table);
}

export async function sendCart(ctx: TenantContext, table: Table, input: unknown) {
  const { idempotencyKey } = parse(cartSendIn, input);
  // Reintento del mismo envío (se cortó la conexión): devuelve el pedido que ya se creó
  const [done] = await ctx.db.select().from(orders).where(and(inBranch(ctx, orders), eq(orders.idempotencyKey, idempotencyKey)));
  if (done) return done;
  await assertCanOrder(ctx, table);
  // Reclamo atómico: borra y devuelve las líneas. Si otra persona ya lo envió, aquí no queda nada.
  const taken = await ctx.db.delete(tableCartItems).where(and(eq(tableCartItems.tableId, table.id), fresh())).returning();
  if (!taken.length) throw new AppError("CONFLICT", "El pedido de la mesa ya se envió o está vacío");
  try {
    return await createOrder(ctx, {
      channel: "qr", tableId: table.id, idempotencyKey,
      items: taken.map((i) => ({ productId: i.productId, qty: i.qty, variantId: i.variantId, modifierIds: i.modifierIds, notes: i.notes, dinerName: i.dinerName })),
    }, { public: true });
  } catch (e) {
    // No se pudo (agotado, horario, etc.): el carrito vuelve tal cual para corregirlo
    await ctx.db.insert(tableCartItems).values(taken.map(({ id: _id, ...rest }) => rest));
    throw e;
  }
}
