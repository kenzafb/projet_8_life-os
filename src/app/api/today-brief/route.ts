import { requestTime, withErrors } from "@/lib/api";
import { buildTodayBrief } from "@/lib/brief";

/** GET /api/today-brief — premier événement, réveil conseillé, blocs, devoirs urgents, rappels. */
export const GET = withErrors(async () => {
  await requestTime();
  return Response.json(buildTodayBrief());
});
