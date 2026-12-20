// Worker aparte (opcional): procesa la cola de eventos. La app web ya la procesa sola (ver apps/web/src/instrumentation.ts).
import { createDb, migrate } from "@fro/db";
import { createOutboxRunner } from "@fro/core";

if (!process.env.DATABASE_URL) {
  console.error("[worker] Necesita DATABASE_URL (PostgreSQL). PGlite no admite dos procesos sobre la misma base.");
  process.exit(1);
}
const db = createDb();
await migrate(db);
createOutboxRunner(db).start();
