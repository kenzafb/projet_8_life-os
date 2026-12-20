/**
 * Synchronisation par lecture de l'espace invités Hyperplanning (sans flux .ics), via Playwright.
 *
 * Parcours (observé sur Hyperplanning 2025.8, université Sorbonne Paris Nord) :
 *  1. champ « Sélectionnez une promotion » : saisie du nom de la formation ;
 *  2. second sélecteur : choix du groupe de TD (« Dennis », « Hedy »…) ;
 *  3. liste des semaines (« Semaine 52, du 21 décembre 2026 au 27 décembre 2026 ») :
 *     on lit la semaine courante puis les suivantes ;
 *  4. chaque cours est un `.EmploiDuTemps_Element` : `title="de 09h00 à 12h00 (03h00)"`,
 *     texte caché « Cours du 15 décembre … », puis des blocs `.contenu` dans l'ordre :
 *     groupes (liens), matière (lien), enseignant(s) (texte), salle(s) (liens), type (TD/CM/TP).
 *
 * L'écriture en base réutilise `commitCourseSync` (même upsert, suppression et garde-fou).
 * Playwright est chargé dynamiquement : le reste de l'application n'en dépend pas.
 */
import type { Browser, Page } from "playwright";
import { HttpError } from "@/lib/api";
import { commitCourseSync, MAX_REPORTED_SKIPS, type CourseBlock, type SkippedEvent, type SyncReport } from "@/lib/hyperplanning";
import { addDays, APP_TIMEZONE, timeToMinutes, todayInTimeZone } from "@/lib/time";

export const DEFAULT_SCRAPE_WEEKS = 3;
const STEP_TIMEOUT_MS = 20_000;
const GRID_SETTLE_TIMEOUT_MS = 10_000;

const MONTHS_FR = [
  "janvier", "février", "mars", "avril", "mai", "juin",
  "juillet", "août", "septembre", "octobre", "novembre", "décembre",
] as const;

export type ScrapeOptions = {
  inviteUrl: string;
  formation: string;
  group: string;
  /** Nombre de semaines lues, semaine courante comprise. */
  weeks?: number;
  headless?: boolean;
  now?: Date;
};

/** Élément brut lu dans la grille (extrait côté navigateur). */
export type RawGridItem = {
  title: string;
  label: string;
  parts: Array<{ text: string; link: boolean; type: boolean }>;
};

export type ScrapedCourse = {
  date: string;
  startTime: string;
  endTime: string;
  subject: string;
  type: string | null;
  teachers: string[];
  rooms: string[];
  groups: string[];
};

export type ScrapeResult = {
  courses: ScrapedCourse[];
  /** Éléments de grille lus, y compris ceux impossibles à interpréter. */
  itemsRead: number;
  invalid: Array<{ summary: string; reason: string }>;
  weeks: Array<{ monday: string; items: number }>;
  from: string;
  until: string;
};

// ---------------------------------------------------------------------------
// Parsing (pur, testable sans navigateur)
// ---------------------------------------------------------------------------

/** Lundi (`YYYY-MM-DD`) de la semaine contenant `date`. */
export function mondayOf(date: string): string {
  const day = new Date(`${date}T00:00:00Z`).getUTCDay(); // 0 = dimanche
  return addDays(date, day === 0 ? -6 : 1 - day);
}

/** `2026-12-21` → `21 décembre` (format des libellés Hyperplanning, jour sans zéro). */
function dayMonthLabel(date: string): string {
  const [, m, d] = date.split("-").map(Number);
  return `${d} ${MONTHS_FR[m - 1]}`;
}

/** Retire le code de module tronqué : `R3.02 Dvlpt efficace (VRACR302` → `R3.02 Dvlpt efficace`. */
export function cleanSubject(subject: string): string {
  return subject.replace(/\s*\([A-Z0-9]{4,}\)?\s*$/, "").trim() || subject.trim();
}

/** Identifiant déterministe d'un créneau scrapé. */
export function scrapeUid(course: Pick<ScrapedCourse, "date" | "startTime" | "subject">): string {
  return `hp-scrape:${course.date}:${course.startTime}:${course.subject}`;
}

/** Titre affiché : matière · type · enseignant(s). */
export function courseTitle(course: ScrapedCourse): string {
  return [course.subject, course.type, course.teachers.join(", ")].filter(Boolean).join(" · ").slice(0, 200);
}

export function parseGridItem(
  raw: RawGridItem,
  weekDates: readonly string[],
  groupNames: ReadonlySet<string>,
): ScrapedCourse | { reason: string } {
  const time = /de (\d{2})h(\d{2}) à (\d{2})h(\d{2})/.exec(raw.title);
  if (!time) return { reason: "Horaires illisibles" };
  const startTime = `${time[1]}:${time[2]}`;
  const endTime = `${time[3]}:${time[4]}`;
  if (timeToMinutes(endTime) <= timeToMinutes(startTime)) return { reason: "Horaires incohérents" };

  const day = /Cours du (\d{1,2}) (\p{L}+)/u.exec(raw.label);
  const label = day && `${Number(day[1])} ${day[2].toLowerCase()}`; // tolère « 04 janvier »
  const date = label && weekDates.find((d) => dayMonthLabel(d) === label);
  if (!date) return { reason: "Date illisible" };

  const groups: string[] = [];
  const rooms: string[] = [];
  const teachers: string[] = [];
  let subject: string | null = null;
  let type: string | null = null;
  for (const part of raw.parts) {
    if (!part.text) continue;
    if (part.type) type = part.text;
    else if (part.link && subject === null && groupNames.has(part.text)) groups.push(part.text);
    else if (part.link && subject === null) subject = part.text;
    else if (part.link) rooms.push(part.text);
    else teachers.push(part.text);
  }
  if (!subject) {
    // Pas de lien matière : on se rabat sur le premier texte (rare, ex. réunion).
    subject = teachers.shift() ?? null;
  }
  if (!subject) return { reason: "Intitulé du cours absent" };

  return { date, startTime, endTime, subject: cleanSubject(subject), type, teachers, rooms, groups };
}

// ---------------------------------------------------------------------------
// Navigation Playwright
// ---------------------------------------------------------------------------

// Passée sous forme de chaîne : un transpileur (tsx/esbuild) peut injecter des helpers
// dans une fonction TypeScript, qui n'existeraient pas dans la page.
const EXTRACT_GRID = `[...document.querySelectorAll(".EmploiDuTemps_Element")].map((el) => ({
  title: el.querySelector('[title^="de "]')?.getAttribute("title") ?? "",
  label: el.querySelector("span.sr-only")?.textContent ?? "",
  parts: [...el.querySelectorAll(".contenu")].map((c) => ({
    text: (c.textContent ?? "").replace(/\\s+/g, " ").trim(),
    link: c.querySelector('[role="link"]') !== null,
    type: c.querySelector(".blocCouleur") !== null,
  })),
}))`;

async function launchBrowser(headless: boolean): Promise<Browser> {
  let chromium: typeof import("playwright").chromium;
  try {
    ({ chromium } = await import("playwright"));
  } catch {
    throw new HttpError(500, "Playwright n'est pas installé : lancez `npm install` (devDependency `playwright`)");
  }
  try {
    return await chromium.launch({ headless });
  } catch (error) {
    if (error instanceof Error && /Executable doesn't exist|browserType\.launch/i.test(error.message)) {
      throw new HttpError(500, "Chromium Playwright introuvable : lancez `npx playwright install chromium`");
    }
    throw error;
  }
}

async function selectFormation(page: Page, formation: string): Promise<void> {
  const input = page.getByRole("combobox", { name: "Sélectionnez une promotion" });
  await input.waitFor({ state: "visible" });
  await input.click();
  await input.fill("");
  await input.pressSequentially(formation, { delay: 15 });
  const option = page.getByRole("option", { name: formation, exact: true });
  try {
    await option.first().click({ timeout: 4_000 });
  } catch {
    await input.press("Enter");
  }
  // Une vraie sélection affiche la liste des semaines (le champ, lui, contient toujours le texte tapé,
  // et la liste existe déjà masquée dans le DOM : on attend qu'elle soit visible).
  try {
    await page.getByRole("option", { name: /^Semaine \d+, du / }).first().waitFor({ state: "visible", timeout: 8_000 });
    if ((await input.inputValue()) !== formation) throw new Error("valeur différente");
  } catch {
    const got = await input.inputValue().catch(() => "");
    throw new HttpError(
      422,
      `Formation introuvable sur Hyperplanning : « ${formation} »${got && got !== formation ? ` (obtenu : « ${got} »)` : ""}`,
    );
  }
}

/** Sélectionne le groupe et renvoie les noms de groupes proposés (pour reconnaître les liens). */
async function selectGroup(page: Page, formation: string, group: string): Promise<Set<string>> {
  const box = page.locator('[role="combobox"][aria-label="Mode de recherche"]').last();
  await box.click();
  const listbox = page.getByRole("listbox").filter({ has: page.getByRole("option", { name: formation, exact: true }) });
  await listbox.waitFor({ state: "visible" });
  const names = (await listbox.getByRole("option").allTextContents()).map((t) => t.trim()).filter(Boolean);
  const groupNames = new Set(names.filter((n) => n !== formation && n !== "TD"));
  if (!names.includes(group)) {
    await page.keyboard.press("Escape");
    throw new HttpError(422, `Groupe « ${group} » introuvable. Groupes proposés : ${[...groupNames].join(", ") || "aucun"}`);
  }
  await listbox.getByRole("option", { name: group, exact: true }).click();
  await page.waitForFunction(
    ([expected]) =>
      [...document.querySelectorAll('[role="combobox"][aria-label="Mode de recherche"]')].at(-1)?.textContent?.trim() === expected,
    [group],
    { timeout: STEP_TIMEOUT_MS },
  );
  return groupNames;
}

/** Affiche la semaine commençant `monday`. Renvoie `false` si elle n'existe pas dans l'année Hyperplanning. */
async function showWeek(page: Page, monday: string): Promise<boolean> {
  const [year] = monday.split("-");
  const name = new RegExp(`^Semaine \\d+, du ${dayMonthLabel(monday)} ${year} au `);
  const option = page.getByRole("option", { name });
  if ((await option.count()) === 0) return false;
  // Un clic sur une semaine déjà seule sélectionnée pourrait la désélectionner (multi-sélection).
  if ((await option.getAttribute("aria-selected")) !== "true") await option.click();
  // Les en-têtes de colonnes complètent le jour par un zéro (« lun. 04 janvier »), pas la liste des semaines.
  const [, m, d] = monday.split("-").map(Number);
  await page
    .getByText(new RegExp(`^lun\\. 0?${d} ${MONTHS_FR[m - 1]}$`))
    .first()
    .waitFor({ state: "visible", timeout: STEP_TIMEOUT_MS });
  return true;
}

/** Attend que la grille ne change plus (rendu asynchrone des cours après changement de semaine). */
async function readSettledGrid(page: Page): Promise<RawGridItem[]> {
  const deadline = Date.now() + GRID_SETTLE_TIMEOUT_MS;
  let previous = "";
  let stableRounds = 0;
  let items: RawGridItem[] = [];
  while (Date.now() < deadline) {
    items = (await page.evaluate(EXTRACT_GRID)) as RawGridItem[];
    const signature = JSON.stringify(items);
    stableRounds = signature === previous ? stableRounds + 1 : 0;
    if (stableRounds >= 2) break;
    previous = signature;
    await page.waitForTimeout(400);
  }
  return items;
}

export async function scrapeHyperplanning(options: ScrapeOptions): Promise<ScrapeResult> {
  const { inviteUrl, formation, group, weeks = DEFAULT_SCRAPE_WEEKS, headless = true, now = new Date() } = options;
  const firstMonday = mondayOf(todayInTimeZone(APP_TIMEZONE, now));
  const browser = await launchBrowser(headless);
  try {
    const context = await browser.newContext({ locale: "fr-FR", timezoneId: APP_TIMEZONE });
    const page = await context.newPage();
    page.setDefaultTimeout(STEP_TIMEOUT_MS);
    try {
      await page.goto(inviteUrl, { waitUntil: "domcontentloaded", timeout: STEP_TIMEOUT_MS });
    } catch {
      throw new HttpError(502, "Espace invités Hyperplanning injoignable");
    }

    await selectFormation(page, formation);
    const groupNames = await selectGroup(page, formation, group);

    const result: ScrapeResult = {
      courses: [],
      itemsRead: 0,
      invalid: [],
      weeks: [],
      from: firstMonday,
      until: addDays(firstMonday, weeks * 7 - 1),
    };
    for (let w = 0; w < weeks; w++) {
      const monday = addDays(firstMonday, w * 7);
      if (!(await showWeek(page, monday))) {
        // Fin de l'année universitaire : la fenêtre s'arrête à la dernière semaine lue.
        result.until = addDays(monday, -1);
        break;
      }
      const weekDates = Array.from({ length: 7 }, (_, i) => addDays(monday, i));
      const items = await readSettledGrid(page);
      result.weeks.push({ monday, items: items.length });
      result.itemsRead += items.length;
      for (const raw of items) {
        const parsed = parseGridItem(raw, weekDates, groupNames);
        if ("reason" in parsed) {
          result.invalid.push({ summary: raw.parts.map((p) => p.text).join(" / ") || raw.title, reason: parsed.reason });
        } else {
          result.courses.push(parsed);
        }
      }
    }
    return result;
  } catch (error) {
    if (error instanceof HttpError) throw error;
    // Délai dépassé ou structure de page inattendue : le site a probablement changé.
    const detail = error instanceof Error ? error.message.split("\n")[0] : String(error);
    throw new HttpError(502, `Lecture de l'espace invités Hyperplanning impossible (${detail})`);
  } finally {
    await browser.close();
  }
}

let running: Promise<SyncReport> | null = null;

/** Scrape puis écrit en base. Une seule synchro par scraping à la fois dans ce processus. */
export async function syncHyperplanningScrape(options: ScrapeOptions): Promise<SyncReport> {
  if (running) throw new HttpError(409, "Une synchronisation Hyperplanning est déjà en cours");
  running = (async () => {
    const now = options.now ?? new Date();
    const scraped = await scrapeHyperplanning({ ...options, now });
    const today = todayInTimeZone(APP_TIMEZONE, now);

    const skipped: SkippedEvent[] = [];
    let skippedCount = 0;
    const skip = (summary: string, reason: string) => {
      skippedCount++;
      if (skipped.length < MAX_REPORTED_SKIPS) skipped.push({ uid: null, summary, reason });
    };
    for (const item of scraped.invalid) skip(item.summary, item.reason);

    const incoming = new Map<string, CourseBlock>();
    for (const course of scraped.courses) {
      if (course.date < today) continue; // passé : on ne réécrit pas l'historique
      const externalUid = scrapeUid(course);
      const existing = incoming.get(externalUid);
      const location = course.rooms.join(", ").slice(0, 200) || null;
      if (existing) {
        // Même matière au même créneau (ex. deux salles) : on fusionne les salles.
        const rooms = new Set([existing.location, location].flatMap((l) => l?.split(", ") ?? []));
        existing.location = [...rooms].join(", ").slice(0, 200) || null;
        skip(courseTitle(course), "Créneau en double fusionné");
        continue;
      }
      incoming.set(externalUid, {
        externalUid,
        date: course.date,
        startTime: course.startTime,
        endTime: course.endTime,
        title: courseTitle(course),
        location,
      });
    }

    return commitCourseSync({
      incoming,
      itemsRead: scraped.itemsRead,
      skipped,
      skippedCount,
      from: today,
      until: scraped.until,
      emptySourceMessage:
        "Aucun cours lu sur Hyperplanning pour ces semaines alors que des cours sont importés : synchronisation annulée par sécurité",
      now,
    });
  })();
  try {
    return await running;
  } finally {
    running = null;
  }
}
