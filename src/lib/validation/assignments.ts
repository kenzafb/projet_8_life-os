import { z } from "zod";
import { ASSIGNMENT_STATUSES } from "@/db/schema";
import { nonEmptyText, nullableText, utcInstant } from "./common";

// Champs sans valeurs par défaut : `.partial()` ne doit rien injecter dans un PATCH.
const assignmentFields = z.object({
  courseName: nonEmptyText(120),
  title: nonEmptyText(200),
  description: nullableText(5000),
  deadline: utcInstant,
  status: z.enum(ASSIGNMENT_STATUSES),
  gradeTarget: z.number().min(0).max(20).nullable(), // note visée sur 20
});

export const assignmentCreateSchema = assignmentFields
  .extend({
    description: assignmentFields.shape.description.default(null),
    status: assignmentFields.shape.status.default("pending"),
    gradeTarget: assignmentFields.shape.gradeTarget.default(null),
  })
  .strict();
export const assignmentUpdateSchema = assignmentFields.partial().strict();
export const assignmentQuerySchema = z.object({
  status: z.enum(ASSIGNMENT_STATUSES).optional(),
});

export type AssignmentCreateInput = z.infer<typeof assignmentCreateSchema>;
export type AssignmentUpdateInput = z.infer<typeof assignmentUpdateSchema>;
