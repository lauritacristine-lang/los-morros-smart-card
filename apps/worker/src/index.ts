// Worker: procesa outbox_events con reintentos (backoff exponencial, máx. 5 intentos).
import { and, asc, eq, lte } from "drizzle-orm";
import { createDb, customers, loyaltyAccounts, migrate, orders, organizations, outboxEvents } from "@fro/db";
import { ghlUpsertContact, sendWhatsAppText } from "@fro/integrations";

if (!process.env.DATABASE_URL) {
  console.error("[worker] Necesita DATABASE_URL (PostgreSQL). PGlite no admite dos procesos sobre la misma base.");
  process.exit(1);
}
const db = createDb();
await migrate(db);
const MAX = 5;

type Ev = typeof outboxEvents.$inferSelect;

async function handle(ev: Ev) {
  const p = ev.payload as Record<string, unknown>;
  switch (ev.type) {
    case "order.created": {
      const [o] = await db.select().from(orders).where(eq(orders.id, String(p.orderId)));
      // Domicilios con teléfono: sincroniza el contacto en GHL (si está configurado; si no, sandbox)
      if (o?.customerPhone && (o.channel === "delivery" || o.channel === "takeaway"))
        await ghlUpsertContact({ name: o.customerName, phone: o.customerPhone, tags: ["restaurant-os", o.channel] });
      return;
    }
    case "order.status_changed": {
      if (p.to !== "on_the_way") return;
      const [o] = await db.select().from(orders).where(eq(orders.id, String(p.orderId)));
      if (o?.customerPhone) await sendWhatsAppText(o.customerPhone, `Tu pedido #${o.number} va en camino 🛵`);
      return;
    }
    case "loyalty.joined": {
      const [c] = await db.select().from(customers).where(eq(customers.id, String(p.customerId)));
      if (!c) return;
      const r = await ghlUpsertContact({ name: c.name, phone: c.phone, email: c.email, tags: ["smart-card", ...(c.marketingOptIn ? ["acepta-marketing"] : [])] });
      if (r.contactId) await db.update(customers).set({ ghlContactId: r.contactId }).where(eq(customers.id, c.id));
      return;
    }
    case "loyalty.card_requested": {
      // Reenvía el enlace de la tarjeta al celular registrado (nunca se muestra en pantalla)
      const [row] = await db.select({ c: customers, a: loyaltyAccounts, o: organizations }).from(customers)
        .innerJoin(loyaltyAccounts, eq(loyaltyAccounts.customerId, customers.id))
        .innerJoin(organizations, eq(organizations.id, customers.organizationId))
        .where(eq(customers.id, String(p.customerId)));
      if (row) await sendWhatsAppText(row.c.phone, `Tu tarjeta de ${row.o.name}: ${process.env.APP_URL ?? process.env.SITE_URL ?? "http://localhost:3000"}/card/${row.a.cardToken}`);
      return;
    }
    default:
      return; // Eventos sin manejador se marcan como procesados
  }
}

async function tick() {
  const batch = await db.select().from(outboxEvents)
    .where(and(eq(outboxEvents.status, "pending"), lte(outboxEvents.availableAt, new Date())))
    .orderBy(asc(outboxEvents.createdAt)).limit(25);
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

console.log("[worker] escuchando eventos…");
for (;;) {
  const n = await tick();
  await new Promise((r) => setTimeout(r, n ? 200 : 3000));
}
