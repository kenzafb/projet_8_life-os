CREATE TABLE `settings` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL,
	`updated_at` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
);
--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_daily_blocks` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`date` text NOT NULL,
	`start_time` text NOT NULL,
	`end_time` text NOT NULL,
	`title` text NOT NULL,
	`category` text NOT NULL,
	`linked_task_id` integer,
	`completed` integer DEFAULT false NOT NULL,
	`location` text,
	`external_uid` text,
	`reminder_minutes_before` integer,
	FOREIGN KEY (`linked_task_id`) REFERENCES `tasks`(`id`) ON UPDATE no action ON DELETE set null,
	CONSTRAINT "daily_blocks_category_check" CHECK("__new_daily_blocks"."category" IN ('course', 'appointment', 'study', 'task', 'rest', 'routine')),
	CONSTRAINT "daily_blocks_time_order_check" CHECK("__new_daily_blocks"."end_time" > "__new_daily_blocks"."start_time"),
	CONSTRAINT "daily_blocks_reminder_check" CHECK("__new_daily_blocks"."reminder_minutes_before" IS NULL OR ("__new_daily_blocks"."reminder_minutes_before" > 0 AND "__new_daily_blocks"."reminder_minutes_before" <= 1440))
);
--> statement-breakpoint
INSERT INTO `__new_daily_blocks`("id", "date", "start_time", "end_time", "title", "category", "linked_task_id", "completed") SELECT "id", "date", "start_time", "end_time", "title", "category", "linked_task_id", "completed" FROM `daily_blocks`;--> statement-breakpoint
DROP TABLE `daily_blocks`;--> statement-breakpoint
ALTER TABLE `__new_daily_blocks` RENAME TO `daily_blocks`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `daily_blocks_external_uid_unique` ON `daily_blocks` (`external_uid`);--> statement-breakpoint
CREATE INDEX `daily_blocks_date_idx` ON `daily_blocks` (`date`,`start_time`);