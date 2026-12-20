import { and, desc, gte, lte } from "drizzle-orm";
import { db, sleepLogs } from "@/db";
import { readJson, readQuery, requestTime, withErrors } from "@/lib/api";
import { sleepLogCreateSchema, sleepLogQuerySchema } from "@/lib/validation/sleep-logs";

/** GET /api/sleep-logs?from=YYYY-MM-DD&to=YYYY-MM-DD — nuits les plus récentes d'abord. */
export const GET = withErrors(async (request: Request) => {
  await requestTime();
  const { from, to } = readQuery(request, sleepLogQuerySchema);
  const rows = db
    .select()
    .from(sleepLogs)
    .where(and(from ? gte(sleepLogs.date, from) : undefined, to ? lte(sleepLogs.date, to) : undefined))
    .orderBy(desc(sleepLogs.date))
    .all();
  return Response.json(rows);
});

/** POST /api/sleep-logs — une seule entrée par nuit ; `durationMinutes` est calculée. */
export const POST = withErrors(async (request: Request) => {
  const input = sleepLogCreateSchema.parse(await readJson(request));
  const created = db.insert(sleepLogs).values(input).returning().get();
  return Response.json(created, { status: 201 });
});
