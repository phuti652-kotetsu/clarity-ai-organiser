import "server-only";
import Database from "better-sqlite3";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type DatabaseInstance = BetterSQLite3Database<typeof schema> & {
  $client: Database.Database;
};

export function createDatabase(databasePath: string = process.env.DATABASE_PATH ?? "./.data/context.sqlite") {
  if (databasePath !== ":memory:") {
    const absolutePath = resolve(/* turbopackIgnore: true */ databasePath);
    mkdirSync(dirname(absolutePath), { recursive: true });
  }

  const sqlite = new Database(databasePath);
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema }) as DatabaseInstance;
}

let defaultDatabase: DatabaseInstance | undefined;

export function getDatabase() {
  if (!defaultDatabase) {
    defaultDatabase = createDatabase();
  }
  return defaultDatabase;
}
