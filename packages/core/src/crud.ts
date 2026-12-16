/* eslint-disable @typescript-eslint/no-explicit-any */
import { and, asc, eq } from "drizzle-orm";
import type { PgTable } from "drizzle-orm/pg-core";
import type { z } from "zod";
import type { ModuleKey } from "@fro/db";
import { AppError, notFound } from "./errors";
import { audit } from "./events";
import { guard, type Permission } from "./permissions";
import { parse } from "./schemas";
import { scope, type TenantContext } from "./tenant";

/** Verifica que los ids referenciados pertenezcan al mismo tenant (y sucursal si la tabla la tiene). */
export async function assertRefs(ctx: TenantContext, refs: Record<string, PgTable>, data: Record<string, unknown>) {
  for (const [key, table] of Object.entries(refs)) {
    const value = data[key];
    if (value == null) continue;
    const t = table as any;
    const cond = [eq(t.id, value), eq(t.organizationId, ctx.organizationId)];
    if (t.branchId) cond.push(eq(t.branchId, ctx.branchId));
    const [row] = await ctx.db.select({ id: t.id }).from(t).where(and(...cond)).limit(1);
    if (!row) throw new AppError("VALIDATION_ERROR", `Referencia inválida: ${key}`);
  }
}

export function scopedCrud<S extends z.ZodType>(cfg: {
  table: PgTable;
  entity: string;
  schema: S;
  module: ModuleKey | null;
  read: Permission;
  write: Permission;
  refs?: Record<string, PgTable>;
  orderBy?: string;
}) {
  const t = cfg.table as any;
  const where = (ctx: TenantContext, id?: string) => {
    const c = [eq(t.organizationId, ctx.organizationId), eq(t.branchId, ctx.branchId)];
    if (id) c.push(eq(t.id, id));
    return and(...c);
  };
  return {
    async list(ctx: TenantContext) {
      guard(ctx, cfg.module, cfg.read);
      return ctx.db.select().from(t).where(where(ctx)).orderBy(asc(t[cfg.orderBy ?? "id"]));
    },
    async get(ctx: TenantContext, id: string) {
      guard(ctx, cfg.module, cfg.read);
      const rows = (await ctx.db.select().from(t).where(where(ctx, id))) as any[];
      const row = rows[0];
      if (!row) throw notFound(cfg.entity);
      return row;
    },
    async create(ctx: TenantContext, input: unknown) {
      guard(ctx, cfg.module, cfg.write);
      const data = parse(cfg.schema, input) as Record<string, unknown>;
      await assertRefs(ctx, cfg.refs ?? {}, data);
      return ctx.db.transaction(async (tx) => {
        const row = ((await tx.insert(t).values({ ...data, ...scope(ctx) }).returning()) as any[])[0];
        await audit(tx, ctx, "create", cfg.entity, (row as any).id);
        return row;
      });
    },
    async update(ctx: TenantContext, id: string, input: unknown) {
      guard(ctx, cfg.module, cfg.write);
      const data = parse((cfg.schema as any).partial ? (cfg.schema as any).partial() : cfg.schema, input) as Record<string, unknown>;
      await assertRefs(ctx, cfg.refs ?? {}, data);
      return ctx.db.transaction(async (tx) => {
        const row = ((await tx.update(t).set(data).where(where(ctx, id)).returning()) as any[])[0];
        if (!row) throw notFound(cfg.entity);
        await audit(tx, ctx, "update", cfg.entity, id, data);
        return row;
      });
    },
    async remove(ctx: TenantContext, id: string) {
      guard(ctx, cfg.module, cfg.write);
      return ctx.db.transaction(async (tx) => {
        const rows = (await tx.delete(t).where(where(ctx, id)).returning({ id: t.id })) as any[];
        if (!rows.length) throw notFound(cfg.entity);
        await audit(tx, ctx, "delete", cfg.entity, id);
        return { id };
      });
    },
  };
}
