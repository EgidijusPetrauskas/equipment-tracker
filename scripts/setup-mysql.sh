#!/usr/bin/env bash
# Create the local MySQL databases and application user used by .env.example.
# Requires a running MySQL 8 server and an admin login (sudo mysql on Ubuntu).
set -euo pipefail

MYSQL_ADMIN=(sudo mysql)
if [[ "${1:-}" == "--no-sudo" ]]; then
  MYSQL_ADMIN=(mysql -u root)
fi

"${MYSQL_ADMIN[@]}" <<'SQL'
CREATE DATABASE IF NOT EXISTS equipment_tracker CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE IF NOT EXISTS equipment_tracker_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS 'tracker'@'localhost' IDENTIFIED BY 'tracker_local';
CREATE USER IF NOT EXISTS 'tracker'@'127.0.0.1' IDENTIFIED BY 'tracker_local';
ALTER USER 'tracker'@'localhost' IDENTIFIED BY 'tracker_local';
ALTER USER 'tracker'@'127.0.0.1' IDENTIFIED BY 'tracker_local';
GRANT ALL PRIVILEGES ON equipment_tracker.* TO 'tracker'@'localhost';
GRANT ALL PRIVILEGES ON equipment_tracker.* TO 'tracker'@'127.0.0.1';
GRANT ALL PRIVILEGES ON equipment_tracker_test.* TO 'tracker'@'localhost';
GRANT ALL PRIVILEGES ON equipment_tracker_test.* TO 'tracker'@'127.0.0.1';
FLUSH PRIVILEGES;
SQL

echo "MySQL databases equipment_tracker and equipment_tracker_test are ready."
