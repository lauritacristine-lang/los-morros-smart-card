import "server-only";
import { getDb, migrate, type DB } from "@fro/db";

const g = globalThis as unknown as { __froReady?: Promise<DB> };

/** Base de datos lista (migraciones aplicadas una vez por proceso). */
export function db(): Promise<DB> {
  g.__froReady ??= (async () => {
    const d = getDb();
    if (process.env.AUTO_MIGRATE !== "false") await migrate(d);
    return d;
  })();
  return g.__froReady;
}
