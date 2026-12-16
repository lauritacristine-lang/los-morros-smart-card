import type { OrderChannel, OrderStatus } from "@fro/db";

const DINE_IN: Record<OrderStatus, OrderStatus[]> = {
  new: ["in_kitchen", "cancelled"],
  in_kitchen: ["ready", "cancelled"],
  ready: ["served", "cancelled"],
  served: [],
  on_the_way: [],
  delivered: [],
  cancelled: [],
};
const DELIVERY: Record<OrderStatus, OrderStatus[]> = {
  new: ["in_kitchen", "cancelled"],
  in_kitchen: ["ready", "cancelled"],
  ready: ["on_the_way", "delivered", "cancelled"],
  on_the_way: ["delivered", "cancelled"],
  served: [],
  delivered: [],
  cancelled: [],
};

export const isDelivery = (c: OrderChannel) => c === "delivery" || c === "takeaway";
export const nextStatuses = (channel: OrderChannel, from: OrderStatus) => (isDelivery(channel) ? DELIVERY : DINE_IN)[from] ?? [];
export const canTransition = (channel: OrderChannel, from: OrderStatus, to: OrderStatus) => nextStatuses(channel, from).includes(to);
export const isOpenOrder = (s: OrderStatus) => !["served", "delivered", "cancelled"].includes(s);
/** Cancelar algo que la cocina ya aceptó exige PIN */
export const cancelNeedsPin = (from: OrderStatus) => from !== "new";
