import { z } from "zod";
import { HttpError, withErrors } from "@/lib/api";
import { syncHyperplanning } from "@/lib/hyperplanning";
import { syncHyperplanningScrape } from "@/lib/hyperplanning-scraper";
import { getSettings, hpLabel, httpUrl, icsUrl, setSettings, SYNC_MODES } from "@/lib/settings";

const syncBodySchema = z
  .object({
    /** Source à utiliser ; par défaut celle enregistrée (`syncMode`). */
    mode: z.enum(SYNC_MODES).optional(),
    /** Mode `ics` : URL à tester à la place de celle enregistrée. */
    url: icsUrl.optional(),
    /** Mode `scrape` : valeurs à tester à la place de celles enregistrées. */
    inviteUrl: httpUrl.optional(),
    formation: hpLabel.optional(),
    group: hpLabel.optional(),
    /** Enregistre le mode et les valeurs fournies si la synchro réussit. */
    save: z.boolean().default(false),
  })
  .strict();

async function readOptionalJson(request: Request): Promise<unknown> {
  const text = await request.text();
  if (text.trim() === "") return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new HttpError(400, "Corps JSON invalide");
  }
}

/**
 * POST /api/hyperplanning/sync — corps facultatif
 * `{ mode?: "ics" | "scrape", url?, inviteUrl?, formation?, group?, save? }`.
 * Met à jour les cours à venir dans `daily_blocks` depuis le flux .ics ou l'espace invités.
 */
export const POST = withErrors(async (request: Request) => {
  const body = syncBodySchema.parse(await readOptionalJson(request));
  const settings = getSettings();
  const mode = body.mode ?? settings.hp_sync_mode;

  if (mode === "ics") {
    if (body.inviteUrl || body.formation || body.group) {
      throw new HttpError(400, "`inviteUrl`, `formation` et `group` ne s'utilisent qu'avec `mode: \"scrape\"`");
    }
    const url = body.url ?? settings.hyperplanning_url;
    if (!url) {
      throw new HttpError(400, "Aucune URL Hyperplanning : enregistrez-la via PATCH /api/settings ou passez `url`");
    }
    const report = await syncHyperplanning(url);
    if (body.save) setSettings({ hp_sync_mode: "ics", ...(body.url ? { hyperplanning_url: body.url } : {}) });
    return Response.json({ mode, source: body.url ? "body" : "settings", ...report });
  }

  if (body.url) throw new HttpError(400, "`url` ne s'utilise qu'avec `mode: \"ics\"`");
  const inviteUrl = body.inviteUrl ?? settings.hp_invite_url;
  const formation = body.formation ?? settings.hp_formation;
  const group = body.group ?? settings.hp_group;
  if (!formation || !group) {
    throw new HttpError(400, "Formation et groupe Hyperplanning requis (Réglages ou `formation` / `group`)");
  }
  const report = await syncHyperplanningScrape({ inviteUrl, formation, group });
  if (body.save) {
    setSettings({ hp_sync_mode: "scrape", hp_invite_url: inviteUrl, hp_formation: formation, hp_group: group });
  }
  const source = body.formation || body.group || body.inviteUrl ? "body" : "settings";
  return Response.json({ mode, source, ...report });
});
