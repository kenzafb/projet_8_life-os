/**
 * Paramètres de l'application, stockés en clé/valeur texte dans la table `settings`.
 * Chaque clé a un schéma Zod et une valeur par défaut ; une valeur absente ou
 * corrompue en base retombe sur la valeur par défaut.
 */
import { inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { db, settings } from "@/db";

/** URL de flux iCal : http(s) ou webcal (normalisé en https). */
export const icsUrl = z
  .string()
  .trim()
  .transform((value) => value.replace(/^webcals?:\/\//i, "https://"))
  .pipe(z.url({ protocol: /^https?$/, message: "URL http(s) ou webcal attendue" }));

/** URL de page web http(s). */
export const httpUrl = z.string().trim().pipe(z.url({ protocol: /^https?$/, message: "URL http(s) attendue" }));

/** Libellé Hyperplanning (formation, groupe) tel qu'affiché sur le site. */
export const hpLabel = z.string().trim().min(1, "Champ requis").max(200);

/** `ics` : flux iCal ; `scrape` : lecture de l'espace invités Hyperplanning via Playwright. */
export const SYNC_MODES = ["ics", "scrape"] as const;
export type SyncMode = (typeof SYNC_MODES)[number];

export const DEFAULT_HP_INVITE_URL = "https://hyperplanning.univ-paris13.fr/2026-2027/invite";

const SETTING_DEFINITIONS = {
  hyperplanning_url: { schema: icsUrl.nullable(), default: null },
  hp_sync_mode: { schema: z.enum(SYNC_MODES), default: "ics" },
  hp_invite_url: { schema: httpUrl, default: DEFAULT_HP_INVITE_URL },
  hp_formation: { schema: hpLabel.nullable(), default: null },
  hp_group: { schema: hpLabel.nullable(), default: null },
  prep_minutes_before_first_event: { schema: z.coerce.number().int().min(0).max(360), default: 90 },
  last_sync_at: { schema: z.iso.datetime().nullable(), default: null },
} as const;

type Definitions = typeof SETTING_DEFINITIONS;
export type SettingKey = keyof Definitions;
export type AppSettings = { [K in SettingKey]: z.output<Definitions[K]["schema"]> };

const SETTING_KEYS = Object.keys(SETTING_DEFINITIONS) as SettingKey[];

function decode<K extends SettingKey>(key: K, raw: string | undefined): AppSettings[K] {
  const def = SETTING_DEFINITIONS[key];
  if (raw === undefined) return def.default as AppSettings[K];
  try {
    const parsed = def.schema.safeParse(JSON.parse(raw));
    return (parsed.success ? parsed.data : def.default) as AppSettings[K];
  } catch {
    return def.default as AppSettings[K];
  }
}

export function getSettings(): AppSettings {
  const rows = db.select().from(settings).where(inArray(settings.key, SETTING_KEYS)).all();
  const byKey = new Map(rows.map((r) => [r.key, r.value]));
  return Object.fromEntries(SETTING_KEYS.map((k) => [k, decode(k, byKey.get(k))])) as AppSettings;
}

export function getSetting<K extends SettingKey>(key: K): AppSettings[K] {
  return getSettings()[key];
}

/** Valide puis enregistre les valeurs fournies (JSON-encodées). `null` est stocké tel quel. */
export function setSettings(values: Partial<AppSettings>): AppSettings {
  const entries = Object.entries(values).filter(([, v]) => v !== undefined) as Array<[SettingKey, unknown]>;
  db.transaction((tx) => {
    for (const [key, value] of entries) {
      const parsed = SETTING_DEFINITIONS[key].schema.parse(value);
      tx.insert(settings)
        .values({ key, value: JSON.stringify(parsed) })
        .onConflictDoUpdate({
          target: settings.key,
          set: { value: JSON.stringify(parsed), updatedAt: sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))` },
        })
        .run();
    }
  });
  return getSettings();
}

/** Représentation API (camelCase). `lastSyncAt` est en lecture seule. */
export function toApiSettings(s: AppSettings) {
  return {
    hyperplanningUrl: s.hyperplanning_url,
    syncMode: s.hp_sync_mode,
    hpInviteUrl: s.hp_invite_url,
    hpFormation: s.hp_formation,
    hpGroup: s.hp_group,
    prepMinutesBeforeFirstEvent: s.prep_minutes_before_first_event,
    lastSyncAt: s.last_sync_at,
  };
}

export const settingsUpdateSchema = z
  .object({
    hyperplanningUrl: SETTING_DEFINITIONS.hyperplanning_url.schema,
    syncMode: SETTING_DEFINITIONS.hp_sync_mode.schema,
    /** `null` rétablit l'URL invité par défaut. */
    hpInviteUrl: httpUrl.nullable(),
    hpFormation: SETTING_DEFINITIONS.hp_formation.schema,
    hpGroup: SETTING_DEFINITIONS.hp_group.schema,
    prepMinutesBeforeFirstEvent: z.number().int().min(0).max(360),
  })
  .partial()
  .strict()
  .transform((v) => ({
    hyperplanning_url: v.hyperplanningUrl,
    hp_sync_mode: v.syncMode,
    hp_invite_url: v.hpInviteUrl === null ? DEFAULT_HP_INVITE_URL : v.hpInviteUrl,
    hp_formation: v.hpFormation,
    hp_group: v.hpGroup,
    prep_minutes_before_first_event: v.prepMinutesBeforeFirstEvent,
  }));
