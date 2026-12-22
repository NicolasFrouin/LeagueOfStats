ALTER TABLE `mastery` ADD `milestone` integer;--> statement-breakpoint
ALTER TABLE `mastery` ADD `grades` text;--> statement-breakpoint
ALTER TABLE `mastery` ADD `tokens` integer;--> statement-breakpoint
ALTER TABLE `participants` ADD `feats` text DEFAULT '{}' NOT NULL;