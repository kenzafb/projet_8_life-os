import { readJson, requestTime, withErrors } from "@/lib/api";
import { getSettings, setSettings, settingsUpdateSchema, toApiSettings } from "@/lib/settings";

/** GET /api/settings */
export const GET = withErrors(async () => {
  await requestTime();
  return Response.json(toApiSettings(getSettings()));
});

/** PATCH /api/settings — `{ hyperplanningUrl?, prepMinutesBeforeFirstEvent? }` (`lastSyncAt` en lecture seule). */
export const PATCH = withErrors(async (request: Request) => {
  const input = settingsUpdateSchema.parse(await readJson(request));
  return Response.json(toApiSettings(setSettings(input)));
});
