CREATE TABLE `meta` (
	`key` text PRIMARY KEY NOT NULL,
	`value` text NOT NULL
);
--> statement-breakpoint
ALTER TABLE `participants` ADD `role_bound_item` integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE `participants` ADD `quest_role` text;--> statement-breakpoint
ALTER TABLE `participants` ADD `quest_done` integer;--> statement-breakpoint
ALTER TABLE `participants` ADD `quest_at` integer;