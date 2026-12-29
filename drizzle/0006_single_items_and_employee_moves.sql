-- Every item is one thing, and an employee is moved like an item.
-- `npm run db:migrate` first checks for amounts above one unit and stops with instructions.
-- This statement stops too, with "Subquery returns more than 1 row", so amounts cannot be dropped another way.
SELECT IF(EXISTS (SELECT 1 FROM `movements` WHERE `quantity` > 1), (SELECT 1 UNION ALL SELECT 2), 1) AS `amounts_check`;--> statement-breakpoint
-- One ALTER per table, so a failure cannot leave a table half changed.
ALTER TABLE `movements`
	DROP CONSTRAINT `movements_quantity_positive`,
	DROP INDEX `movements_item_to_asof_idx`,
	DROP INDEX `movements_item_from_asof_idx`,
	DROP INDEX `movements_last_holder_idx`,
	DROP COLUMN `quantity`,
	MODIFY COLUMN `item_id` varchar(36) NULL,
	ADD COLUMN `moved_employee_id` varchar(36) NULL AFTER `item_id`,
	ADD CONSTRAINT `movements_moved_employee_id_employees_id_fk` FOREIGN KEY (`moved_employee_id`) REFERENCES `employees`(`id`) ON DELETE restrict ON UPDATE no action,
	ADD CONSTRAINT `movements_one_subject` CHECK ((`item_id` is null) <> (`moved_employee_id` is null)),
	ADD CONSTRAINT `movements_holder_only_for_items` CHECK (`moved_employee_id` is null or `employee_id` is null),
	ADD INDEX `movements_moved_employee_ledger_idx` (`moved_employee_id`,`effective_at`,`recorded_at`,`id`);--> statement-breakpoint
ALTER TABLE `items`
	DROP INDEX `items_kind_archived_idx`,
	DROP COLUMN `kind`,
	DROP COLUMN `unit`,
	ADD INDEX `items_archived_idx` (`archived`);
