CREATE TABLE `game_ranks` (
	`match_id` text NOT NULL,
	`puuid` text NOT NULL,
	`ranks` text NOT NULL,
	`taken_at` integer NOT NULL,
	PRIMARY KEY(`match_id`, `puuid`)
);
