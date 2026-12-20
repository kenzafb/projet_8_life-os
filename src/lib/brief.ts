/**
 * « Brief » Aujourd'hui / Demain : premier engagement, réveil conseillé, blocs,
 * devoirs urgents et rappels imminents.
 */
import { and, asc, gte, lt, lte, ne } from "drizzle-orm";
import { assignments, dailyBlocks, db, type Assignment, type DailyBlock } from "@/db";
import { getSettings } from "@/lib/settings";
import { addDays, APP_TIMEZONE, minutesToTime, timeToMinutes, todayInTimeZone, zonedToUtcIso } from "@/lib/time";

/**
 * Catégories qui « obligent » à être prêt : elles fixent l'heure du réveil.
 * Les routines (petit-déjeuner…) et pauses font partie de la préparation, pas du rendez-vous.
 */
export const WAKE_ANCHOR_CATEGORIES = ["course", "appointment", "study", "task"] as const satisfies ReadonlyArray<
  DailyBlock["category"]
>;
/** Un devoir non rendu est « urgent » s'il est en retard ou dû dans ce délai. */
export const URGENT_ASSIGNMENT_HOURS = 72;
/** Un rappel est « imminent » s'il se déclenche dans ce délai (et que le bloc n'a pas commencé). */
export const IMMINENT_REMINDER_HOURS = 24;

const HOUR_MS = 3600 * 1000;

export type DayBrief = {
  date: string;
  firstEvent: DailyBlock | null;
  wakeUp: { date: string; time: string; at: string } | null;
  blocks: DailyBlock[];
  assignmentsDue: Assignment[];
};

export type UpcomingReminder = {
  block: DailyBlock;
  startsAt: string;
  remindAt: string;
  due: boolean; // l'heure du rappel est déjà passée (bloc pas encore commencé)
};

export type TodayBrief = {
  generatedAt: string;
  timeZone: string;
  prepMinutesBeforeFirstEvent: number;
  today: DayBrief;
  tomorrow: DayBrief;
  urgentAssignments: Array<Assignment & { overdue: boolean }>;
  upcomingReminders: UpcomingReminder[];
};

function wakeUpFor(first: DailyBlock, prepMinutes: number): DayBrief["wakeUp"] {
  const minutes = timeToMinutes(first.startTime) - prepMinutes;
  const date = minutes < 0 ? addDays(first.date, -1) : first.date;
  const time = minutesToTime(minutes);
  return { date, time, at: zonedToUtcIso(date, time, APP_TIMEZONE) };
}

function dayBrief(date: string, blocks: DailyBlock[], due: Assignment[], prepMinutes: number): DayBrief {
  const ofDay = blocks.filter((b) => b.date === date);
  const anchors: readonly string[] = WAKE_ANCHOR_CATEGORIES;
  const firstEvent = ofDay.find((b) => anchors.includes(b.category)) ?? null;
  const dayStart = zonedToUtcIso(date, "00:00", APP_TIMEZONE);
  const dayEnd = zonedToUtcIso(addDays(date, 1), "00:00", APP_TIMEZONE);
  return {
    date,
    firstEvent,
    wakeUp: firstEvent ? wakeUpFor(firstEvent, prepMinutes) : null,
    blocks: ofDay,
    assignmentsDue: due.filter((a) => a.deadline >= dayStart && a.deadline < dayEnd),
  };
}

export function buildTodayBrief(now: Date = new Date()): TodayBrief {
  const { prep_minutes_before_first_event: prepMinutes } = getSettings();
  const today = todayInTimeZone(APP_TIMEZONE, now);
  const tomorrow = addDays(today, 1);
  const nowIso = now.toISOString();

  // Le surlendemain est inclus pour les rappels qui chevauchent minuit.
  const blocks = db
    .select()
    .from(dailyBlocks)
    .where(and(gte(dailyBlocks.date, today), lte(dailyBlocks.date, addDays(today, 2))))
    .orderBy(asc(dailyBlocks.date), asc(dailyBlocks.startTime), asc(dailyBlocks.id))
    .all();

  const urgentLimit = new Date(now.getTime() + URGENT_ASSIGNMENT_HOURS * HOUR_MS).toISOString();
  const twoDaysEnd = zonedToUtcIso(addDays(today, 2), "00:00", APP_TIMEZONE);
  const openAssignments = db
    .select()
    .from(assignments)
    .where(
      and(
        ne(assignments.status, "submitted"),
        lt(assignments.deadline, urgentLimit > twoDaysEnd ? urgentLimit : twoDaysEnd),
      ),
    )
    .orderBy(asc(assignments.deadline), asc(assignments.id))
    .all();

  const reminderLimit = now.getTime() + IMMINENT_REMINDER_HOURS * HOUR_MS;
  const upcomingReminders = blocks
    .filter((b): b is DailyBlock & { reminderMinutesBefore: number } => b.reminderMinutesBefore !== null)
    .map((block) => {
      const startsAt = new Date(zonedToUtcIso(block.date, block.startTime, APP_TIMEZONE));
      const remindAt = new Date(startsAt.getTime() - block.reminderMinutesBefore * 60_000);
      return { block, startsAt, remindAt };
    })
    .filter((r) => r.startsAt.getTime() > now.getTime() && r.remindAt.getTime() <= reminderLimit && !r.block.completed)
    .sort((a, b) => a.remindAt.getTime() - b.remindAt.getTime())
    .map((r) => ({
      block: r.block,
      startsAt: r.startsAt.toISOString(),
      remindAt: r.remindAt.toISOString(),
      due: r.remindAt.getTime() <= now.getTime(),
    }));

  return {
    generatedAt: nowIso,
    timeZone: APP_TIMEZONE,
    prepMinutesBeforeFirstEvent: prepMinutes,
    today: dayBrief(today, blocks, openAssignments, prepMinutes),
    tomorrow: dayBrief(tomorrow, blocks, openAssignments, prepMinutes),
    urgentAssignments: openAssignments
      .filter((a) => a.deadline < urgentLimit)
      .map((a) => ({ ...a, overdue: a.deadline < nowIso })),
    upcomingReminders,
  };
}
