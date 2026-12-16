import type { ModuleKey, Role } from "@fro/db";
import { AppError } from "./errors";
import type { TenantContext } from "./tenant";

export const PERMISSIONS = [
  "dashboard:read", "orders:read", "orders:create", "orders:transition", "orders:cancel",
  "kitchen:read", "floor:read", "floor:update", "cash:read", "cash:operate", "payments:record",
  "tables:manage", "menu:read", "menu:manage", "reservations:manage", "inventory:manage",
  "shifts:read", "shifts:manage", "trivia:manage", "settings:read", "settings:manage", "team:manage", "modules:manage", "branches:manage",
] as const;
export type Permission = (typeof PERMISSIONS)[number];

const ALL = new Set<Permission>(PERMISSIONS);
const MATRIX: Record<Role, Set<Permission>> = {
  owner: ALL,
  admin: new Set(PERMISSIONS.filter((p) => !["modules:manage", "team:manage", "branches:manage"].includes(p))),
  waiter: new Set<Permission>([
    "orders:read", "orders:create", "orders:transition", "kitchen:read", "floor:read", "floor:update",
    "payments:record", "cash:read", "menu:read", "reservations:manage", "shifts:read", "settings:read",
  ]),
  kitchen: new Set<Permission>(["orders:read", "orders:transition", "kitchen:read", "menu:read", "shifts:read", "settings:read"]),
};

export const can = (ctx: Pick<TenantContext, "role">, p: Permission) => MATRIX[ctx.role]?.has(p) ?? false;

export function assertCan(ctx: TenantContext, p: Permission) {
  if (!can(ctx, p)) throw new AppError("FORBIDDEN", "No tienes permiso para esta acción");
}

export function requireModule(ctx: Pick<TenantContext, "modules">, m: ModuleKey) {
  if (!ctx.modules.includes(m)) throw new AppError("MODULE_DISABLED", `El módulo ${m} no está activo`);
}

/** Atajo: módulo activo + permiso */
export function guard(ctx: TenantContext, m: ModuleKey | null, p: Permission) {
  if (m) requireModule(ctx, m);
  assertCan(ctx, p);
}
