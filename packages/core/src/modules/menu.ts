import { and, asc, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { menuCategories, productBranchOverrides, productModifiers, products, productVariants, reviews, stations } from "@fro/db";
import { assertRefs, scopedCrud } from "../crud";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { guard } from "../permissions";
import { assertMenuEditable, effective, inMenu, menuSource, overridesFor } from "../menu-scope";
import { branchPriceIn, categoryIn, parse, productIn, reviewHiddenIn } from "../schemas";
import { inBranch, scope, type TenantContext } from "../tenant";

const baseCategoriesCrud = scopedCrud({ table: menuCategories, entity: "Categoría", schema: categoryIn, module: "digital_menu", read: "menu:read", write: "menu:manage", orderBy: "sort" });
/** Con carta compartida, las categorías solo se editan en la sucursal catálogo (ahí ctx.branchId = catálogo). */
export const categoriesCrud = {
  ...baseCategoriesCrud,
  async list(ctx: TenantContext) {
    guard(ctx, "digital_menu", "menu:read");
    return ctx.db.select().from(menuCategories).where(await inMenu(ctx, menuCategories)).orderBy(asc(menuCategories.sort));
  },
  async create(ctx: TenantContext, input: unknown) { await assertMenuEditable(ctx); return baseCategoriesCrud.create(ctx, input); },
  async update(ctx: TenantContext, id: string, input: unknown) { await assertMenuEditable(ctx); return baseCategoriesCrud.update(ctx, id, input); },
  async remove(ctx: TenantContext, id: string) { await assertMenuEditable(ctx); return baseCategoriesCrud.remove(ctx, id); },
};

export async function createCategory(ctx: TenantContext, input: unknown) {
  await assertMenuEditable(ctx);
  const existing = await categoriesCrud.list(ctx);
  const row = await categoriesCrud.create(ctx, input);
  await ctx.db.update(menuCategories).set({ sort: existing.length }).where(eq(menuCategories.id, (row as { id: string }).id));
  return row;
}

/** Mueve una categoría arriba o abajo */
export async function moveCategory(ctx: TenantContext, id: string, dir: "up" | "down") {
  guard(ctx, "digital_menu", "menu:manage");
  await assertMenuEditable(ctx);
  const list = await ctx.db.select().from(menuCategories).where(inBranch(ctx, menuCategories)).orderBy(asc(menuCategories.sort), asc(menuCategories.name));
  const i = list.findIndex((c) => c.id === id);
  if (i < 0) throw notFound("Categoría");
  const j = dir === "up" ? i - 1 : i + 1;
  if (j < 0 || j >= list.length) return list;
  [list[i], list[j]] = [list[j], list[i]];
  await ctx.db.transaction(async (tx) => {
    for (const [k, c] of list.entries()) await tx.update(menuCategories).set({ sort: k }).where(eq(menuCategories.id, c.id));
  });
  return list;
}

export async function listMenu(ctx: TenantContext) {
  guard(ctx, null, "menu:read");
  const src = await menuSource(ctx);
  const [cats, rawProds] = await Promise.all([
    ctx.db.select().from(menuCategories).where(await inMenu(ctx, menuCategories)).orderBy(asc(menuCategories.sort), asc(menuCategories.name)),
    ctx.db.select().from(products).where(await inMenu(ctx, products)).orderBy(asc(products.sort), asc(products.name)),
  ]);
  const ov = await overridesFor(ctx, rawProds.map((p) => p.id));
  const prods = rawProds.map((p) => effective(p, ov));
  const ids = prods.map((p) => p.id);
  const [vars, mods] = ids.length
    ? await Promise.all([
        ctx.db.select().from(productVariants).where(inArray(productVariants.productId, ids)).orderBy(asc(productVariants.sort)),
        ctx.db.select().from(productModifiers).where(inArray(productModifiers.productId, ids)).orderBy(asc(productModifiers.sort)),
      ])
    : [[], []];
  const full = prods.map((p) => ({ ...p, variants: vars.filter((v) => v.productId === p.id), modifiers: mods.filter((m) => m.productId === p.id) }));
  return { categories: cats, products: full, shared: { enabled: src.shared, isCatalog: src.isCatalog, catalogName: src.catalogName } };
}

export async function getProduct(ctx: TenantContext, id: string) {
  const { products: all } = await listMenu(ctx);
  const p = all.find((x) => x.id === id);
  if (!p) throw notFound("Plato");
  return p;
}

export async function saveProduct(ctx: TenantContext, id: string | null, input: unknown) {
  guard(ctx, "digital_menu", "menu:manage");
  await assertMenuEditable(ctx);
  const { variants, modifiers, ...data } = parse(productIn, input);
  if (data.compareAtPrice != null && data.compareAtPrice <= data.price) data.compareAtPrice = null;
  await assertRefs(ctx, { categoryId: menuCategories, stationId: stations }, data);
  return ctx.db.transaction(async (tx) => {
    let row;
    if (id) {
      [row] = await tx.update(products).set(data).where(and(inBranch(ctx, products), eq(products.id, id))).returning();
      if (!row) throw notFound("Plato");
      await tx.delete(productVariants).where(eq(productVariants.productId, id));
      await tx.delete(productModifiers).where(eq(productModifiers.productId, id));
    } else {
      [row] = await tx.insert(products).values({ ...data, ...scope(ctx) }).returning();
    }
    if (variants.length) await tx.insert(productVariants).values(variants.map((v, i) => ({ ...v, sort: i, productId: row.id, organizationId: ctx.organizationId })));
    if (modifiers.length) await tx.insert(productModifiers).values(modifiers.map((m, i) => ({ ...m, sort: i, productId: row.id, organizationId: ctx.organizationId })));
    await audit(tx, ctx, id ? "update" : "create", "product", row.id);
    return row;
  });
}

export async function setAvailability(ctx: TenantContext, id: string, isAvailable: boolean) {
  guard(ctx, "digital_menu", "menu:manage");
  const src = await menuSource(ctx);
  if (src.shared) {
    // Carta compartida: "agotado" es de cada sucursal
    await assertInMenu(ctx, id);
    await upsertOverride(ctx, id, { isAvailable: !!isAvailable });
    await audit(ctx.db, ctx, isAvailable ? "available" : "sold_out", "product", id);
    return { id, isAvailable: !!isAvailable };
  }
  const [row] = await ctx.db.update(products).set({ isAvailable: !!isAvailable }).where(and(inBranch(ctx, products), eq(products.id, id))).returning();
  if (!row) throw notFound("Plato");
  await audit(ctx.db, ctx, isAvailable ? "available" : "sold_out", "product", id);
  return row;
}

/** Precio propio de esta sucursal para un plato de la carta compartida (null = usa el precio base). */
export async function setBranchPrice(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "digital_menu", "menu:manage");
  const src = await menuSource(ctx);
  if (!src.shared) throw new AppError("CONFLICT", "Activa la carta compartida en Sucursales para usar precios por sucursal");
  const { price } = parse(branchPriceIn, input);
  await assertInMenu(ctx, id);
  await upsertOverride(ctx, id, { price });
  await audit(ctx.db, ctx, "branch_price", "product", id, { price });
  return { id, price };
}

async function assertInMenu(ctx: TenantContext, id: string) {
  const [p] = await ctx.db.select({ id: products.id }).from(products).where(and(await inMenu(ctx, products), eq(products.id, id)));
  if (!p) throw notFound("Plato");
}

async function upsertOverride(ctx: TenantContext, productId: string, patch: { price?: number | null; isAvailable?: boolean }) {
  await ctx.db.insert(productBranchOverrides)
    .values({ organizationId: ctx.organizationId, branchId: ctx.branchId, productId, price: patch.price ?? null, isAvailable: patch.isAvailable ?? true })
    .onConflictDoUpdate({ target: [productBranchOverrides.branchId, productBranchOverrides.productId], set: { ...patch, updatedAt: new Date() } });
}

export async function deleteProduct(ctx: TenantContext, id: string) {
  guard(ctx, "digital_menu", "menu:manage");
  await assertMenuEditable(ctx);
  const rows = await ctx.db.delete(products).where(and(inBranch(ctx, products), eq(products.id, id))).returning({ id: products.id });
  if (!rows.length) throw notFound("Plato");
  await audit(ctx.db, ctx, "delete", "product", id);
  return { id };
}

/** ¿Está la categoría dentro de su horario? (hora local HH:MM) */
export function categoryOpen(c: { active: boolean; availableFrom: string | null; availableTo: string | null }, nowHHMM: string) {
  if (!c.active) return false;
  if (!c.availableFrom || !c.availableTo) return true;
  const from = c.availableFrom.slice(0, 5), to = c.availableTo.slice(0, 5);
  return from <= to ? nowHHMM >= from && nowHHMM <= to : nowHHMM >= from || nowHHMM <= to;
}

export function localHHMM(timezone: string, d = new Date()) {
  try {
    return new Intl.DateTimeFormat("en-GB", { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: timezone }).format(d);
  } catch {
    throw new AppError("VALIDATION_ERROR", "Zona horaria inválida");
  }
}

/* ───────────── Reseñas de platos (las dejan los comensales desde el QR de su mesa) ───────────── */
export async function listProductReviews(ctx: TenantContext, productId: string) {
  guard(ctx, "digital_menu", "menu:read");
  await assertInMenu(ctx, productId);
  return ctx.db.select({ id: reviews.id, authorName: reviews.authorName, rating: reviews.rating, comment: reviews.comment, hidden: reviews.hidden, createdAt: reviews.createdAt })
    .from(reviews).where(and(eq(reviews.organizationId, ctx.organizationId), eq(reviews.productId, productId)))
    .orderBy(desc(reviews.createdAt)).limit(200);
}

/** Ocultar o volver a mostrar una reseña en la carta. No se borra: el restaurante la sigue viendo. */
export async function setReviewHidden(ctx: TenantContext, id: string, input: unknown) {
  guard(ctx, "digital_menu", "menu:manage");
  const { hidden } = parse(reviewHiddenIn, input);
  const [row] = await ctx.db.update(reviews).set({ hidden })
    .where(and(eq(reviews.id, id), eq(reviews.organizationId, ctx.organizationId), isNotNull(reviews.productId))).returning({ id: reviews.id });
  if (!row) throw notFound("Reseña");
  await audit(ctx.db, ctx, hidden ? "hide" : "show", "review", id);
  return { ok: true };
}
