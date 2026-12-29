DROP INDEX `movements_corrects_idx` ON `movements`;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_one_correction_uidx` UNIQUE(`corrects_movement_id`);--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_corrects_movement_id_movements_id_fk` FOREIGN KEY (`corrects_movement_id`) REFERENCES `movements`(`id`) ON DELETE restrict ON UPDATE no action;