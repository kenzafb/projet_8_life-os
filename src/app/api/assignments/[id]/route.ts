import { eq } from "drizzle-orm";
import { assignments, db } from "@/db";
import { notFound, readId, readJson, requestTime, withErrors, type IdRouteContext } from "@/lib/api";
import { assignmentCreateSchema, assignmentUpdateSchema } from "@/lib/validation/assignments";

function findAssignment(id: number) {
  const assignment = db.select().from(assignments).where(eq(assignments.id, id)).get();
  if (!assignment) throw notFound("Devoir");
  return assignment;
}

/** GET /api/assignments/:id */
export const GET = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  await requestTime();
  return Response.json(findAssignment(await readId(ctx)));
});

/** PATCH /api/assignments/:id */
export const PATCH = withErrors(async (request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const patch = assignmentUpdateSchema.parse(await readJson(request));
  const { id: _id, ...current } = findAssignment(id);
  const next = assignmentCreateSchema.parse({ ...current, ...patch });
  const updated = db.update(assignments).set(next).where(eq(assignments.id, id)).returning().get();
  return Response.json(updated);
});

/** DELETE /api/assignments/:id */
export const DELETE = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const deleted = db.delete(assignments).where(eq(assignments.id, id)).returning({ id: assignments.id }).get();
  if (!deleted) throw notFound("Devoir");
  return new Response(null, { status: 204 });
});
