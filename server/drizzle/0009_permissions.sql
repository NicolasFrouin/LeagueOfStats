ALTER TABLE `invites` ADD `created_by` integer REFERENCES users(id) ON DELETE cascade;--> statement-breakpoint
ALTER TABLE `users` ADD `permissions` text DEFAULT '{}' NOT NULL;