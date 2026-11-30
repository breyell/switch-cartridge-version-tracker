ALTER TABLE `cart_revision` ADD `is_key_card` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `game` ADD `family_key` text DEFAULT '' NOT NULL;--> statement-breakpoint
CREATE INDEX `game_family_key` ON `game` (`family_key`);--> statement-breakpoint
-- Placeholder until the next sync computes real family keys (lib/sheet/family.ts).
UPDATE `game` SET `family_key` = `name_key` WHERE `family_key` = '';
