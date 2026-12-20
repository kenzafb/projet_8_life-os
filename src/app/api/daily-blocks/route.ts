import { asc, eq } from "drizzle-orm";
import { dailyBlocks, db } from "@/db";
import { readJson, readQuery, requestTime, withErrors } from "@/lib/api";
import { dailyBlockCreateSchema, dailyBlockQuerySchema } from "@/lib/validation/daily-blocks";

/** GET /api/daily-blocks?date=YYYY-MM-DD — blocs triés chronologiquement. */
export const GET = withErrors(async (request: Request) => {
  await requestTime();
  const { date } = readQuery(request, dailyBlockQuerySchema);
  const rows = db
    .select()
    .from(dailyBlocks)
    .where(date ? eq(dailyBlocks.date, date) : undefined)
    .orderBy(asc(dailyBlocks.date), asc(dailyBlocks.startTime))
    .all();
  return Response.json(rows);
});

/** POST /api/daily-blocks */
export const POST = withErrors(async (request: Request) => {
  const input = dailyBlockCreateSchema.parse(await readJson(request));
  const created = db.insert(dailyBlocks).values(input).returning().get();
  return Response.json(created, { status: 201 });
});
