import { NO_STORE } from "@/server/router";
/* Salud del servicio: confirma que la app responde y qué base usa.
 * En producción debe decir db=postgres; con pglite el worker (GHL/WhatsApp) no puede correr. */
import { sql } from "drizzle-orm";
import { db } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const d = await db();
    await d.execute(sql`select 1`);
    return Response.json({ ok: true, db: process.env.DATABASE_URL ? "postgres" : "pglite", encryption: !!process.env.ENCRYPTION_KEY }, { headers: NO_STORE });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: NO_STORE });
  }
}
