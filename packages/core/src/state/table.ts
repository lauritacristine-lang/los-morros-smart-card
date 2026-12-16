import type { OrderStatus, TableStatus } from "@fro/db";

/** Estado de la mesa derivado del pedido abierto más avanzado */
export function tableStatusFor(openOrders: { status: OrderStatus; payStatus: string }[], billRequested: boolean): TableStatus {
  if (!openOrders.length) return billRequested ? "bill_requested" : "occupied";
  if (openOrders.some((o) => o.payStatus === "claimed")) return "awaiting_payment";
  if (billRequested) return "bill_requested";
  if (openOrders.some((o) => o.status === "ready")) return "food_ready";
  if (openOrders.some((o) => o.status === "new" || o.status === "in_kitchen")) return "ordered";
  return "occupied";
}
