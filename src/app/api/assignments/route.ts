import { asc, eq } from "drizzle-orm";
import { assignments, db } from "@/db";
import { readJson, readQuery, requestTime, withErrors } from "@/lib/api";
import { assignmentCreateSchema, assignmentQuerySchema } from "@/lib/validation/assignments";

/** GET /api/assignments?status=pending|in_progress|submitted — triés par échéance. */
export const GET = withErrors(async (request: Request) => {
  await requestTime();
  const { status } = readQuery(request, assignmentQuerySchema);
  const rows = db
    .select()
    .from(assignments)
    .where(status ? eq(assignments.status, status) : undefined)
    .orderBy(asc(assignments.deadline), asc(assignments.id))
    .all();
  return Response.json(rows);
});

/** POST /api/assignments — `deadline` en ISO 8601 avec fuseau, stockée en UTC. */
export const POST = withErrors(async (request: Request) => {
  const input = assignmentCreateSchema.parse(await readJson(request));
  const created = db.insert(assignments).values(input).returning().get();
  return Response.json(created, { status: 201 });
});
