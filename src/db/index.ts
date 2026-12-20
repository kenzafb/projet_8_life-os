import { createDatabase, type AppDatabase } from "./client";

// Une seule connexion par processus, conservée entre les rechargements à chaud en dev.
const globalForDb = globalThis as typeof globalThis & { __lifeosDb?: AppDatabase };

export const db: AppDatabase = globalForDb.__lifeosDb ?? createDatabase();

if (process.env.NODE_ENV !== "production") {
  globalForDb.__lifeosDb = db;
}

export * from "./schema";
