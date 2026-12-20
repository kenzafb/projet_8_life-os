import { z } from "zod";
import { DATE_REGEX, TIME_REGEX } from "@/lib/time";

/** Date calendaire `YYYY-MM-DD` réellement existante (refuse 2026-02-30). */
export const calendarDate = z
  .string()
  .regex(DATE_REGEX, "Format attendu : YYYY-MM-DD")
  .refine((value) => {
    const d = new Date(`${value}T00:00:00Z`);
    return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === value;
  }, "Date inexistante");

/** Heure murale `HH:MM` (24 h). */
export const wallTime = z.string().regex(TIME_REGEX, "Format attendu : HH:MM (00:00–23:59)");

/** Instant ISO 8601 avec fuseau explicite (`Z` ou `±HH:MM`), normalisé en UTC. */
export const utcInstant = z.iso
  .datetime({ offset: true, message: "Date-heure ISO 8601 avec fuseau attendue (ex. 2026-12-20T23:59:00+01:00)" })
  .transform((value) => new Date(value).toISOString());

export const nonEmptyText = (max: number) => z.string().trim().min(1, "Champ requis").max(max);

/** Texte facultatif : `null` ou chaîne ; une chaîne vide est stockée comme `null`. */
export const nullableText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((value) => (value === "" ? null : value))
    .nullable();

/** Identifiant de ressource issu de l'URL. */
export const idParam = z.coerce.number().int().positive();
