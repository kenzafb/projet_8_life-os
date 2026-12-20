import fs from "node:fs";
import path from "node:path";
import Database from "better-sqlite3";
import { drizzle, type BetterSQLite3Database } from "drizzle-orm/better-sqlite3";
import * as schema from "./schema";

export type AppDatabase = BetterSQLite3Database<typeof schema> & { $client: Database.Database };

export const DATABASE_PATH = path.resolve(
  // Chemin choisi à l'exécution : inutile que Turbopack trace tout le projet.
  /*turbopackIgnore: true*/ process.env.DATABASE_URL ?? "./data/lifeos.db",
);

/** Ouvre une connexion SQLite configurée (WAL + clés étrangères actives). */
export function createDatabase(filePath: string = DATABASE_PATH): AppDatabase {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  const sqlite = new Database(filePath);
  sqlite.pragma("journal_mode = WAL");
  sqlite.pragma("foreign_keys = ON");
  return drizzle(sqlite, { schema });
}
