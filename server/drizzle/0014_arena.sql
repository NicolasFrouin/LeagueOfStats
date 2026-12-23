ALTER TABLE `participants` ADD `placement` integer;--> statement-breakpoint
ALTER TABLE `participants` ADD `augments` text DEFAULT '[]' NOT NULL;