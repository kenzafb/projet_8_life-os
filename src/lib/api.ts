import Database from "better-sqlite3";
import { DrizzleQueryError } from "drizzle-orm/errors";
import { connection } from "next/server";
import { z } from "zod";
import { idParam } from "@/lib/validation/common";

/** Contexte des routes dynamiques `/api/<ressource>/[id]`. */
export type IdRouteContext = { params: Promise<{ id: string }> };

export class HttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export function errorResponse(status: number, message: string, details?: unknown): Response {
  return Response.json({ error: { message, ...(details === undefined ? {} : { details }) } }, { status });
}

export const notFound = (resource: string) => new HttpError(404, `${resource} introuvable`);

/**
 * better-sqlite3 est synchrone : Next.js ne peut pas détecter l'accès à la base pendant
 * le prérendu. On force donc l'exécution à la requête pour toutes les lectures.
 */
export async function requestTime(): Promise<void> {
  await connection();
}

export async function readJson(request: Request): Promise<unknown> {
  try {
    return await request.json();
  } catch {
    throw new HttpError(400, "Corps JSON invalide");
  }
}

export async function readId(ctx: IdRouteContext): Promise<number> {
  const { id } = await ctx.params;
  const parsed = idParam.safeParse(id);
  if (!parsed.success) throw new HttpError(400, "Identifiant invalide");
  return parsed.data;
}

export function readQuery<T extends z.ZodType>(request: Request, schema: T): z.infer<T> {
  const params = Object.fromEntries(new URL(request.url).searchParams);
  return schema.parse(params);
}

type SqliteError = InstanceType<typeof Database.SqliteError>;

function sqliteErrorOf(error: unknown): SqliteError | null {
  if (error instanceof Database.SqliteError) return error;
  if (error instanceof DrizzleQueryError && error.cause instanceof Database.SqliteError) return error.cause;
  return null;
}

/** Enveloppe un handler et traduit les erreurs connues en réponses HTTP cohérentes. */
export function withErrors<Args extends unknown[]>(
  handler: (...args: Args) => Promise<Response>,
): (...args: Args) => Promise<Response> {
  return async (...args) => {
    try {
      return await handler(...args);
    } catch (error) {
      if (error instanceof HttpError) return errorResponse(error.status, error.message, error.details);
      if (error instanceof z.ZodError) {
        return errorResponse(400, "Données invalides", z.flattenError(error));
      }
      const sqliteError = sqliteErrorOf(error);
      if (sqliteError) {
        switch (sqliteError.code) {
          case "SQLITE_CONSTRAINT_UNIQUE":
            return errorResponse(409, "Une entrée existe déjà pour cette valeur unique");
          case "SQLITE_CONSTRAINT_FOREIGNKEY":
            return errorResponse(400, "Référence vers une ressource inexistante");
          case "SQLITE_CONSTRAINT_CHECK":
          case "SQLITE_CONSTRAINT_NOTNULL":
            return errorResponse(400, "Contrainte de base de données non respectée");
        }
      }
      // Erreurs liées au contrôle de flux de Next.js (prérendu, etc.) : ne pas les avaler.
      if (error instanceof Error && "digest" in error) throw error;
      console.error(error);
      return errorResponse(500, "Erreur interne");
    }
  };
}
