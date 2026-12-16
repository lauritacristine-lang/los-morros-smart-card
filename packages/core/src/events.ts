import { auditLogs, notifications, outboxEvents, type Executor } from "@fro/db";
import type { TenantContext } from "./tenant";

export async function emit(tx: Executor, ctx: TenantContext, type: string, payload: Record<string, unknown>) {
  await tx.insert(outboxEvents).values({ organizationId: ctx.organizationId, branchId: ctx.branchId, type, payload });
}

export async function audit(tx: Executor, ctx: TenantContext, action: string, entity: string, entityId?: string, data?: unknown) {
  await tx.insert(auditLogs).values({
    organizationId: ctx.organizationId, branchId: ctx.branchId, userId: ctx.userId, action, entity, entityId, data: data ?? null,
  });
}

export async function notify(tx: Executor, ctx: TenantContext, kind: string, title: string, href?: string) {
  await tx.insert(notifications).values({ organizationId: ctx.organizationId, branchId: ctx.branchId, kind, title, href });
}
