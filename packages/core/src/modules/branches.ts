import { and, asc, eq, inArray, ne } from "drizzle-orm";
import {
  branches, branchSettings, menuCategories, organizations, paymentMethods, productModifiers, products, productVariants, stations, type Executor,
} from "@fro/db";
import { z } from "zod";
import { AppError, notFound } from "../errors";
import { audit } from "../events";
import { assertCan } from "../permissions";
import { parse } from "../schemas";
import type { TenantContext } from "../tenant";

const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((v) => (v ? v : null));
export const branchIn = z.object({
  name: z.string().trim().min(2, "Escribe el nombre de la sucursal").max(80),
  address: optText(200),
  phone: optText(30),
  copyFrom: z.uuid().nullable().optional(),
  copyMenu: z.boolean().default(true),
  copyPaymentMethods: z.boolean().default(true),
  copySettings: z.boolean().default(true),
});
export const branchPatchIn = z.object({ name: z.string().trim().min(2).max(80), address: optText(200), phone: optText(30), active: z.boolean() }).partial();

export const slugify = (s: string) =>
  s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 40) || "sucursal";

export async function listBranches(ctx: TenantContext) {
  assertCan(ctx, "settings:read");
  return ctx.db.select().from(branches).where(eq(branches.organizationId, ctx.organizationId)).orderBy(asc(branches.createdAt));
}

/** Copia la carta (estaciones, categorías, platos, tamaños y extras) de una sucursal a otra */
async function copyMenu(tx: Executor, organizationId: string, fromId: string, toId: string) {
  const ids = { organizationId, branchId: toId };
  const st = await tx.select().from(stations).where(eq(stations.branchId, fromId));
  const stMap = new Map<string, string>();
  for (const s of st) stMap.set(s.id, (await tx.insert(stations).values({ ...ids, name: s.name }).returning())[0].id);
  const cats = await tx.select().from(menuCategories).where(eq(menuCategories.branchId, fromId));
  const catMap = new Map<string, string>();
  for (const c of cats) {
    const { id, branchId: _b, ...rest } = c;
    catMap.set(id, (await tx.insert(menuCategories).values({ ...rest, ...ids }).returning())[0].id);
  }
  const prods = await tx.select().from(products).where(eq(products.branchId, fromId));
  if (!prods.length) return 0;
  const vars = await tx.select().from(productVariants).where(inArray(productVariants.productId, prods.map((p) => p.id)));
  const mods = await tx.select().from(productModifiers).where(inArray(productModifiers.productId, prods.map((p) => p.id)));
  for (const p of prods) {
    const { id, branchId: _b, createdAt: _c, ...rest } = p;
    const [np] = await tx.insert(products).values({ ...rest, ...ids, categoryId: p.categoryId ? catMap.get(p.categoryId) ?? null : null, stationId: p.stationId ? stMap.get(p.stationId) ?? null : null }).returning();
    const v = vars.filter((x) => x.productId === id).map(({ id: _i, productId: _p, ...r }) => ({ ...r, productId: np.id }));
    const m = mods.filter((x) => x.productId === id).map(({ id: _i, productId: _p, ...r }) => ({ ...r, productId: np.id }));
    if (v.length) await tx.insert(productVariants).values(v);
    if (m.length) await tx.insert(productModifiers).values(m);
  }
  return prods.length;
}

export async function createBranch(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "branches:manage");
  const data = parse(branchIn, input);
  const fromId = data.copyFrom ?? ctx.branchId;
  const [from] = await ctx.db.select().from(branches).where(and(eq(branches.id, fromId), eq(branches.organizationId, ctx.organizationId)));
  if (!from) throw new AppError("VALIDATION_ERROR", "Sucursal de origen inválida");

  return ctx.db.transaction(async (tx) => {
    const base = slugify(data.name);
    let slug = base;
    for (let i = 2; (await tx.select({ id: branches.id }).from(branches).where(and(eq(branches.organizationId, ctx.organizationId), eq(branches.slug, slug)))).length; i++) slug = `${base}-${i}`;
    const [b] = await tx.insert(branches).values({ organizationId: ctx.organizationId, brandId: from.brandId, name: data.name, slug, address: data.address, phone: data.phone }).returning();
    const ids = { organizationId: ctx.organizationId, branchId: b.id };

    const [srcSettings] = await tx.select().from(branchSettings).where(eq(branchSettings.branchId, from.id));
    if (data.copySettings && srcSettings) {
      const { id: _i, branchId: _b, updatedAt: _u, onboardingDismissed: _o, qrDownloaded: _q, ...rest } = srcSettings;
      await tx.insert(branchSettings).values({ ...rest, ...ids });
    } else {
      await tx.insert(branchSettings).values(ids);
    }
    let copied = 0;
    const [org] = await tx.select({ shared: organizations.sharedMenu }).from(organizations).where(eq(organizations.id, ctx.organizationId));
    if (org?.shared) {
      // Carta compartida: la sucursal nueva ya ve la carta del catálogo; solo copia las estaciones (por nombre)
      const st = await tx.select().from(stations).where(eq(stations.branchId, from.id));
      if (st.length) await tx.insert(stations).values(st.map((s) => ({ ...ids, name: s.name })));
    } else if (data.copyMenu) copied = await copyMenu(tx, ctx.organizationId, from.id, b.id);
    if (data.copyPaymentMethods) {
      const pms = await tx.select().from(paymentMethods).where(eq(paymentMethods.branchId, from.id));
      if (pms.length) await tx.insert(paymentMethods).values(pms.map(({ id: _i, branchId: _b, ...r }) => ({ ...r, ...ids })));
    }
    await audit(tx, ctx, "create", "branch", b.id, { name: b.name, copiedFrom: from.id, products: copied });
    return { ...b, copiedProducts: copied };
  });
}

export async function updateBranch(ctx: TenantContext, id: string, input: unknown) {
  assertCan(ctx, "branches:manage");
  const data = parse(branchPatchIn, input);
  if (data.active === false) {
    if (id === ctx.branchId) throw new AppError("CONFLICT", "No puedes desactivar la sucursal en la que estás. Entra a otra primero.");
    const others = await ctx.db.select({ id: branches.id }).from(branches).where(and(eq(branches.organizationId, ctx.organizationId), eq(branches.active, true), ne(branches.id, id)));
    if (!others.length) throw new AppError("CONFLICT", "Debe quedar al menos una sucursal activa");
  }
  const [b] = await ctx.db.update(branches).set(data).where(and(eq(branches.id, id), eq(branches.organizationId, ctx.organizationId))).returning();
  if (!b) throw notFound("Sucursal");
  await audit(ctx.db, ctx, "update", "branch", id, data);
  return b;
}

/** Valida que las sucursales asignadas a un miembro sean de la organización */
export async function assertOwnBranches(ctx: TenantContext, ids: string[] | null | undefined) {
  if (!ids?.length) return;
  const rows = await ctx.db.select({ id: branches.id }).from(branches).where(and(eq(branches.organizationId, ctx.organizationId), inArray(branches.id, ids)));
  if (rows.length !== new Set(ids).size) throw new AppError("VALIDATION_ERROR", "Sucursal inválida");
}


export const sharedMenuIn = z.object({ enabled: z.boolean(), catalogBranchId: z.uuid().nullable().optional() });

/** Estado de la carta compartida para la pantalla de Sucursales. */
export async function getSharedMenu(ctx: TenantContext) {
  assertCan(ctx, "settings:read");
  const [o] = await ctx.db.select({ enabled: organizations.sharedMenu, catalogBranchId: organizations.catalogBranchId }).from(organizations).where(eq(organizations.id, ctx.organizationId));
  return o ?? { enabled: false, catalogBranchId: null };
}

/** Enciende/apaga la carta compartida. La sucursal catálogo es donde se edita la carta para todas. */
export async function setSharedMenu(ctx: TenantContext, input: unknown) {
  assertCan(ctx, "branches:manage");
  const { enabled, catalogBranchId } = parse(sharedMenuIn, input);
  let catalog: string | null = catalogBranchId ?? null;
  if (enabled) {
    if (!catalog) {
      const [first] = await ctx.db.select({ id: branches.id }).from(branches).where(eq(branches.organizationId, ctx.organizationId)).orderBy(asc(branches.createdAt)).limit(1);
      catalog = first?.id ?? null;
    }
    await assertOwnBranches(ctx, catalog ? [catalog] : []);
    if (!catalog) throw new AppError("VALIDATION_ERROR", "Elige la sucursal catálogo");
  }
  await ctx.db.update(organizations).set({ sharedMenu: enabled, catalogBranchId: enabled ? catalog : null }).where(eq(organizations.id, ctx.organizationId));
  await audit(ctx.db, ctx, enabled ? "enable" : "disable", "shared_menu", undefined, { catalogBranchId: catalog });
  return getSharedMenu(ctx);
}
