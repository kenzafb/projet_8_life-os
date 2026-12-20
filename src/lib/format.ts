/**
 * Utilitaires de formatage et métadonnées UI (libellés, couleurs douces, dates FR).
 */
import type { Assignment, DailyBlock, Task } from "@/db/schema";

export const DEFAULT_TIMEZONE = "Europe/Paris";

export const BLOCK_CATEGORY_VALUES = [
  "course",
  "appointment",
  "study",
  "task",
  "rest",
  "routine",
] as const satisfies ReadonlyArray<DailyBlock["category"]>;

export const TASK_PRIORITY_VALUES = [
  "low",
  "medium",
  "high",
] as const satisfies ReadonlyArray<Task["priority"]>;

export const ASSIGNMENT_STATUS_VALUES = [
  "pending",
  "in_progress",
  "submitted",
] as const satisfies ReadonlyArray<Assignment["status"]>;

export const BLOCK_CATEGORY_META: Record<
  DailyBlock["category"],
  {
    label: string;
    shortLabel: string;
    dot: string;
    bg: string;
    text: string;
    border: string;
    bar: string;
  }
> = {
  course: {
    label: "Cours",
    shortLabel: "Cours",
    dot: "bg-sky-600",
    bg: "bg-sky-50/80",
    text: "text-sky-800",
    border: "border-sky-200/80",
    bar: "bg-sky-500",
  },
  appointment: {
    label: "Rendez-vous",
    shortLabel: "RDV",
    dot: "bg-amber-600",
    bg: "bg-amber-50/80",
    text: "text-amber-800",
    border: "border-amber-200/80",
    bar: "bg-amber-500",
  },
  study: {
    label: "Étude",
    shortLabel: "Étude",
    dot: "bg-emerald-600",
    bg: "bg-emerald-50/80",
    text: "text-emerald-800",
    border: "border-emerald-200/80",
    bar: "bg-emerald-500",
  },
  task: {
    label: "Tâche",
    shortLabel: "Tâche",
    dot: "bg-violet-600",
    bg: "bg-violet-50/80",
    text: "text-violet-800",
    border: "border-violet-200/80",
    bar: "bg-violet-500",
  },
  routine: {
    label: "Routine",
    shortLabel: "Routine",
    dot: "bg-stone-500",
    bg: "bg-stone-100/80",
    text: "text-stone-700",
    border: "border-stone-200/80",
    bar: "bg-stone-400",
  },
  rest: {
    label: "Pause",
    shortLabel: "Pause",
    dot: "bg-rose-400",
    bg: "bg-rose-50/70",
    text: "text-rose-700",
    border: "border-rose-200/70",
    bar: "bg-rose-300",
  },
};

export const TASK_PRIORITY_META: Record<
  Task["priority"],
  { label: string; dot: string; badge: string }
> = {
  high: {
    label: "Haute",
    dot: "bg-rose-500",
    badge: "bg-rose-50 text-rose-700 border-rose-200/80",
  },
  medium: {
    label: "Moyenne",
    dot: "bg-amber-400",
    badge: "bg-amber-50 text-amber-800 border-amber-200/80",
  },
  low: {
    label: "Basse",
    dot: "bg-zinc-300",
    badge: "bg-zinc-50 text-zinc-600 border-zinc-200/80",
  },
};

export const ASSIGNMENT_STATUS_META: Record<
  Assignment["status"],
  { label: string; badge: string }
> = {
  pending: {
    label: "À faire",
    badge: "bg-zinc-100 text-zinc-700 border-zinc-200/80",
  },
  in_progress: {
    label: "En cours",
    badge: "bg-sky-50 text-sky-800 border-sky-200/80",
  },
  submitted: {
    label: "Rendu",
    badge: "bg-emerald-50 text-emerald-800 border-emerald-200/80",
  },
};

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const normalized = ((minutes % 1440) + 1440) % 1440;
  const h = Math.floor(normalized / 60);
  const m = normalized % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h` : `${h} h ${String(m).padStart(2, "0")}`;
}

export function blockDurationMinutes(block: Pick<DailyBlock, "startTime" | "endTime">): number {
  return Math.max(0, timeToMinutes(block.endTime) - timeToMinutes(block.startTime));
}

export function addDaysCalendar(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function todayCalendar(timeZone: string = DEFAULT_TIMEZONE, now: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

/** Retourne les 7 dates `YYYY-MM-DD` (lundi → dimanche) de la semaine contenant `date`. */
export function getWeekDates(date: string): string[] {
  const d = new Date(`${date}T00:00:00Z`);
  const dayOfWeek = d.getUTCDay(); // 0 = dim, 1 = lun, ...
  const diffToMonday = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;
  const monday = addDaysCalendar(date, diffToMonday);
  return Array.from({ length: 7 }, (_, i) => addDaysCalendar(monday, i));
}

function capitalize(str: string): string {
  return str ? str.charAt(0).toUpperCase() + str.slice(1) : str;
}

/** Ex. `2026-12-20` -> `Dimanche 20 décembre` */
export function formatDateLong(date: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = new Date(`${date}T12:00:00Z`);
  return capitalize(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone,
      weekday: "long",
      day: "numeric",
      month: "long",
    }).format(d),
  );
}

/** Ex. `2026-12-20` -> `Dim. 20 déc.` */
export function formatDateShort(date: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = new Date(`${date}T12:00:00Z`);
  return capitalize(
    new Intl.DateTimeFormat("fr-FR", {
      timeZone,
      weekday: "short",
      day: "numeric",
      month: "short",
    }).format(d),
  );
}

/** Ex. `2026-12-20` -> `Aujourd'hui`, `Demain`, `Hier` ou `Lun. 21 déc.` */
export function formatDateRelative(date: string, today: string, timeZone: string = DEFAULT_TIMEZONE): string {
  if (date === today) return "Aujourd'hui";
  if (date === addDaysCalendar(today, 1)) return "Demain";
  if (date === addDaysCalendar(today, -1)) return "Hier";
  return formatDateShort(date, timeZone);
}

/** Ex. `2026-12-20` -> `{ weekday: "lun.", day: "21" }` */
export function formatDayHeaderParts(date: string, timeZone: string = DEFAULT_TIMEZONE) {
  const d = new Date(`${date}T12:00:00Z`);
  const weekday = new Intl.DateTimeFormat("fr-FR", { timeZone, weekday: "short" }).format(d);
  const day = new Intl.DateTimeFormat("fr-FR", { timeZone, day: "numeric" }).format(d);
  const month = new Intl.DateTimeFormat("fr-FR", { timeZone, month: "short" }).format(d);
  return { weekday, day, month };
}

/** Formate un instant ISO UTC en date+heure locale (`20 déc. à 23:59`). */
export function formatInstant(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  const datePart = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    day: "numeric",
    month: "short",
  }).format(d);
  const timePart = new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
  return `${datePart} à ${timePart}`;
}

export function formatInstantTime(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return new Intl.DateTimeFormat("fr-FR", {
    timeZone,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(d);
}

export function formatInstantDateKey(iso: string, timeZone: string = DEFAULT_TIMEZONE): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return todayCalendar(timeZone);
  return todayCalendar(timeZone, d);
}

/** Délai relatif court avant / après une échéance ISO. */
export function formatCountdown(iso: string, nowMs: number = Date.now()): string {
  const diffMs = new Date(iso).getTime() - nowMs;
  const absMin = Math.round(Math.abs(diffMs) / 60_000);
  const overdue = diffMs < 0;
  let text: string;
  if (absMin < 1) {
    return overdue ? "à l'instant" : "maintenant";
  } else if (absMin < 60) {
    text = `${absMin} min`;
  } else if (absMin < 24 * 60) {
    const h = Math.round(absMin / 60);
    text = `${h} h`;
  } else {
    const days = Math.round(absMin / (24 * 60));
    text = `${days} j`;
  }
  return overdue ? `en retard · ${text}` : `dans ${text}`;
}

/** Convertit une date locale `YYYY-MM-DD` + `HH:MM` en ISO UTC avec offset navigateur. */
export function localDateTimeToIso(date: string, time: string): string {
  const [y, m, d] = date.split("-").map(Number);
  const [hh, mm] = time.split(":").map(Number);
  const local = new Date(y, m - 1, d, hh, mm, 0, 0);
  return local.toISOString();
}

/** Masque les paramètres / jetons sensibles d'une URL Hyperplanning pour l'affichage. */
export function maskHyperplanningUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    const hasQuery = parsed.search.length > 1;
    const segments = parsed.pathname.split("/").filter(Boolean);
    const maskedPath =
      segments.length === 0
        ? ""
        : segments.length === 1
          ? "/•••"
          : `/${segments[0]}/•••`;
    return `${parsed.origin}${maskedPath}${hasQuery ? "?•••" : ""}`;
  } catch {
    return "URL enregistrée (masquée)";
  }
}

export function formatReminderLead(minutes: number): string {
  if (minutes < 60) return `${minutes} min avant`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h} h avant` : `${h} h ${String(m).padStart(2, "0")} avant`;
}
