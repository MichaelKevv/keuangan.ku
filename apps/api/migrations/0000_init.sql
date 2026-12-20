CREATE TABLE `records` (
	`user_id` text NOT NULL,
	`entity` text NOT NULL,
	`id` text NOT NULL,
	`payload` text NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	`seq` integer NOT NULL,
	PRIMARY KEY(`user_id`, `entity`, `id`)
);
--> statement-breakpoint
CREATE INDEX `records_user_seq_idx` ON `records` (`user_id`,`seq`);--> statement-breakpoint
CREATE TABLE `user_seq` (
	`user_id` text PRIMARY KEY NOT NULL,
	`seq` integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE TABLE `users` (
	`id` text PRIMARY KEY NOT NULL,
	`email` text NOT NULL,
	`created_at` integer NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX `users_email_unique` ON `users` (`email`);