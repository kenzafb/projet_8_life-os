import { asc, eq, sql } from "drizzle-orm";
import { db, tasks } from "@/db";
import { readJson, readQuery, requestTime, withErrors } from "@/lib/api";
import { taskCreateSchema, taskQuerySchema } from "@/lib/validation/tasks";

/** GET /api/tasks?status=todo|doing|done */
export const GET = withErrors(async (request: Request) => {
  await requestTime();
  const { status } = readQuery(request, taskQuerySchema);
  const rows = db
    .select()
    .from(tasks)
    .where(status ? eq(tasks.status, status) : undefined)
    // Échéances proches d'abord, tâches sans échéance en dernier.
    .orderBy(sql`${tasks.dueDate} IS NULL`, asc(tasks.dueDate), asc(tasks.id))
    .all();
  return Response.json(rows);
});

/** POST /api/tasks */
export const POST = withErrors(async (request: Request) => {
  const input = taskCreateSchema.parse(await readJson(request));
  const created = db.insert(tasks).values(input).returning().get();
  return Response.json(created, { status: 201 });
});
