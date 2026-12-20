import type { ModuleKey } from "@fro/db";

/** Definición de la navegación. El servidor filtra por módulo y permiso (ver server/session.ts). */
export const NAV = [
  { key: "inicio", path: "", label: "Inicio", module: "dashboard", perm: "dashboard:read" },
  { key: "pedidos", path: "pedidos", label: "Pedidos", module: "orders", perm: "orders:read" },
  { key: "tomar", path: "tomar", label: "Tomar pedido", module: "waiter_orders", perm: "orders:create" },
  { key: "domicilios", path: "domicilios", label: "Domicilios", module: "delivery", perm: "orders:read" },
  { key: "caja", path: "caja", label: "Caja", module: "cash", perm: "cash:read" },
  { key: "mostrador", path: "mostrador", label: "Mostrador y barra", module: "cash", perm: "payments:record" },
  { key: "salon", path: "salon", label: "Salón en vivo", module: "floor", perm: "floor:read" },
  { key: "cocina", path: "cocina", label: "Cocina (KDS)", module: "kitchen_display", perm: "kitchen:read" },
  { key: "mesas", path: "mesas", label: "Mesas", module: "tables_qr", perm: "tables:manage" },
  { key: "menu", path: "menu", label: "Menú", module: "digital_menu", perm: "menu:manage" },
  { key: "fidelizacion", path: "fidelizacion", label: "Fidelización", module: "loyalty", perm: "payments:record" },
  { key: "trivia", path: "trivia", label: "Trivia", module: "trivia", perm: "trivia:manage" },
  { key: "reservas", path: "reservas", label: "Reservas", module: "reservations", perm: "reservations:manage" },
  { key: "inventario", path: "inventario", label: "Inventario", module: "inventory", perm: "inventory:manage" },
  { key: "reportes", path: "reportes", label: "Reportes", module: "dashboard", perm: "dashboard:read" },
  { key: "turnos", path: "turnos", label: "Turnos", module: "shifts", perm: "shifts:read" },
  { key: "ajustes", path: "ajustes", label: "Ajustes", module: null, perm: "settings:manage" },
  { key: "sucursales", path: "sucursales", label: "Sucursales", module: null, perm: "branches:manage" },
  { key: "modulos", path: "modulos", label: "Módulos", module: null, perm: "modules:manage" },
  { key: "ayuda", path: "ayuda", label: "Ayuda", module: null, perm: null },
] as const satisfies readonly { key: string; path: string; label: string; module: ModuleKey | null; perm: string | null }[];

export type NavKey = (typeof NAV)[number]["key"];
