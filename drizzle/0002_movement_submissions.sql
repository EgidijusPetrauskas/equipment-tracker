CREATE TABLE `movement_submissions` (
	`request_id` varchar(36) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`movement_id` varchar(36),
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `movement_submissions_request_id` PRIMARY KEY(`request_id`)
);
--> statement-breakpoint
ALTER TABLE `movement_submissions` ADD CONSTRAINT `movement_submissions_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `movement_submissions_user_id_idx` ON `movement_submissions` (`user_id`);
