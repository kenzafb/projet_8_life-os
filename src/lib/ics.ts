/**
 * Parseur iCalendar (RFC 5545) minimal, sans dépendance, suffisant pour les flux
 * Hyperplanning : une séance = un VEVENT, horaires en UTC (`...Z`) ou avec `TZID`.
 *
 * Gère : lignes repliées, échappements de texte, DTSTART/DTEND/DURATION en UTC,
 * avec TZID (IANA ou noms Windows courants) ou flottants, journées entières,
 * STATUS:CANCELLED, sous-composants (VALARM) ignorés.
 * Ne gère pas l'expansion des RRULE : ces événements sont signalés (`recurring`)
 * pour que l'appelant puisse les ignorer explicitement.
 */
import { APP_TIMEZONE, isValidTimeZone, zonedToUtcIso } from "@/lib/time";

export type IcsEvent = {
  uid: string | null;
  summary: string;
  location: string | null;
  description: string | null;
  start: Date;
  end: Date;
  allDay: boolean;
  cancelled: boolean;
  recurring: boolean;
};

export type IcsParseResult = { events: IcsEvent[]; invalid: number };

type ContentLine = { name: string; params: Record<string, string>; value: string };

/** Noms Windows parfois émis dans TZID (Outlook / Exchange). */
const WINDOWS_TIMEZONES: Record<string, string> = {
  "Romance Standard Time": "Europe/Paris",
  "W. Europe Standard Time": "Europe/Berlin",
  "Central Europe Standard Time": "Europe/Budapest",
  "GMT Standard Time": "Europe/London",
  UTC: "UTC",
};

export class IcsFormatError extends Error {}

export function parseIcs(text: string): IcsParseResult {
  const lines = unfold(text);
  if (!lines.some((l) => l.toUpperCase() === "BEGIN:VCALENDAR")) {
    throw new IcsFormatError("Le contenu reçu n'est pas un calendrier iCalendar (BEGIN:VCALENDAR absent)");
  }

  const events: IcsEvent[] = [];
  let invalid = 0;
  let current: ContentLine[] | null = null;
  let nestedDepth = 0; // profondeur des sous-composants (VALARM…) à l'intérieur d'un VEVENT

  for (const raw of lines) {
    const line = parseContentLine(raw);
    if (!line) continue;
    const value = line.value.toUpperCase();

    if (line.name === "BEGIN") {
      if (value === "VEVENT" && current === null) current = [];
      else if (current !== null) nestedDepth++;
      continue;
    }
    if (line.name === "END") {
      if (current !== null && nestedDepth > 0) nestedDepth--;
      else if (current !== null && value === "VEVENT") {
        const event = buildEvent(current);
        if (event) events.push(event);
        else invalid++;
        current = null;
      }
      continue;
    }
    if (current !== null && nestedDepth === 0) current.push(line);
  }

  return { events, invalid };
}

/** Sépare les lignes et recolle les lignes repliées (continuation = espace ou tabulation). */
function unfold(text: string): string[] {
  const out: string[] = [];
  for (const line of text.replace(/^\uFEFF/, "").split(/\r?\n/)) {
    if ((line.startsWith(" ") || line.startsWith("\t")) && out.length > 0) {
      out[out.length - 1] += line.slice(1);
    } else if (line.length > 0) {
      out.push(line);
    }
  }
  return out;
}

/** `NAME;PARAM=val;PARAM="v:al":value` — les `:` et `;` entre guillemets font partie du paramètre. */
function parseContentLine(line: string): ContentLine | null {
  let inQuotes = false;
  let colon = -1;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === '"') inQuotes = !inQuotes;
    else if (c === ":" && !inQuotes) {
      colon = i;
      break;
    }
  }
  if (colon <= 0) return null;

  const head = line.slice(0, colon);
  const segments: string[] = [];
  let buf = "";
  inQuotes = false;
  for (const c of head) {
    if (c === '"') inQuotes = !inQuotes;
    if (c === ";" && !inQuotes) {
      segments.push(buf);
      buf = "";
    } else buf += c;
  }
  segments.push(buf);

  const [name, ...rawParams] = segments;
  const params: Record<string, string> = {};
  for (const p of rawParams) {
    const eq = p.indexOf("=");
    if (eq > 0) params[p.slice(0, eq).toUpperCase()] = p.slice(eq + 1).replace(/^"|"$/g, "");
  }
  return { name: name.toUpperCase(), params, value: line.slice(colon + 1) };
}

function unescapeText(value: string): string {
  return value.replace(/\\([\\;,nN])/g, (_, c: string) => (c === "n" || c === "N" ? "\n" : c));
}

function resolveTimeZone(tzid: string | undefined): string {
  if (!tzid) return APP_TIMEZONE;
  const cleaned = tzid.replace(/^\//, "").trim();
  if (WINDOWS_TIMEZONES[cleaned]) return WINDOWS_TIMEZONES[cleaned];
  return isValidTimeZone(cleaned) ? cleaned : APP_TIMEZONE;
}

/** Convertit une valeur DATE ou DATE-TIME en instant. */
function parseDateValue(line: ContentLine): { date: Date; allDay: boolean } | null {
  const v = line.value.trim();
  const dateOnly = /^(\d{4})(\d{2})(\d{2})$/.exec(v);
  if (dateOnly || line.params.VALUE?.toUpperCase() === "DATE") {
    if (!dateOnly) return null;
    const [, y, mo, d] = dateOnly;
    return { date: new Date(zonedToUtcIso(`${y}-${mo}-${d}`, "00:00", APP_TIMEZONE)), allDay: true };
  }
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})(\d{2})(Z?)$/.exec(v);
  if (!m) return null;
  const [, y, mo, d, h, mi, s, z] = m;
  if (z) {
    const date = new Date(Date.UTC(+y, +mo - 1, +d, +h, +mi, +s));
    return Number.isNaN(date.getTime()) ? null : { date, allDay: false };
  }
  const iso = zonedToUtcIso(`${y}-${mo}-${d}`, `${h}:${mi}`, resolveTimeZone(line.params.TZID));
  const date = new Date(new Date(iso).getTime() + Number(s) * 1000);
  return Number.isNaN(date.getTime()) ? null : { date, allDay: false };
}

/** Durée ISO 8601 iCal (`PT1H30M`, `P1D`, `-PT15M`) en millisecondes. */
function parseDurationMs(value: string): number | null {
  const m = /^([+-])?P(?:(\d+)W)?(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(value.trim());
  if (!m) return null;
  const [, sign, w, d, h, mi, s] = m;
  const ms = ((((+(w ?? 0) * 7 + +(d ?? 0)) * 24 + +(h ?? 0)) * 60 + +(mi ?? 0)) * 60 + +(s ?? 0)) * 1000;
  return sign === "-" ? -ms : ms;
}

function buildEvent(lines: ContentLine[]): IcsEvent | null {
  const prop = (name: string) => lines.find((l) => l.name === name);
  const text = (name: string) => {
    const l = prop(name);
    const v = l ? unescapeText(l.value).trim() : "";
    return v === "" ? null : v;
  };

  const dtstart = prop("DTSTART");
  const start = dtstart && parseDateValue(dtstart);
  if (!start) return null;

  let end: Date;
  const dtend = prop("DTEND");
  const duration = prop("DURATION");
  const parsedEnd = dtend && parseDateValue(dtend);
  const durationMs = duration && parseDurationMs(duration.value);
  if (parsedEnd) end = parsedEnd.date;
  else if (typeof durationMs === "number") end = new Date(start.date.getTime() + durationMs);
  else end = new Date(start.date.getTime() + (start.allDay ? 24 * 3600 * 1000 : 0));

  return {
    uid: text("UID"),
    summary: text("SUMMARY") ?? "(Sans titre)",
    location: text("LOCATION"),
    description: text("DESCRIPTION"),
    start: start.date,
    end,
    allDay: start.allDay,
    cancelled: prop("STATUS")?.value.trim().toUpperCase() === "CANCELLED",
    recurring: lines.some((l) => l.name === "RRULE" || l.name === "RDATE"),
  };
}
