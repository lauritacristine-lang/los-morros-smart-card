import { PGlite } from "@electric-sql/pglite";
import { drizzle as drizzlePglite, type PgliteDatabase } from "drizzle-orm/pglite";
import { drizzle as drizzlePg } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import path from "node:path";
import fs from "node:fs";
import * as schema from "./schema";

export type DB = PgliteDatabase<typeof schema>;
export type Tx = Parameters<Parameters<DB["transaction"]>[0]>[0];
export type Executor = DB | Tx;

/** Conexión según entorno: DATABASE_URL → PostgreSQL; vacío → PGlite en disco (.data/pglite). */
export function createDb(opts: { url?: string; dataDir?: string; memory?: boolean } = {}): DB {
  const url = opts.url ?? process.env.DATABASE_URL;
  if (url) return drizzlePg(postgres(url, { max: 10 }), { schema, casing: "snake_case" }) as unknown as DB;
  if (opts.memory) return drizzlePglite(new PGlite(), { schema, casing: "snake_case" });
  const dir = opts.dataDir ?? process.env.PGLITE_DIR ?? findDataDir();
  fs.mkdirSync(dir, { recursive: true });
  return drizzlePglite(new PGlite(dir), { schema, casing: "snake_case" });
}

/** Raíz del monorepo (donde está CLAUDE.md), para compartir datos entre web, worker y scripts */
export function repoRoot() {
  let dir = process.cwd();
  for (let i = 0; i < 6; i++) {
    if (fs.existsSync(path.join(dir, "CLAUDE.md"))) return dir;
    dir = path.dirname(dir);
  }
  return process.cwd();
}
// DATA_DIR lo define SiteGround (carpeta persistente del proyecto)
const findDataDir = () => (process.env.DATA_DIR ? path.join(process.env.DATA_DIR, "pglite") : path.join(repoRoot(), ".data", "pglite"));

const g = globalThis as unknown as { __froDb?: DB };
export function getDb(): DB {
  g.__froDb ??= createDb();
  return g.__froDb;
}
