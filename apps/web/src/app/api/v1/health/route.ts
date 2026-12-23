import { NO_STORE } from "@/server/router";
/* Salud del servicio: confirma que la app responde y qué base usa.
 * En producción debe decir db=postgres; con pglite el worker (GHL/WhatsApp) no puede correr.
 * commit/builtAt/startedAt dicen qué compilación corre y desde cuándo. */
import { sql } from "drizzle-orm";
import { db } from "@/server/db";
import { releaseNames, watchState } from "@/server/release-watch";

export const dynamic = "force-dynamic";

export async function GET() {
  try {
    const d = await db();
    await d.execute(sql`select 1`);
    return Response.json({
      ok: true, db: process.env.DATABASE_URL ? "postgres" : "pglite", encryption: !!process.env.ENCRYPTION_KEY,
      // Para saber si el servidor corre la última versión: si el commit no cambia después de un despliegue, el proceso viejo sigue vivo.
      commit: process.env.APP_COMMIT ?? null, builtAt: process.env.APP_BUILT_AT ?? null,
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      // En SiteGround: carpeta desde la que corre y la que marca .nodeapp/latest. Si difieren, el proceso viejo sigue vivo.
      ...releaseNames(),
      // Vigilante: si corre, cuándo revisó, qué versión nueva vio y si encontró su compilación
      watch: watchState(),
    }, { headers: NO_STORE });
  } catch {
    return Response.json({ ok: false }, { status: 503, headers: NO_STORE });
  }
}
