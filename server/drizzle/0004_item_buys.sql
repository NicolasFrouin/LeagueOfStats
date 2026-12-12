CREATE TABLE `item_buys` (
	`match_id` text NOT NULL,
	`participant_id` integer NOT NULL,
	`item_id` integer NOT NULL,
	`t` integer NOT NULL,
	`sold` integer DEFAULT false NOT NULL
);
--> statement-breakpoint
CREATE INDEX `item_buys_match_idx` ON `item_buys` (`match_id`,`participant_id`);