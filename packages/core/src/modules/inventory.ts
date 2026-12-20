import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { ingredients, products, purchaseOrderItems, purchaseOrders, recipeItems, suppliers } from "@fro/db";
import { assertRefs, scopedCrud } from "../crud";
import { AppError, notFound } from "../errors";
import { audit, emit } from "../events";
import { guard } from "../permissions";
import { ingredientIn, parse, purchaseOrderIn, recipeIn, supplierIn } from "../schemas";
import { inMenu } from "../menu-scope";
import { inBranch, scope, type TenantContext } from "../tenant";

const M = "inventory" as const;
export const suppliersCrud = scopedCrud({ table: suppliers, entity: "Proveedor", schema: supplierIn, module: M, read: "inventory:manage", write: "inventory:manage", orderBy: "name" });
export const ingredientsCrud = scopedCrud({ table: ingredients, entity: "Insumo", schema: ingredientIn, module: M, read: "inventory:manage", write: "inventory:manage", refs: { supplierId: suppliers }, orderBy: "name" });

export async function lowStock(ctx: TenantContext) {
  const all = await ingredientsCrud.list(ctx);
  return (all as (typeof ingredients.$inferSelect)[]).filter((i) => i.stock < i.parLevel);
}

export async function getRecipe(ctx: TenantContext, productId: string) {
  guard(ctx, M, "inventory:manage");
  return ctx.db.select().from(recipeItems).where(and(eq(recipeItems.organizationId, ctx.organizationId), eq(recipeItems.productId, productId)));
}

export async function setRecipe(ctx: TenantContext, productId: string, input: unknown) {
  guard(ctx, M, "inventory:manage");
  const { items } = parse(recipeIn, input);
  const [prod] = await ctx.db.select({ id: products.id }).from(products).where(and(await inMenu(ctx, products), eq(products.id, productId)));
  if (!prod) throw new AppError("VALIDATION_ERROR", "Referencia inválida: productId");
  const ingIds = [...new Set(items.map((i) => i.ingredientId))];
  if (ingIds.length) {
    const found = await ctx.db.select({ id: ingredients.id }).from(ingredients).where(and(inBranch(ctx, ingredients), inArray(ingredients.id, ingIds)));
    if (found.length !== ingIds.length) throw new AppError("VALIDATION_ERROR", "Insumo inválido en la receta");
  }
  return ctx.db.transaction(async (tx) => {
    await tx.delete(recipeItems).where(eq(recipeItems.productId, productId));
    if (items.length) await tx.insert(recipeItems).values(items.map((i) => ({ ...i, productId, organizationId: ctx.organizationId })));
    await audit(tx, ctx, "set_recipe", "product", productId);
    return tx.select().from(recipeItems).where(eq(recipeItems.productId, productId));
  });
}

export async function listPurchaseOrders(ctx: TenantContext) {
  guard(ctx, M, "inventory:manage");
  const pos = await ctx.db.select({ po: purchaseOrders, supplier: suppliers.name }).from(purchaseOrders)
    .leftJoin(suppliers, eq(suppliers.id, purchaseOrders.supplierId)).where(inBranch(ctx, purchaseOrders)).orderBy(desc(purchaseOrders.createdAt));
  const ids = pos.map((p) => p.po.id);
  const items = ids.length
    ? await ctx.db.select({ i: purchaseOrderItems, name: ingredients.name, unit: ingredients.unit }).from(purchaseOrderItems)
        .innerJoin(ingredients, eq(ingredients.id, purchaseOrderItems.ingredientId)).where(inArray(purchaseOrderItems.purchaseOrderId, ids))
    : [];
  return pos.map((p) => ({ ...p.po, supplier: p.supplier, items: items.filter((i) => i.i.purchaseOrderId === p.po.id).map((i) => ({ ...i.i, name: i.name, unit: i.unit })) }));
}

export async function createPurchaseOrder(ctx: TenantContext, input: unknown) {
  guard(ctx, M, "inventory:manage");
  const data = parse(purchaseOrderIn, input);
  await assertRefs(ctx, { supplierId: suppliers }, data);
  const ingIds = [...new Set(data.items.map((i) => i.ingredientId))];
  const found = await ctx.db.select({ id: ingredients.id }).from(ingredients).where(and(inBranch(ctx, ingredients), inArray(ingredients.id, ingIds)));
  if (found.length !== ingIds.length) throw new AppError("VALIDATION_ERROR", "Insumo inválido");
  return ctx.db.transaction(async (tx) => {
    const [po] = await tx.insert(purchaseOrders).values({ ...scope(ctx), supplierId: data.supplierId ?? null }).returning();
    await tx.insert(purchaseOrderItems).values(data.items.map((i) => ({ ...i, purchaseOrderId: po.id, organizationId: ctx.organizationId })));
    await emit(tx, ctx, "purchase_order.created", { purchaseOrderId: po.id, supplierId: po.supplierId });
    return po;
  });
}

export async function receivePurchaseOrder(ctx: TenantContext, id: string) {
  guard(ctx, M, "inventory:manage");
  return ctx.db.transaction(async (tx) => {
    const [po] = await tx.update(purchaseOrders).set({ status: "received", receivedAt: new Date() })
      .where(and(inBranch(ctx, purchaseOrders), eq(purchaseOrders.id, id), eq(purchaseOrders.status, "pending"))).returning();
    if (!po) throw new AppError("CONFLICT", "La orden no existe o ya fue procesada");
    const items = await tx.select().from(purchaseOrderItems).where(eq(purchaseOrderItems.purchaseOrderId, id));
    for (const i of items)
      await tx.update(ingredients).set({ stock: sql`${ingredients.stock} + ${i.qty}`, ...(i.unitCost > 0 ? { unitCost: i.unitCost } : {}) }).where(eq(ingredients.id, i.ingredientId));
    await audit(tx, ctx, "receive", "purchase_order", id);
    return po;
  });
}

export async function cancelPurchaseOrder(ctx: TenantContext, id: string) {
  guard(ctx, M, "inventory:manage");
  const [po] = await ctx.db.update(purchaseOrders).set({ status: "cancelled" })
    .where(and(inBranch(ctx, purchaseOrders), eq(purchaseOrders.id, id), eq(purchaseOrders.status, "pending"))).returning();
  if (!po) throw notFound("Orden de compra pendiente");
  return po;
}

export const ingredientOrder = asc(ingredients.name);
