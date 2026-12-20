CREATE TABLE `follow_requests` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` integer NOT NULL,
	`riot_id` text NOT NULL,
	`platform` text NOT NULL,
	`message` text DEFAULT '' NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`created_at` integer NOT NULL,
	`decided_at` integer,
	FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `follow_requests_user_idx` ON `follow_requests` (`user_id`);--> statement-breakpoint
ALTER TABLE `accounts` ADD `color` text DEFAULT 's1' NOT NULL;--> statement-breakpoint
ALTER TABLE `accounts` ADD `color_locked` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `accounts` ADD `note` text DEFAULT '' NOT NULL;--> statement-breakpoint
-- Each account keeps the palette color its slot gave it (slots 9 and 10 drew the first two colors, dashed).
UPDATE `accounts` SET `color` = 's' || (((`color_slot` - 1) % 8) + 1);