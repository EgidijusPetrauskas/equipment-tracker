INSERT INTO `locations` (`id`, `kind`, `name`, `address`, `archived`, `created_at`, `updated_at`)
SELECT 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'warehouse', 'Warehouse', NULL, 0, UTC_TIMESTAMP(3), UTC_TIMESTAMP(3)
FROM DUAL
WHERE NOT EXISTS (
  SELECT 1 FROM `locations` WHERE `kind` = 'warehouse' AND `archived` = 0
);
