import { eq } from "drizzle-orm";
import { db, sleepLogs } from "@/db";
import { notFound, readId, readJson, requestTime, withErrors, type IdRouteContext } from "@/lib/api";
import { sleepLogCreateSchema, sleepLogUpdateSchema } from "@/lib/validation/sleep-logs";

function findSleepLog(id: number) {
  const log = db.select().from(sleepLogs).where(eq(sleepLogs.id, id)).get();
  if (!log) throw notFound("Nuit");
  return log;
}

/** GET /api/sleep-logs/:id */
export const GET = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  await requestTime();
  return Response.json(findSleepLog(await readId(ctx)));
});

/** PATCH /api/sleep-logs/:id — la durée est recalculée à partir des heures fusionnées. */
export const PATCH = withErrors(async (request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const patch = sleepLogUpdateSchema.parse(await readJson(request));
  const { id: _id, durationMinutes: _duration, ...current } = findSleepLog(id);
  const next = sleepLogCreateSchema.parse({ ...current, ...patch });
  const updated = db.update(sleepLogs).set(next).where(eq(sleepLogs.id, id)).returning().get();
  return Response.json(updated);
});

/** DELETE /api/sleep-logs/:id */
export const DELETE = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const deleted = db.delete(sleepLogs).where(eq(sleepLogs.id, id)).returning({ id: sleepLogs.id }).get();
  if (!deleted) throw notFound("Nuit");
  return new Response(null, { status: 204 });
});
