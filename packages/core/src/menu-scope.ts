/* Carta compartida entre sucursales.
 * Apagada: cada sucursal tiene su propia carta (comportamiento original).
 * Encendida: categorías y platos viven en la sucursal catálogo; cada sucursal ajusta precio y "agotado"
 * en product_branch_overrides. Estaciones e insumos siguen siendo de cada local y se enlazan por nombre. */
import { and, eq, inArray } from "drizzle-orm";
import { branches, ingredients, organizations, productBranchOverrides, stations, type Executor } from "@fro/db";
import { AppError } from "./errors";
import type { TenantContext } from "./tenant";

export type MenuSource = { shared: boolean; branchId: string; isCatalog: boolean; catalogName: string | null };

const cache = new WeakMap<TenantContext, Promise<MenuSource>>();

export function menuSource(ctx: TenantContext): Promise<MenuSource> {
  let p = cache.get(ctx);
  if (!p) {
    p = (async () => {
      const [o] = await ctx.db.select({ shared: organizations.sharedMenu, catalog: organizations.catalogBranchId })
        .from(organizations).where(eq(organizations.id, ctx.organizationId));
      if (!o?.shared || !o.catalog) return { shared: false, branchId: ctx.branchId, isCatalog: true, catalogName: null };
      const [b] = await ctx.db.select({ name: branches.name }).from(branches)
        .where(and(eq(branches.id, o.catalog), eq(branches.organizationId, ctx.organizationId)));
      if (!b) return { shared: false, branchId: ctx.branchId, isCatalog: true, catalogName: null };
      return { shared: true, branchId: o.catalog, isCatalog: o.catalog === ctx.branchId, catalogName: b.name };
    })();
    cache.set(ctx, p);
  }
  return p;
}

/** Filtro para tablas de la carta (menu_categories, products). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export async function inMenu(ctx: TenantContext, t: any) {
  const s = await menuSource(ctx);
  return and(eq(t.organizationId, ctx.organizationId), eq(t.branchId, s.branchId))!;
}

/** Con carta compartida, la estructura de la carta solo se edita en la sucursal catálogo. */
export async function assertMenuEditable(ctx: TenantContext) {
  const s = await menuSource(ctx);
  if (s.shared && !s.isCatalog)
    throw new AppError("CONFLICT", `La carta es compartida: créala o edítala en la sucursal ${s.catalogName}. Aquí solo ajustas precio y agotados.`);
}

export type Override = { price: number | null; isAvailable: boolean };

export async function overridesFor(ctx: TenantContext, productIds: string[]): Promise<Map<string, Override>> {
  const s = await menuSource(ctx);
  if (!s.shared || !productIds.length) return new Map();
  const rows = await ctx.db.select().from(productBranchOverrides)
    .where(and(eq(productBranchOverrides.branchId, ctx.branchId), eq(productBranchOverrides.organizationId, ctx.organizationId), inArray(productBranchOverrides.productId, productIds)));
  return new Map(rows.map((r) => [r.productId, { price: r.price, isAvailable: r.isAvailable }]));
}

/** Precio y disponibilidad efectivos de un plato en la sucursal actual. */
export function effective<P extends { id: string; price: number; isAvailable: boolean }>(p: P, ov: Map<string, Override>) {
  const o = ov.get(p.id);
  return { ...p, basePrice: p.price, price: o?.price ?? p.price, isAvailable: p.isAvailable && (o?.isAvailable ?? true), branchPrice: o?.price ?? null };
}

/** Estación de esta sucursal equivalente (mismo nombre) a la estación del catálogo. */
export async function localStationMap(tx: Executor, ctx: TenantContext, catalogStationIds: string[]) {
  const s = await menuSource(ctx);
  const ids = [...new Set(catalogStationIds.filter(Boolean))];
  const map = new Map<string, string | null>(ids.map((i) => [i, i]));
  if (!s.shared || s.isCatalog || !ids.length) return map;
  const src = await tx.select({ id: stations.id, name: stations.name }).from(stations).where(inArray(stations.id, ids));
  const local = await tx.select({ id: stations.id, name: stations.name }).from(stations)
    .where(and(eq(stations.organizationId, ctx.organizationId), eq(stations.branchId, ctx.branchId)));
  for (const st of src) map.set(st.id, local.find((l) => l.name.trim().toLowerCase() === st.name.trim().toLowerCase())?.id ?? null);
  return map;
}

/** Insumo de esta sucursal equivalente (mismo nombre) al insumo usado en la receta del catálogo. */
export async function localIngredientMap(tx: Executor, ctx: TenantContext, ingredientIds: string[]) {
  const map = new Map<string, string>(ingredientIds.map((i) => [i, i]));
  if (!ingredientIds.length) return map;
  const src = await tx.select({ id: ingredients.id, name: ingredients.name, branchId: ingredients.branchId }).from(ingredients).where(inArray(ingredients.id, ingredientIds));
  const foreign = src.filter((i) => i.branchId !== ctx.branchId);
  if (!foreign.length) return map;
  const local = await tx.select({ id: ingredients.id, name: ingredients.name }).from(ingredients)
    .where(and(eq(ingredients.organizationId, ctx.organizationId), eq(ingredients.branchId, ctx.branchId)));
  for (const f of foreign) {
    const l = local.find((x) => x.name.trim().toLowerCase() === f.name.trim().toLowerCase());
    if (l) map.set(f.id, l.id); else map.delete(f.id);
  }
  return map;
}
