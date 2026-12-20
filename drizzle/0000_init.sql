CREATE TABLE `assignments` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`course_name` text NOT NULL,
	`title` text NOT NULL,
	`description` text,
	`deadline` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`grade_target` real,
	CONSTRAINT "assignments_status_check" CHECK("assignments"."status" IN ('pending', 'in_progress', 'submitted')),
	CONSTRAINT "assignments_grade_target_check" CHECK("assignments"."grade_target" IS NULL OR ("assignments"."grade_target" >= 0 AND "assignments"."grade_target" <= 20))
);
--> statement-breakpoint
CREATE INDEX `assignments_deadline_idx` ON `assignments` (`deadline`);--> statement-breakpoint
CREATE TABLE `daily_blocks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`linked_task_id` integer,
	`completed` integer DEFAULT false NOT NULL,
	FOREIGN KEY (`linked_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "daily_blocks_category_check" CHECK("daily_blocks"."category" IN ('study', 'task', 'rest', 'routine')),
	CONSTRAINT "daily_blocks_time_order_check" CHECK("daily_blocks"."end_time" > "daily_blocks"."start_time")
);
--> statement-breakpoint
CREATE INDEX `daily_blocks_date_idx` ON `daily_blocks` (`date`,`start_time`);--> statement-breakpoint
CREATE TABLE `sleep_logs` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`bedtime` text NOT NULL,
	`wake_time` text NOT NULL,
	`duration_minutes` integer NOT NULL,
	`quality_score` integer NOT NULL,
	`notes` text,
	CONSTRAINT "sleep_logs_quality_check" CHECK("sleep_logs"."quality_score" BETWEEN 1 AND 5),
	CONSTRAINT "sleep_logs_duration_check" CHECK("sleep_logs"."duration_minutes" > 0 AND "sleep_logs"."duration_minutes" <= 1440)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `sleep_logs_date_unique` ON `sleep_logs` (`date`);--> statement-breakpoint
CREATE TABLE `tasks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`title` text NOT NULL,
	`status` text DEFAULT 'todo' NOT NULL,
	`priority` text DEFAULT 'medium' NOT NULL,
	`due_date` text,
	`estimated_minutes` integer,
	`created_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
	CONSTRAINT "tasks_status_check" CHECK("tasks"."status" IN ('todo', 'doing', 'done')),
	CONSTRAINT "tasks_priority_check" CHECK("tasks"."priority" IN ('low', 'medium', 'high')),
	CONSTRAINT "tasks_estimated_minutes_check" CHECK("tasks"."estimated_minutes" IS NULL OR "tasks"."estimated_minutes" > 0)
);
--> statement-breakpoint
CREATE INDEX `tasks_status_idx` ON `tasks` (`status`);--> statement-breakpoint
CREATE INDEX `tasks_due_date_idx` ON `tasks` (`due_date`);