import { Database } from "bun:sqlite";
import { drizzle } from "drizzle-orm/bun-sqlite";
import { migrate } from "drizzle-orm/bun-sqlite/migrator";
import { resolve } from "node:path";
import * as schema from "./schema.ts";

export type Db = ReturnType<typeof openDb>;

export function openDb(path: string) {
  const sqlite = new Database(path, { create: true });
  sqlite.exec("PRAGMA journal_mode = WAL;");
  sqlite.exec("PRAGMA synchronous = NORMAL;");
  sqlite.exec("PRAGMA foreign_keys = ON;");
  const db = drizzle({ client: sqlite, schema });
  migrate(db, { migrationsFolder: resolve(import.meta.dir, "../../drizzle") });
  return db;
}
