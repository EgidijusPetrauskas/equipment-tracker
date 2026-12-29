CREATE TABLE `account` (
	`id` varchar(36) NOT NULL,
	`account_id` varchar(255) NOT NULL,
	`provider_id` varchar(255) NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`access_token` text,
	`refresh_token` text,
	`id_token` text,
	`access_token_expires_at` datetime(3),
	`refresh_token_expires_at` datetime(3),
	`scope` text,
	`password` text,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `account_id` PRIMARY KEY(`id`),
	CONSTRAINT `account_provider_account_uidx` UNIQUE(`provider_id`,`account_id`)
);
--> statement-breakpoint
CREATE TABLE `activity_log` (
	`id` varchar(36) NOT NULL,
	`actor_user_id` varchar(36),
	`action` varchar(64) NOT NULL,
	`entity_type` varchar(64) NOT NULL,
	`entity_id` varchar(36),
	`details` text,
	`created_at` datetime(3) NOT NULL,
	CONSTRAINT `activity_log_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `employees` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`phone` varchar(64),
	`archived` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `employees_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `items` (
	`id` varchar(36) NOT NULL,
	`kind` enum('individual','quantity') NOT NULL,
	`inventory_number` varchar(64) NOT NULL,
	`name` varchar(255) NOT NULL,
	`serial_number` varchar(128),
	`unit` varchar(32) NOT NULL DEFAULT 'pcs',
	`purchase_value` decimal(12,2),
	`archived` boolean NOT NULL DEFAULT false,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `items_id` PRIMARY KEY(`id`),
	CONSTRAINT `items_inventory_number_uidx` UNIQUE(`inventory_number`),
	CONSTRAINT `items_purchase_value_non_negative` CHECK(`items`.`purchase_value` is null or `items`.`purchase_value` >= 0)
);
--> statement-breakpoint
CREATE TABLE `locations` (
	`id` varchar(36) NOT NULL,
	`kind` enum('warehouse','site') NOT NULL,
	`name` varchar(255) NOT NULL,
	`address` varchar(500),
	`archived` boolean NOT NULL DEFAULT false,
	`warehouse_slot` tinyint GENERATED ALWAYS AS (if(`kind` = 'warehouse' and `archived` = 0, 1, NULL)) STORED,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `locations_id` PRIMARY KEY(`id`),
	CONSTRAINT `locations_name_uidx` UNIQUE(`name`),
	CONSTRAINT `locations_one_active_warehouse_uidx` UNIQUE(`warehouse_slot`)
);
--> statement-breakpoint
CREATE TABLE `movements` (
	`id` varchar(36) NOT NULL,
	`type` enum('receive','move','return','use','correction') NOT NULL,
	`item_id` varchar(36) NOT NULL,
	`quantity` int NOT NULL,
	`from_location_id` varchar(36),
	`to_location_id` varchar(36),
	`employee_id` varchar(36),
	`effective_at` datetime(3) NOT NULL,
	`recorded_at` datetime(3) NOT NULL,
	`recorded_by` varchar(36) NOT NULL,
	`corrects_movement_id` varchar(36),
	`note` text,
	CONSTRAINT `movements_id` PRIMARY KEY(`id`),
	CONSTRAINT `movements_quantity_positive` CHECK(`movements`.`quantity` > 0),
	CONSTRAINT `movements_receive_from_empty` CHECK(`movements`.`type` <> 'receive' or `movements`.`from_location_id` is null),
	CONSTRAINT `movements_use_to_empty` CHECK(`movements`.`type` <> 'use' or `movements`.`to_location_id` is null),
	CONSTRAINT `movements_correction_has_original` CHECK(`movements`.`type` <> 'correction' or `movements`.`corrects_movement_id` is not null),
	CONSTRAINT `movements_non_correction_has_no_original` CHECK(`movements`.`type` = 'correction' or `movements`.`corrects_movement_id` is null)
);
--> statement-breakpoint
CREATE TABLE `rate_limit` (
	`id` varchar(36) NOT NULL,
	`key` varchar(255) NOT NULL,
	`count` int NOT NULL,
	`last_request` bigint NOT NULL,
	CONSTRAINT `rate_limit_id` PRIMARY KEY(`id`),
	CONSTRAINT `rate_limit_key_uidx` UNIQUE(`key`)
);
--> statement-breakpoint
CREATE TABLE `session` (
	`id` varchar(36) NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`token` varchar(255) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`ip_address` text,
	`user_agent` text,
	`user_id` varchar(36) NOT NULL,
	`impersonated_by` varchar(36),
	CONSTRAINT `session_id` PRIMARY KEY(`id`),
	CONSTRAINT `session_token_uidx` UNIQUE(`token`)
);
--> statement-breakpoint
CREATE TABLE `two_factor` (
	`id` varchar(36) NOT NULL,
	`secret` varchar(255) NOT NULL,
	`backup_codes` text NOT NULL,
	`user_id` varchar(36) NOT NULL,
	`verified` boolean NOT NULL DEFAULT true,
	`failed_verification_count` int NOT NULL DEFAULT 0,
	`locked_until` datetime(3),
	CONSTRAINT `two_factor_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
CREATE TABLE `user` (
	`id` varchar(36) NOT NULL,
	`name` varchar(255) NOT NULL,
	`email` varchar(255) NOT NULL,
	`email_verified` boolean NOT NULL DEFAULT false,
	`image` text,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	`role` varchar(32) NOT NULL DEFAULT 'manager',
	`banned` boolean NOT NULL DEFAULT false,
	`ban_reason` text,
	`ban_expires` datetime(3),
	`two_factor_enabled` boolean NOT NULL DEFAULT false,
	`must_change_password` boolean NOT NULL DEFAULT false,
	CONSTRAINT `user_id` PRIMARY KEY(`id`),
	CONSTRAINT `user_email_uidx` UNIQUE(`email`),
	CONSTRAINT `user_role_allowed` CHECK(`user`.`role` in ('admin', 'manager', 'accountant'))
);
--> statement-breakpoint
CREATE TABLE `verification` (
	`id` varchar(36) NOT NULL,
	`identifier` varchar(255) NOT NULL,
	`value` text NOT NULL,
	`expires_at` datetime(3) NOT NULL,
	`created_at` datetime(3) NOT NULL,
	`updated_at` datetime(3) NOT NULL,
	CONSTRAINT `verification_id` PRIMARY KEY(`id`)
);
--> statement-breakpoint
ALTER TABLE `account` ADD CONSTRAINT `account_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `activity_log` ADD CONSTRAINT `activity_log_actor_user_id_user_id_fk` FOREIGN KEY (`actor_user_id`) REFERENCES `user`(`id`) ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_item_id_items_id_fk` FOREIGN KEY (`item_id`) REFERENCES `items`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_from_location_id_locations_id_fk` FOREIGN KEY (`from_location_id`) REFERENCES `locations`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_to_location_id_locations_id_fk` FOREIGN KEY (`to_location_id`) REFERENCES `locations`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_employee_id_employees_id_fk` FOREIGN KEY (`employee_id`) REFERENCES `employees`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `movements` ADD CONSTRAINT `movements_recorded_by_user_id_fk` FOREIGN KEY (`recorded_by`) REFERENCES `user`(`id`) ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `session` ADD CONSTRAINT `session_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE `two_factor` ADD CONSTRAINT `two_factor_user_id_user_id_fk` FOREIGN KEY (`user_id`) REFERENCES `user`(`id`) ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX `account_user_id_idx` ON `account` (`user_id`);--> statement-breakpoint
CREATE INDEX `activity_log_created_at_idx` ON `activity_log` (`created_at`);--> statement-breakpoint
CREATE INDEX `activity_log_actor_idx` ON `activity_log` (`actor_user_id`);--> statement-breakpoint
CREATE INDEX `activity_log_entity_idx` ON `activity_log` (`entity_type`,`entity_id`);--> statement-breakpoint
CREATE INDEX `employees_name_idx` ON `employees` (`name`);--> statement-breakpoint
CREATE INDEX `employees_archived_idx` ON `employees` (`archived`);--> statement-breakpoint
CREATE INDEX `items_kind_archived_idx` ON `items` (`kind`,`archived`);--> statement-breakpoint
CREATE INDEX `items_name_idx` ON `items` (`name`);--> statement-breakpoint
CREATE INDEX `locations_kind_archived_idx` ON `locations` (`kind`,`archived`);--> statement-breakpoint
CREATE INDEX `movements_item_effective_idx` ON `movements` (`item_id`,`effective_at`);--> statement-breakpoint
CREATE INDEX `movements_effective_at_idx` ON `movements` (`effective_at`);--> statement-breakpoint
CREATE INDEX `movements_recorded_at_idx` ON `movements` (`recorded_at`);--> statement-breakpoint
CREATE INDEX `movements_from_location_idx` ON `movements` (`from_location_id`);--> statement-breakpoint
CREATE INDEX `movements_to_location_idx` ON `movements` (`to_location_id`);--> statement-breakpoint
CREATE INDEX `movements_employee_idx` ON `movements` (`employee_id`);--> statement-breakpoint
CREATE INDEX `movements_corrects_idx` ON `movements` (`corrects_movement_id`);--> statement-breakpoint
CREATE INDEX `movements_type_effective_idx` ON `movements` (`type`,`effective_at`);--> statement-breakpoint
CREATE INDEX `session_user_id_idx` ON `session` (`user_id`);--> statement-breakpoint
CREATE INDEX `session_expires_at_idx` ON `session` (`expires_at`);--> statement-breakpoint
CREATE INDEX `two_factor_secret_idx` ON `two_factor` (`secret`);--> statement-breakpoint
CREATE INDEX `two_factor_user_id_idx` ON `two_factor` (`user_id`);--> statement-breakpoint
CREATE INDEX `user_role_idx` ON `user` (`role`);--> statement-breakpoint
CREATE INDEX `verification_identifier_idx` ON `verification` (`identifier`);