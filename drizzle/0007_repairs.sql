-- Equipment can be marked as in repair and back from repair. It stays at its site meanwhile.
-- Old write-off records (`use`) stay readable, but the app no longer records new ones for equipment.
ALTER TABLE `movements`
	MODIFY COLUMN `type` enum('receive','move','return','use','repair','repair_done','correction') NOT NULL;--> statement-breakpoint
ALTER TABLE `movements`
	ADD CONSTRAINT `movements_repair_stays_put` CHECK (`type` not in ('repair','repair_done') or (`item_id` is not null and `from_location_id` is not null and `to_location_id` = `from_location_id`));
