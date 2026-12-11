CREATE TABLE `accounts` (
	`puuid` text PRIMARY KEY NOT NULL,
	`game_name` text NOT NULL,
	`tag_line` text NOT NULL,
	`platform` text NOT NULL,
	`profile_icon_id` integer DEFAULT 0 NOT NULL,
	`summoner_level` integer DEFAULT 0 NOT NULL,
	`color_slot` integer NOT NULL,
	`added_at` integer NOT NULL,
	`last_sync_at` integer,
	`backfill_cursor` integer DEFAULT 0 NOT NULL,
	`backfill_done` integer DEFAULT false NOT NULL,
	`last_rank_at` integer,
	`last_mastery_at` integer,
	`last_error` text
);
--> statement-breakpoint
CREATE TABLE `kill_events` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`match_id` text NOT NULL,
	`t` integer NOT NULL,
	`killer` integer NOT NULL,
	`victim` integer NOT NULL,
	`assists` text NOT NULL,
	`x` integer NOT NULL,
	`y` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `kill_events_match_idx` ON `kill_events` (`match_id`);--> statement-breakpoint
CREATE TABLE `mastery` (
	`puuid` text NOT NULL,
	`champion_id` integer NOT NULL,
	`level` integer NOT NULL,
	`points` integer NOT NULL,
	`last_play_time` integer NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`puuid`, `champion_id`)
);
--> statement-breakpoint
CREATE TABLE `mastery_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`puuid` text NOT NULL,
	`champion_id` integer NOT NULL,
	`level` integer NOT NULL,
	`points` integer NOT NULL,
	`taken_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `mastery_snapshots_idx` ON `mastery_snapshots` (`puuid`,`champion_id`,`taken_at`);--> statement-breakpoint
CREATE TABLE `match_queue` (
	`match_id` text PRIMARY KEY NOT NULL,
	`discovered_by` text NOT NULL,
	`priority` integer NOT NULL,
	`status` text NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`discovered_at` integer NOT NULL,
	`last_error` text
);
--> statement-breakpoint
CREATE INDEX `match_queue_status_idx` ON `match_queue` (`status`,`priority`);--> statement-breakpoint
CREATE TABLE `matches` (
	`match_id` text PRIMARY KEY NOT NULL,
	`platform_id` text NOT NULL,
	`queue_id` integer NOT NULL,
	`game_mode` text NOT NULL,
	`map_id` integer NOT NULL,
	`game_version` text NOT NULL,
	`patch` text NOT NULL,
	`game_start` integer NOT NULL,
	`game_duration` integer NOT NULL,
	`is_remake` integer NOT NULL,
	`raw` blob NOT NULL,
	`timeline_raw` blob,
	`fetched_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `matches_start_idx` ON `matches` (`game_start`);--> statement-breakpoint
CREATE INDEX `matches_queue_idx` ON `matches` (`queue_id`);--> statement-breakpoint
CREATE TABLE `participants` (
	`match_id` text NOT NULL,
	`participant_id` integer NOT NULL,
	`puuid` text NOT NULL,
	`game_name` text NOT NULL,
	`tag_line` text NOT NULL,
	`team_id` integer NOT NULL,
	`win` integer NOT NULL,
	`champion_id` integer NOT NULL,
	`champ_level` integer NOT NULL,
	`position` text NOT NULL,
	`kills` integer NOT NULL,
	`deaths` integer NOT NULL,
	`assists` integer NOT NULL,
	`cs` integer NOT NULL,
	`gold` integer NOT NULL,
	`damage` integer NOT NULL,
	`damage_taken` integer NOT NULL,
	`vision` integer NOT NULL,
	`wards_placed` integer NOT NULL,
	`wards_killed` integer NOT NULL,
	`control_wards` integer NOT NULL,
	`kp` real NOT NULL,
	`damage_share` real NOT NULL,
	`largest_multi_kill` integer NOT NULL,
	`penta_kills` integer NOT NULL,
	`solo_kills` integer NOT NULL,
	`time_dead` integer NOT NULL,
	`first_blood` integer NOT NULL,
	`items` text NOT NULL,
	`spell1` integer NOT NULL,
	`spell2` integer NOT NULL,
	`keystone` integer NOT NULL,
	`primary_style` integer NOT NULL,
	`sub_style` integer NOT NULL,
	`runes` text NOT NULL,
	`opponent_participant_id` integer,
	`gold10` integer,
	`cs10` integer,
	`xp10` integer,
	`gold15` integer,
	PRIMARY KEY(`match_id`, `participant_id`)
);
--> statement-breakpoint
CREATE INDEX `participants_puuid_idx` ON `participants` (`puuid`);--> statement-breakpoint
CREATE TABLE `rank_snapshots` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`puuid` text NOT NULL,
	`queue_type` text NOT NULL,
	`tier` text NOT NULL,
	`division` text NOT NULL,
	`lp` integer NOT NULL,
	`wins` integer NOT NULL,
	`losses` integer NOT NULL,
	`hot_streak` integer NOT NULL,
	`value` integer NOT NULL,
	`taken_at` integer NOT NULL,
	`last_match_id` text
);
--> statement-breakpoint
CREATE INDEX `rank_snapshots_puuid_idx` ON `rank_snapshots` (`puuid`,`queue_type`,`taken_at`);--> statement-breakpoint
CREATE TABLE `teams` (
	`match_id` text NOT NULL,
	`team_id` integer NOT NULL,
	`win` integer NOT NULL,
	`bans` text NOT NULL,
	`baron` integer NOT NULL,
	`dragon` integer NOT NULL,
	`rift_herald` integer NOT NULL,
	`horde` integer NOT NULL,
	`atakhan` integer NOT NULL,
	`tower` integer NOT NULL,
	`inhibitor` integer NOT NULL,
	`champion` integer NOT NULL,
	PRIMARY KEY(`match_id`, `team_id`)
);
