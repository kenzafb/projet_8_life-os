import { z } from "zod";
import { BLOCK_CATEGORIES } from "@/db/schema";
import { timeToMinutes } from "@/lib/time";
import { calendarDate, nonEmptyText, nullableText, wallTime } from "./common";

// Champs sans valeurs par défaut : `.partial()` ne doit rien injecter dans un PATCH.
const dailyBlockFields = z.object({
  date: calendarDate,
  startTime: wallTime,
  endTime: wallTime,
  title: nonEmptyText(200),
  category: z.enum(BLOCK_CATEGORIES),
  linkedTaskId: z.number().int().positive().nullable(),
  completed: z.boolean(),
  location: nullableText(200),
  reminderMinutesBefore: z.number().int().positive().max(24 * 60).nullable(),
});
// `externalUid` est géré uniquement par la synchronisation Hyperplanning : pas exposé en écriture.

/** Un bloc ne traverse pas minuit : il se termine strictement après son début, le même jour. */
export const dailyBlockCreateSchema = dailyBlockFields
  .extend({
    linkedTaskId: dailyBlockFields.shape.linkedTaskId.default(null),
    completed: dailyBlockFields.shape.completed.default(false),
    location: dailyBlockFields.shape.location.default(null),
    reminderMinutesBefore: dailyBlockFields.shape.reminderMinutesBefore.default(null),
  })
  .strict()
  .refine((b) => timeToMinutes(b.endTime) > timeToMinutes(b.startTime), {
    message: "endTime doit être après startTime (un bloc ne traverse pas minuit)",
    path: ["endTime"],
  });

export const dailyBlockUpdateSchema = dailyBlockFields.partial().strict();
export const dailyBlockQuerySchema = z.object({ date: calendarDate.optional() });

export type DailyBlockCreateInput = z.infer<typeof dailyBlockCreateSchema>;
export type DailyBlockUpdateInput = z.infer<typeof dailyBlockUpdateSchema>;
