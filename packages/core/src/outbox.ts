/* Procesador de la cola de eventos (outbox): manda contactos a GHL y mensajes de WhatsApp con reintentos
 * (backoff exponencial, máx. 5 intentos). Lo usan el worker aparte (apps/worker) y la app web (instrumentation),
 * así SiteGround no necesita un segundo proyecto. FOR UPDATE SKIP LOCKED evita procesar dos veces un evento. */
import { eq, sql } from "drizzle-orm";
import { customers, loyaltyAccounts, orders, organizations, outboxEvents, type DB } from "@fro/db";
import { ghlUpsertContact, sendWhatsAppText } from "@fro/integrations";
import * as integrationsSvc from "./modules/integrations";

const MAX = 5;

export function createOutboxRunner(db: DB) {
  type Ev = typeof outboxEvents.$inferSelect;

  // Credenciales de cada restaurante (cacheadas 60 s para no descifrar en cada evento)
  const credCache = new Map<string, { at: number; v: unknown }>();
  async function creds<P extends "ghl" | "whatsapp">(organizationId: string, provider: P) {
    const k = `${organizationId}:${provider}`, hit = credCache.get(k);
    if (hit && Date.now() - hit.at < 60_000) return hit.v as Awaited<ReturnType<typeof integrationsSvc.loadCreds<P>>>;
    const v = await integrationsSvc.loadCreds(db, organizationId, provider);
    credCache.set(k, { at: Date.now(), v });
    return v;
  }

  async function handle(ev: Ev) {
    const p = ev.payload as Record<string, unknown>;
    const org = ev.organizationId;
    switch (ev.type) {
      case "order.created": {
        const [o] = await db.select().from(orders).where(eq(orders.id, String(p.orderId)));
        // Domicilios con teléfono: sincroniza el contacto en GHL (si está configurado; si no, sandbox)
        if (o?.customerPhone && (o.channel === "delivery" || o.channel === "takeaway"))
          await ghlUpsertContact(await creds(org, "ghl"), { name: o.customerName, phone: o.customerPhone, tags: ["restaurant-os", o.channel] });
        return;
      }
      case "order.status_changed": {
        if (p.to !== "on_the_way") return;
        const [o] = await db.select().from(orders).where(eq(orders.id, String(p.orderId)));
        if (o?.customerPhone) await sendWhatsAppText(await creds(org, "whatsapp"), o.customerPhone, `Tu pedido #${o.number} va en camino 🛵`);
        return;
      }
      case "loyalty.joined": {
        const [c] = await db.select().from(customers).where(eq(customers.id, String(p.customerId)));
        if (!c) return;
        const r = await ghlUpsertContact(await creds(org, "ghl"), { name: c.name, phone: c.phone, email: c.email, tags: ["smart-card", ...(c.marketingOptIn ? ["acepta-marketing"] : [])] });
        if (r.contactId) await db.update(customers).set({ ghlContactId: r.contactId }).where(eq(customers.id, c.id));
        return;
      }
      case "loyalty.card_requested": {
        // Reenvía el enlace de la tarjeta al celular registrado (nunca se muestra en pantalla)
        const [row] = await db.select({ c: customers, a: loyaltyAccounts, o: organizations }).from(customers)
          .innerJoin(loyaltyAccounts, eq(loyaltyAccounts.customerId, customers.id))
          .innerJoin(organizations, eq(organizations.id, customers.organizationId))
          .where(eq(customers.id, String(p.customerId)));
        if (row) await sendWhatsAppText(await creds(org, "whatsapp"), row.c.phone, `Tu tarjeta de ${row.o.name}: ${process.env.APP_URL ?? process.env.SITE_URL ?? "http://localhost:3000"}/card/${row.a.cardToken}`);
        return;
      }
      default:
        return; // Eventos sin manejador se marcan como procesados
    }
  }

  /** Toma un lote con FOR UPDATE SKIP LOCKED: dos workers nunca procesan el mismo evento. */
  async function claim(): Promise<Ev[]> {
    // Eventos que quedaron "processing" por un worker caído vuelven a la cola tras 5 minutos
    await db.execute(sql`update outbox_events set status = 'pending' where status = 'processing' and available_at < now() - interval '5 minutes'`);
    const res = await db.execute(sql`
      update outbox_events set status = 'processing', available_at = now()
      where id in (
        select id from outbox_events where status = 'pending' and available_at <= now()
        order by created_at limit 25 for update skip locked
      ) returning id`);
    const ids = ((res as unknown as { rows?: { id: string }[] }).rows ?? (res as unknown as { id: string }[])).map((r) => r.id);
    if (!ids.length) return [];
    return db.select().from(outboxEvents).where(sql`${outboxEvents.id} in ${ids}`);
  }

  async function tick() {
    const batch = await claim();
    for (const ev of batch) {
      try {
        await handle(ev);
        await db.update(outboxEvents).set({ status: "done", processedAt: new Date() }).where(eq(outboxEvents.id, ev.id));
      } catch (e) {
        const attempts = ev.attempts + 1;
        await db.update(outboxEvents).set({
          attempts, lastError: e instanceof Error ? e.message.slice(0, 500) : "error",
          status: attempts >= MAX ? "failed" : "pending",
          availableAt: new Date(Date.now() + 2 ** attempts * 10_000),
        }).where(eq(outboxEvents.id, ev.id));
      }
    }
    return batch.length;
  }

  let running = false;
  /** Arranca el ciclo; devuelve una función para detenerlo. */
  function start(log: (m: string) => void = console.log) {
    if (running) return () => {};
    running = true;
    log("[outbox] procesando eventos…");
    (async () => {
      while (running) {
        let n = 0;
        try { n = await tick(); } catch (e) { log(`[outbox] error: ${e instanceof Error ? e.message : e}`); }
        await new Promise((r) => setTimeout(r, n ? 200 : 3000));
      }
    })();
    return () => { running = false; };
  }

  return { tick, handle, start };
}
