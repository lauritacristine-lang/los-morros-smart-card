import { migrate as migratePglite } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb, type DB } from "./client";

const here = path.dirname(fileURLToPath(import.meta.url));
export const migrationsFolder = path.join(here, "..", "migrations");

export async function migrate(db: DB) {
  // El migrador de pglite y el de postgres-js comparten la misma API
  await migratePglite(db, { migrationsFolder });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await migrate(createDb());
  console.log("Migraciones aplicadas.");
  process.exit(0);
}
