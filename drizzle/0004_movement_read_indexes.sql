CREATE INDEX `movements_item_ledger_idx` ON `movements` (`item_id`,`effective_at`,`recorded_at`,`id`);
--> statement-breakpoint
CREATE INDEX `movements_item_to_asof_idx` ON `movements` (`item_id`,`to_location_id`,`effective_at`,`quantity`);
--> statement-breakpoint
CREATE INDEX `movements_item_from_asof_idx` ON `movements` (`item_id`,`from_location_id`,`effective_at`,`quantity`);
--> statement-breakpoint
CREATE INDEX `movements_period_order_idx` ON `movements` (`effective_at`,`recorded_at`,`id`);
--> statement-breakpoint
CREATE INDEX `movements_last_holder_idx` ON `movements` (`effective_at`,`item_id`,`recorded_at`,`id`,`employee_id`);
