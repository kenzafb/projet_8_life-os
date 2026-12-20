import { eq } from "drizzle-orm";
import { dailyBlocks, db } from "@/db";
import { notFound, readId, readJson, requestTime, withErrors, type IdRouteContext } from "@/lib/api";
import { dailyBlockCreateSchema, dailyBlockUpdateSchema } from "@/lib/validation/daily-blocks";

function findBlock(id: number) {
  const block = db.select().from(dailyBlocks).where(eq(dailyBlocks.id, id)).get();
  if (!block) throw notFound("Bloc");
  return block;
}

/** GET /api/daily-blocks/:id */
export const GET = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  await requestTime();
  return Response.json(findBlock(await readId(ctx)));
});

/**
 * PATCH /api/daily-blocks/:id — l'ordre start/end est revérifié sur l'objet fusionné.
 * Sur un cours importé, date/horaires/titre/salle seront réécrits à la prochaine synchro.
 */
export const PATCH = withErrors(async (request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const patch = dailyBlockUpdateSchema.parse(await readJson(request));
  const { id: _id, externalUid: _externalUid, ...current } = findBlock(id);
  const next = dailyBlockCreateSchema.parse({ ...current, ...patch });
  const updated = db.update(dailyBlocks).set(next).where(eq(dailyBlocks.id, id)).returning().get();
  return Response.json(updated);
});

/** DELETE /api/daily-blocks/:id */
export const DELETE = withErrors(async (_request: Request, ctx: IdRouteContext) => {
  const id = await readId(ctx);
  const deleted = db.delete(dailyBlocks).where(eq(dailyBlocks.id, id)).returning({ id: dailyBlocks.id }).get();
  if (!deleted) throw notFound("Bloc");
  return new Response(null, { status: 204 });
});
