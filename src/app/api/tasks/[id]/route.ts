import { eq } from "drizzle-orm";
import { db, tasks } from "@/db";
import { notFound, readId, readJson, requestTime, withErrors, type IdRouteContext } from "@/lib/api";
import { taskCreateSchema, taskUpdateSchema } from "@/lib/validation/tasks";

function findTask(id: number) {
  const task = db.select().from(tasks).where(eq(tasks.id, id)).get();
  if (!task) throw notFound("Tâche");
  return task;
}

/** GET /api/tasks/:id */
export const GET = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  await requestTime();
  return Response.json(findTask(await readId(ctx)));
});

/** PATCH /api/tasks/:id — mise à jour partielle, revalidée sur l'objet fusionné. */
export const PATCH = withErrors(async (request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const patch = taskUpdateSchema.parse(await readJson(request));
  const { id: _id, createdAt: _createdAt, ...current } = findTask(id);
  const next = taskCreateSchema.parse({ ...current, ...patch });
  const updated = db.update(tasks).set(next).where(eq(tasks.id, id)).returning().get();
  return Response.json(updated);
});

/** DELETE /api/tasks/:id — les blocs liés conservent leur place (linked_task_id passe à NULL). */
export const DELETE = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const deleted = db.delete(tasks).where(eq(tasks.id, id)).returning({ id: tasks.id }).get();
  if (!deleted) throw notFound("Tâche");
  return new Response(null, { status: 204 });
});
