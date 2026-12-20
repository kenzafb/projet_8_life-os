import { z } from "zod";
import { sleepDurationMinutes } from "@/lib/time";
import { calendarDate, nullableText, wallTime } from "./common";

const sleepLogFields = z.object({
  date: calendarDate,
  bedtime: wallTime,
  wakeTime: wallTime,
  qualityScore: z.number().int().min(1).max(5),
  notes: nullableText(2000),
});

/** `durationMinutes` n'est jamais fourni par le client : il est dérivé de bedtime/wakeTime. */
export const sleepLogCreateSchema = sleepLogFields
  .extend({ notes: sleepLogFields.shape.notes.default(null) })
  .strict()
  .refine((log) => log.bedtime !== log.wakeTime, {
    message: "L'heure de réveil doit différer de l'heure de coucher",
    path: ["wakeTime"],
  })
  .transform((log) => ({
    ...log,
    durationMinutes: sleepDurationMinutes(log.bedtime, log.wakeTime),
  }));

export const sleepLogUpdateSchema = sleepLogFields.partial().strict();
export const sleepLogQuerySchema = z
  .object({ from: calendarDate.optional(), to: calendarDate.optional() })
  .refine((q) => !q.from || !q.to || q.from <= q.to, { message: "`from` doit précéder `to`" });

export type SleepLogCreateInput = z.infer<typeof sleepLogCreateSchema>;
export type SleepLogUpdateInput = z.infer<typeof sleepLogUpdateSchema>;
