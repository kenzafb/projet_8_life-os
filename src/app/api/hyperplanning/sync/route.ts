import { z } from "zod";
import { HttpError, withErrors } from "@/lib/api";
import { syncHyperplanning } from "@/lib/hyperplanning";
import { getSetting, icsUrl, setSettings } from "@/lib/settings";

const syncBodySchema = z
  .object({
    /** URL à tester à la place de celle enregistrée. */
    url: icsUrl.optional(),
    /** Enregistre `url` comme URL Hyperplanning si la synchro réussit. */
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
 * POST /api/hyperplanning/sync — corps facultatif `{ url?, save? }`.
 * Télécharge le flux .ics et met à jour les cours à venir dans `daily_blocks`.
 */
export const POST = withErrors(async (request: Request) => {
  const body = syncBodySchema.parse(await readOptionalJson(request));
  const url = body.url ?? getSetting("hyperplanning_url");
  if (!url) {
    throw new HttpError(400, "Aucune URL Hyperplanning : enregistrez-la via PATCH /api/settings ou passez `url`");
  }
  const report = await syncHyperplanning(url);
  if (body.url && body.save) setSettings({ hyperplanning_url: body.url });
  return Response.json({ source: body.url ? "body" : "settings", ...report });
});
