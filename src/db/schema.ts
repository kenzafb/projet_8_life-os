import { sql } from "drizzle-orm";
import { check, index, integer, real, sqliteTable, text } from "drizzle-orm/sqlite-core";

// Les conventions de format (dates, heures, fuseaux) sont documentées dans src/lib/time.ts.

export const TASK_STATUSES = ["todo", "doing", "done"] as const;
export const TASK_PRIORITIES = ["low", "medium", "high"] as const;
export const ASSIGNMENT_STATUSES = ["pending", "in_progress", "submitted"] as const;
/** `course` : cours importés d'Hyperplanning ; `appointment` : rendez-vous perso. */
export const BLOCK_CATEGORIES = ["course", "appointment", "study", "task", "rest", "routine"] as const;

const inList = (values: readonly string[]) => sql.raw(values.map((v) => `'${v}'`).join(", "));

export const tasks = sqliteTable(
  "tasks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    title: text("title").notNull(),
    status: text("status", { enum: TASK_STATUSES }).notNull().default("todo"),
    priority: text("priority", { enum: TASK_PRIORITIES }).notNull().default("medium"),
    dueDate: text("due_date"), // YYYY-MM-DD
    estimatedMinutes: integer("estimated_minutes"),
    createdAt: text("created_at")
      .notNull()
      .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`), // ISO UTC
  },
  (t) => [
    check("tasks_status_check", sql`${t.status} IN (${inList(TASK_STATUSES)})`),
    check("tasks_priority_check", sql`${t.priority} IN (${inList(TASK_PRIORITIES)})`),
    check("tasks_estimated_minutes_check", sql`${t.estimatedMinutes} IS NULL OR ${t.estimatedMinutes} > 0`),
    index("tasks_status_idx").on(t.status),
    index("tasks_due_date_idx").on(t.dueDate),
  ],
);

export const assignments = sqliteTable(
  "assignments",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    courseName: text("course_name").notNull(),
    title: text("title").notNull(),
    description: text("description"),
    deadline: text("deadline").notNull(), // ISO UTC
    status: text("status", { enum: ASSIGNMENT_STATUSES }).notNull().default("pending"),
    gradeTarget: real("grade_target"), // note visée sur 20
  },
  (t) => [
    check("assignments_status_check", sql`${t.status} IN (${inList(ASSIGNMENT_STATUSES)})`),
    check(
      "assignments_grade_target_check",
      sql`${t.gradeTarget} IS NULL OR (${t.gradeTarget} >= 0 AND ${t.gradeTarget} <= 20)`,
    ),
    index("assignments_deadline_idx").on(t.deadline),
  ],
);

export const sleepLogs = sqliteTable(
  "sleep_logs",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull().unique(), // YYYY-MM-DD : jour du coucher ("nuit du X")
    bedtime: text("bedtime").notNull(), // HH:MM
    wakeTime: text("wake_time").notNull(), // HH:MM
    durationMinutes: integer("duration_minutes").notNull(), // calculée côté serveur
    qualityScore: integer("quality_score").notNull(),
    notes: text("notes"),
  },
  (t) => [
    check("sleep_logs_quality_check", sql`${t.qualityScore} BETWEEN 1 AND 5`),
    check("sleep_logs_duration_check", sql`${t.durationMinutes} > 0 AND ${t.durationMinutes} <= 1440`),
  ],
);

export const dailyBlocks = sqliteTable(
  "daily_blocks",
  {
    id: integer("id").primaryKey({ autoIncrement: true }),
    date: text("date").notNull(), // YYYY-MM-DD
    startTime: text("start_time").notNull(), // HH:MM
    endTime: text("end_time").notNull(), // HH:MM, strictement après start_time
    title: text("title").notNull(),
    category: text("category", { enum: BLOCK_CATEGORIES }).notNull(),
    linkedTaskId: integer("linked_task_id").references(() => tasks.id, { onDelete: "set null" }),
    completed: integer("completed", { mode: "boolean" }).notNull().default(false),
    location: text("location"), // salle / lieu
    externalUid: text("external_uid").unique(), // UID iCal (sync Hyperplanning), NULL pour les blocs saisis à la main
    reminderMinutesBefore: integer("reminder_minutes_before"), // rappel N minutes avant start_time
  },
  (t) => [
    check("daily_blocks_category_check", sql`${t.category} IN (${inList(BLOCK_CATEGORIES)})`),
    check("daily_blocks_time_order_check", sql`${t.endTime} > ${t.startTime}`),
    check(
      "daily_blocks_reminder_check",
      sql`${t.reminderMinutesBefore} IS NULL OR (${t.reminderMinutesBefore} > 0 AND ${t.reminderMinutesBefore} <= 1440)`,
    ),
    index("daily_blocks_date_idx").on(t.date, t.startTime),
  ],
);

/** Paramètres clé/valeur (valeurs texte, typées et validées dans src/lib/settings.ts). */
export const settings = sqliteTable("settings", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  updatedAt: text("updated_at")
    .notNull()
    .default(sql`(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))`), // ISO UTC
});

export type Task = typeof tasks.$inferSelect;
export type NewTask = typeof tasks.$inferInsert;
export type Assignment = typeof assignments.$inferSelect;
export type NewAssignment = typeof assignments.$inferInsert;
export type SleepLog = typeof sleepLogs.$inferSelect;
export type NewSleepLog = typeof sleepLogs.$inferInsert;
export type DailyBlock = typeof dailyBlocks.$inferSelect;
export type NewDailyBlock = typeof dailyBlocks.$inferInsert;
export type Setting = typeof settings.$inferSelect;
