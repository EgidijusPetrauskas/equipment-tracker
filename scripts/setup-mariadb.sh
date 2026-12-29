#!/usr/bin/env bash
# Start the local MariaDB used by .env.example.
# MariaDB is the main local and test database, matching Hostinger.
set -euo pipefail

if ! command -v docker >/dev/null 2>&1; then
  echo "Docker is required for the documented MariaDB setup."
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  if command -v sudo >/dev/null 2>&1; then
    sudo dockerd >/tmp/dockerd.log 2>&1 &
    sleep 2
  fi
fi

DOCKER=(docker)
if ! docker info >/dev/null 2>&1; then
  DOCKER=(sudo docker)
fi

if "${DOCKER[@]}" ps -a --format '{{.Names}}' | grep -qx equipment-mariadb; then
  "${DOCKER[@]}" start equipment-mariadb >/dev/null
else
  "${DOCKER[@]}" run -d --name equipment-mariadb \
    -e MARIADB_ROOT_PASSWORD=root_local \
    -e MARIADB_DATABASE=equipment_tracker \
    -e MARIADB_USER=tracker \
    -e MARIADB_PASSWORD=tracker_local \
    -p 127.0.0.1:3307:3306 \
    mariadb:11.4 \
    --character-set-server=utf8mb4 \
    --collation-server=utf8mb4_unicode_ci >/dev/null
fi

for _ in $(seq 1 40); do
  if "${DOCKER[@]}" exec equipment-mariadb mariadb -utracker -ptracker_local -e "SELECT 1" >/dev/null 2>&1; then
    "${DOCKER[@]}" exec equipment-mariadb mariadb -uroot -proot_local -e "
      CREATE DATABASE IF NOT EXISTS equipment_tracker_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
      GRANT ALL PRIVILEGES ON equipment_tracker.* TO 'tracker'@'%';
      GRANT ALL PRIVILEGES ON equipment_tracker_test.* TO 'tracker'@'%';
      FLUSH PRIVILEGES;
    "
    echo "MariaDB is ready on 127.0.0.1:3307"
    exit 0
  fi
  sleep 2
done

echo "MariaDB did not become ready."
exit 1
