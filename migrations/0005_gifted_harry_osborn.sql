CREATE TABLE `version_image` (
	`game_id` integer NOT NULL,
	`kind` text NOT NULL,
	`status` text NOT NULL,
	`source` text,
	`region` text,
	`r2_key` text,
	`rank` integer,
	`checked_at` integer NOT NULL,
	PRIMARY KEY(`game_id`, `kind`),
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `version_image_r2_key` ON `version_image` (`r2_key`);