/**
 * Conventions de dates et de fuseaux horaires de LifeOS.
 *
 * - Dates "calendaires" (`tasks.due_date`, `sleep_logs.date`, `daily_blocks.date`) :
 *   chaînes `YYYY-MM-DD`, sans fuseau. Elles désignent un jour du calendrier de
 *   l'utilisateur, dans le fuseau APP_TIMEZONE.
 * - Heures "murales" (`bedtime`, `wake_time`, `start_time`, `end_time`) : chaînes
 *   `HH:MM` (24 h), heure locale dans APP_TIMEZONE.
 * - Instants (`tasks.created_at`, `assignments.deadline`) : ISO 8601 en UTC
 *   (`2026-12-20T22:59:00.000Z`). L'API accepte n'importe quel décalage explicite
 *   (`+01:00`, `Z`) et normalise en UTC avant d'écrire en base.
 */

export const APP_TIMEZONE = process.env.APP_TIMEZONE ?? "Europe/Paris";

export const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
export const TIME_REGEX = /^([01]\d|2[0-3]):[0-5]\d$/;

/** Convertit `HH:MM` en minutes depuis minuit. */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** Convertit des minutes depuis minuit en `HH:MM`. */
export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

/**
 * Durée de sommeil en minutes entre un coucher et un réveil `HH:MM`.
 * Si le réveil est "avant" le coucher, on considère qu'on a passé minuit.
 * Les changements d'heure (DST) ne sont volontairement pas pris en compte :
 * on mesure l'écart d'heures murales.
 */
export function sleepDurationMinutes(bedtime: string, wakeTime: string): number {
  const diff = timeToMinutes(wakeTime) - timeToMinutes(bedtime);
  return diff > 0 ? diff : diff + 1440;
}

/** Date du jour (`YYYY-MM-DD`) dans le fuseau donné. */
export function todayInTimeZone(timeZone: string = APP_TIMEZONE, now: Date = new Date()): string {
  // en-CA formate nativement en YYYY-MM-DD.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Ajoute `days` jours à une date calendaire `YYYY-MM-DD` (arithmétique UTC, sans effet DST). */
export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * Convertit une date + heure murale dans un fuseau donné en instant ISO UTC.
 * Ex. ("2026-12-20", "23:59", "Europe/Paris") -> "2026-12-20T22:59:00.000Z".
 */
export function zonedToUtcIso(date: string, time: string, timeZone: string = APP_TIMEZONE): string {
  const [y, mo, d] = date.split("-").map(Number);
  const [h, mi] = time.split(":").map(Number);
  const asUtc = Date.UTC(y, mo - 1, d, h, mi);
  // Décalage du fuseau à cet instant (deux passes pour gérer les bords de DST).
  let guess = asUtc - timeZoneOffsetMs(new Date(asUtc), timeZone);
  guess = asUtc - timeZoneOffsetMs(new Date(guess), timeZone);
  return new Date(guess).toISOString();
}

function timeZoneOffsetMs(instant: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) =>
    Number(parts.find((p) => p.type === type)?.value);
  const wallAsUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"));
  return wallAsUtc - Math.floor(instant.getTime() / 1000) * 1000;
}

/** Vrai si `timeZone` est un identifiant IANA reconnu par le moteur JS (ex. `Europe/Paris`). */
export function isValidTimeZone(timeZone: string): boolean {
  try {
    new Intl.DateTimeFormat("en-US", { timeZone });
    return true;
  } catch {
    return false;
  }
}

/** Date calendaire + heure murale (`YYYY-MM-DD`, `HH:MM`) d'un instant dans le fuseau donné. */
export function utcToZoned(instant: Date, timeZone: string = APP_TIMEZONE): { date: string; time: string } {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).formatToParts(instant);
  const get = (type: Intl.DateTimeFormatPartTypes) => parts.find((p) => p.type === type)?.value ?? "00";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, time: `${get("hour")}:${get("minute")}` };
}
