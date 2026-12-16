import { migrate as migrateDrizzle } from "drizzle-orm/pglite/migrator";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createDb, repoRoot, type DB } from "./client";

export const migrationsFolder = () => path.join(repoRoot(), "packages", "db", "migrations");

export async function migrate(db: DB) {
  // El migrador de pglite y el de postgres-js comparten la misma API
  await migrateDrizzle(db, { migrationsFolder: migrationsFolder() });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  await migrate(createDb());
  console.log("Migraciones aplicadas.");
  process.exit(0);
}
