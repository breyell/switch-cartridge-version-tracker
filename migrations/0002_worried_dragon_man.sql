CREATE TABLE `cart_revision` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game_id` integer NOT NULL,
	`region` text,
	`revision_number` integer,
	`revision_extra` text DEFAULT '' NOT NULL,
	`version_on_cart` text DEFAULT '' NOT NULL,
	`download_available_raw` text DEFAULT '' NOT NULL,
	`download_size` text DEFAULT '' NOT NULL,
	`complete_on_cart` integer DEFAULT false NOT NULL,
	`cart_code` text DEFAULT '' NOT NULL,
	`comments` text DEFAULT '' NOT NULL,
	`last_checked_raw` text DEFAULT '' NOT NULL,
	`source_gid` text NOT NULL,
	`is_current` integer NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `cart_revision_game_region` ON `cart_revision` (`game_id`,`region`);--> statement-breakpoint
CREATE TABLE `change_event` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`sync_run_id` integer NOT NULL,
	`game_id` integer NOT NULL,
	`region` text NOT NULL,
	`kind` text NOT NULL,
	`revision_number` integer,
	`complete_on_cart` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`sync_run_id`) REFERENCES `sync_run`(`id`) ON UPDATE no action ON DELETE no action,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `change_event_created` ON `change_event` (`created_at`);--> statement-breakpoint
CREATE INDEX `change_event_game` ON `change_event` (`game_id`);--> statement-breakpoint
CREATE TABLE `game` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`platform` text NOT NULL,
	`party` text NOT NULL,
	`name_key` text NOT NULL,
	`display_name` text NOT NULL,
	`first_seen_at` integer NOT NULL,
	`last_seen_at` integer NOT NULL,
	`missing_since` integer
);
--> statement-breakpoint
CREATE UNIQUE INDEX `game_platform_name_key` ON `game` (`platform`,`name_key`);--> statement-breakpoint
CREATE TABLE `game_note` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`game_id` integer NOT NULL,
	`kind` text NOT NULL,
	`data_json` text NOT NULL,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `game_note_game` ON `game_note` (`game_id`);--> statement-breakpoint
CREATE TABLE `notification_pref` (
	`user_id` text PRIMARY KEY NOT NULL,
	`email_enabled` integer DEFAULT true NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `notification_sent` (
	`user_id` text NOT NULL,
	`change_event_id` integer NOT NULL,
	`channel` text NOT NULL,
	`sent_at` integer NOT NULL,
	PRIMARY KEY(`user_id`, `change_event_id`, `channel`),
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`change_event_id`) REFERENCES `change_event`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `owned_cart` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`region` text NOT NULL,
	`revision_number` integer,
	`revision_extra` text DEFAULT '' NOT NULL,
	`is_key_card` integer DEFAULT false NOT NULL,
	`note` text DEFAULT '' NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE INDEX `owned_cart_user` ON `owned_cart` (`user_id`);--> statement-breakpoint
CREATE INDEX `owned_cart_game` ON `owned_cart` (`game_id`);--> statement-breakpoint
CREATE TABLE `revision_high_water` (
	`game_id` integer NOT NULL,
	`region` text NOT NULL,
	`max_revision_number` integer,
	PRIMARY KEY(`game_id`, `region`),
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE TABLE `watch` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`user_id` text NOT NULL,
	`game_id` integer NOT NULL,
	`region` text NOT NULL,
	`complete_only` integer DEFAULT false NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`game_id`) REFERENCES `game`(`id`) ON UPDATE no action ON DELETE no action
);
--> statement-breakpoint
CREATE UNIQUE INDEX `watch_user_game_region` ON `watch` (`user_id`,`game_id`,`region`);