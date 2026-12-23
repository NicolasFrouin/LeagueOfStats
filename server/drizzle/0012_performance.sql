ALTER TABLE `participants` ADD `objective_damage` integer;--> statement-breakpoint
ALTER TABLE `participants` ADD `cc_time` integer;--> statement-breakpoint
ALTER TABLE `participants` ADD `heal_shield` integer;--> statement-breakpoint
CREATE INDEX `participants_role_idx` ON `participants` (`position`,`champion_id`);