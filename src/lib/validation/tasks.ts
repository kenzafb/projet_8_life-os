import { z } from "zod";
import { TASK_PRIORITIES, TASK_STATUSES } from "@/db/schema";
import { calendarDate, nonEmptyText } from "./common";

// Champs sans valeurs par défaut : `.partial()` ne doit rien injecter dans un PATCH.
const taskFields = z.object({
  title: nonEmptyText(200),
  status: z.enum(TASK_STATUSES),
  priority: z.enum(TASK_PRIORITIES),
  dueDate: calendarDate.nullable(),
  estimatedMinutes: z.number().int().positive().max(24 * 60).nullable(),
});

export const taskCreateSchema = taskFields
  .extend({
    status: taskFields.shape.status.default("todo"),
    priority: taskFields.shape.priority.default("medium"),
    dueDate: taskFields.shape.dueDate.default(null),
    estimatedMinutes: taskFields.shape.estimatedMinutes.default(null),
  })
  .strict();
export const taskUpdateSchema = taskFields.partial().strict();
export const taskQuerySchema = z.object({
  status: z.enum(TASK_STATUSES).optional(),
});

export type TaskCreateInput = z.infer<typeof taskCreateSchema>;
export type TaskUpdateInput = z.infer<typeof taskUpdateSchema>;
