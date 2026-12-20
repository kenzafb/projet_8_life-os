/**
 * Synchronisation Hyperplanning vers `daily_blocks` (catégorie `course`).
 * Deux sources : flux iCal (`syncHyperplanning`) ou scraping de l'espace invités
 * (`src/lib/hyperplanning-scraper.ts`) ; toutes deux passent par `commitCourseSync`.
 *
 * - Seuls les événements à venir (date locale >= aujourd'hui) sont écrits.
 * - Upsert par `external_uid` : les champs issus du flux (date, horaires, titre, salle)
 *   sont mis à jour ; ceux choisis par l'utilisateur (`completed`, rappel, tâche liée)
 *   sont conservés.
 * - Les cours à venir déjà importés qui ont disparu du flux (ou sont annulés) sont supprimés.
 *   Les blocs passés et les blocs saisis à la main ne sont jamais touchés.
 */
import { and, eq, gte, isNotNull, lte } from "drizzle-orm";
import { dailyBlocks, db } from "@/db";
import { HttpError } from "@/lib/api";
import { IcsFormatError, parseIcs, type IcsEvent } from "@/lib/ics";
import { setSettings } from "@/lib/settings";
import { APP_TIMEZONE, timeToMinutes, todayInTimeZone, utcToZoned } from "@/lib/time";

const FETCH_TIMEOUT_MS = 20_000;
const MAX_FEED_BYTES = 10 * 1024 * 1024;
export const MAX_REPORTED_SKIPS = 50;

export type SkippedEvent = { uid: string | null; summary: string; reason: string };

export type SyncReport = {
  eventsInFeed: number;
  upcoming: number;
  created: number;
  updated: number;
  unchanged: number;
  deleted: number;
  skipped: SkippedEvent[];
  skippedCount: number;
  lastSyncAt: string;
};

export type CourseBlock = {
  externalUid: string;
  date: string;
  startTime: string;
  endTime: string;
  title: string;
  location: string | null;
};

export async function fetchIcs(url: string): Promise<string> {
  let response: Response;
  try {
    response = await fetch(url, {
      headers: { accept: "text/calendar, text/plain;q=0.9, */*;q=0.5" },
      cache: "no-store",
      redirect: "follow",
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout = error instanceof Error && error.name === "TimeoutError";
    // Pas d'URL dans le message : elle contient le jeton privé Hyperplanning.
    throw new HttpError(502, timeout ? "Le flux Hyperplanning n'a pas répondu à temps" : "Flux Hyperplanning injoignable");
  }
  if (!response.ok) {
    throw new HttpError(502, `Le flux Hyperplanning a répondu ${response.status}`);
  }
  const declared = Number(response.headers.get("content-length") ?? 0);
  if (declared > MAX_FEED_BYTES) throw new HttpError(502, "Flux Hyperplanning trop volumineux");
  const text = await response.text();
  if (text.length > MAX_FEED_BYTES) throw new HttpError(502, "Flux Hyperplanning trop volumineux");
  return text;
}

/** Convertit un VEVENT en bloc du jour, ou renvoie la raison de son exclusion. */
function toCourseBlock(event: IcsEvent, externalUid: string): CourseBlock | { reason: string } {
  if (event.allDay) return { reason: "Événement sur la journée entière" };
  if (event.end.getTime() <= event.start.getTime()) return { reason: "Durée nulle ou négative" };

  const start = utcToZoned(event.start, APP_TIMEZONE);
  const end = utcToZoned(event.end, APP_TIMEZONE);
  // Un bloc ne traverse pas minuit : on le coupe à 23:59 le jour de début.
  const endTime = end.date === start.date ? end.time : "23:59";
  if (timeToMinutes(endTime) <= timeToMinutes(start.time)) {
    return { reason: "Horaires incohérents après conversion" };
  }
  return {
    externalUid,
    date: start.date,
    startTime: start.time,
    endTime,
    title: event.summary.slice(0, 200),
    location: event.location?.slice(0, 200) ?? null,
  };
}

/** Clé de dédoublonnage : l'UID, suffixé par l'instant de début si l'UID n'est pas unique dans le flux. */
function externalUidsFor(events: IcsEvent[]): Array<string | null> {
  const counts = new Map<string, number>();
  for (const e of events) if (e.uid) counts.set(e.uid, (counts.get(e.uid) ?? 0) + 1);
  return events.map((e) => {
    if (!e.uid) return null;
    return (counts.get(e.uid) ?? 0) > 1 ? `${e.uid}#${e.start.toISOString()}` : e.uid;
  });
}

export async function syncHyperplanning(url: string, now: Date = new Date()): Promise<SyncReport> {
  const text = await fetchIcs(url);
  let parsed;
  try {
    parsed = parseIcs(text);
  } catch (error) {
    if (error instanceof IcsFormatError) throw new HttpError(502, error.message);
    throw error;
  }

  const today = todayInTimeZone(APP_TIMEZONE, now);
  const skipped: SkippedEvent[] = [];
  let skippedCount = parsed.invalid;
  const skip = (event: IcsEvent, reason: string) => {
    skippedCount++;
    if (skipped.length < MAX_REPORTED_SKIPS) skipped.push({ uid: event.uid, summary: event.summary, reason });
  };

  const incoming = new Map<string, CourseBlock>();
  const uids = externalUidsFor(parsed.events);
  parsed.events.forEach((event, i) => {
    const uid = uids[i];
    if (event.cancelled) return; // absent du résultat => supprimé s'il existait
    if (!uid) return skip(event, "UID manquant");
    if (event.recurring) return skip(event, "Événement récurrent (RRULE) non pris en charge");
    const block = toCourseBlock(event, uid);
    if ("reason" in block) return skip(event, block.reason);
    if (block.date < today) return; // passé : on ne réécrit pas l'historique
    incoming.set(uid, block);
  });

  return commitCourseSync({
    incoming,
    itemsRead: parsed.events.length,
    skipped,
    skippedCount,
    from: today,
    emptySourceMessage: "Flux Hyperplanning vide : synchronisation annulée par sécurité",
    now,
  });
}

export type CommitCourseSyncInput = {
  /** Cours à venir, indexés par `externalUid`. */
  incoming: Map<string, CourseBlock>;
  /** Nombre d'éléments lus dans la source (passés compris) : 0 déclenche le garde-fou. */
  itemsRead: number;
  skipped: SkippedEvent[];
  skippedCount: number;
  /** Première date (incluse) couverte par la source, en général aujourd'hui. */
  from: string;
  /** Dernière date (incluse) couverte par la source ; absente = sans limite. */
  until?: string;
  emptySourceMessage: string;
  now: Date;
};

/**
 * Écrit le résultat d'une synchro en une transaction : upsert par `external_uid`
 * (date, horaires, titre, salle), suppression des cours importés de la fenêtre
 * [from, until] absents de la source. `completed`, `reminderMinutesBefore`,
 * `linkedTaskId` et les blocs manuels ne sont jamais modifiés.
 */
export function commitCourseSync({
  incoming,
  itemsRead,
  skipped,
  skippedCount,
  from,
  until,
  emptySourceMessage,
  now,
}: CommitCourseSyncInput): SyncReport {
  const lastSyncAt = now.toISOString();
  let created = 0;
  let updated = 0;
  let unchanged = 0;
  let deleted = 0;

  db.transaction((tx) => {
    const existing = tx
      .select()
      .from(dailyBlocks)
      .where(
        and(
          isNotNull(dailyBlocks.externalUid),
          gte(dailyBlocks.date, from),
          until ? lte(dailyBlocks.date, until) : undefined,
        ),
      )
      .all();
    // Une source vide alors que des cours sont importés ressemble à un incident côté Hyperplanning :
    // on n'écrit rien plutôt que de supprimer tous les cours (et les rappels réglés dessus).
    if (itemsRead === 0 && existing.length > 0) {
      throw new HttpError(502, emptySourceMessage);
    }
    const existingByUid = new Map(existing.map((b) => [b.externalUid as string, b]));

    for (const block of incoming.values()) {
      const current = existingByUid.get(block.externalUid);
      if (
        current &&
        current.date === block.date &&
        current.startTime === block.startTime &&
        current.endTime === block.endTime &&
        current.title === block.title &&
        current.location === block.location &&
        current.category === "course"
      ) {
        unchanged++;
        continue;
      }
      // L'upsert couvre aussi un bloc passé portant le même UID (déplacé vers le futur).
      const result = tx
        .insert(dailyBlocks)
        .values({ ...block, category: "course" })
        .onConflictDoUpdate({
          target: dailyBlocks.externalUid,
          set: {
            date: block.date,
            startTime: block.startTime,
            endTime: block.endTime,
            title: block.title,
            location: block.location,
            category: "course",
          },
        })
        .run();
      if (current) updated++;
      else if (result.changes > 0) created++;
    }

    for (const block of existing) {
      if (!incoming.has(block.externalUid as string)) {
        tx.delete(dailyBlocks).where(eq(dailyBlocks.id, block.id)).run();
        deleted++;
      }
    }
  });

  setSettings({ last_sync_at: lastSyncAt });

  return {
    eventsInFeed: itemsRead,
    upcoming: incoming.size,
    created,
    updated,
    unchanged,
    deleted,
    skipped,
    skippedCount,
    lastSyncAt,
  };
}
