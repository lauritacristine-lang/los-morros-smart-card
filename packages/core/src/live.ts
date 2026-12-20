/* Avisos en tiempo real por sucursal (Server-Sent Events).
 * Bus en memoria del proceso: basta para un servidor Node (SiteGround corre uno). Con varias instancias
 * se cambia este archivo por LISTEN/NOTIFY de Postgres sin tocar a quien publica ni a quien escucha. */
import { EventEmitter } from "node:events";

type Bus = EventEmitter & { __live?: true };
const g = globalThis as unknown as { __fro_live?: Bus };
const bus: Bus = g.__fro_live ?? (g.__fro_live = Object.assign(new EventEmitter(), { __live: true as const }));
bus.setMaxListeners(0);

export type LiveEvent = { kind: string; at: number };

/** Publica un cambio de la sucursal. Se difiere un instante para que la transacción que lo originó ya esté confirmada. */
export function publishLive(branchId: string | null | undefined, kind: string) {
  if (!branchId) return;
  setTimeout(() => bus.emit(`b:${branchId}`, { kind, at: Date.now() } satisfies LiveEvent), 150);
}

export function subscribeLive(branchId: string, fn: (e: LiveEvent) => void) {
  const key = `b:${branchId}`;
  bus.on(key, fn);
  return () => bus.off(key, fn);
}
