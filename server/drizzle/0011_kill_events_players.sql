DROP INDEX `kill_events_match_idx`;--> statement-breakpoint
CREATE INDEX `kill_events_players_idx` ON `kill_events` (`match_id`,`killer`,`victim`,`t`,`x`,`y`);