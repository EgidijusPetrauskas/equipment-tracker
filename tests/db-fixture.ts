import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";

export const databaseUrl = process.env.DATABASE_URL!;

export const ids = {
  manager: "11111111-1111-4111-8111-111111111111",
  warehouse: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  vilnius: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  kaunas: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
  jonas: "dddddddd-dddd-4ddd-8ddd-dddddddddddd",
  aiste: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
  hammer: "10000000-0000-4000-8000-000000000001",
  helmet: "10000000-0000-4000-8000-000000000003",
  cable: "10000000-0000-4000-8000-000000000004",
};

export async function resetDatabase() {
  const connection = await mysql.createConnection({
    uri: databaseUrl,
    timezone: "Z",
    multipleStatements: true,
  });
  try {
    await connection.query("set foreign_key_checks = 0");
    const [tables] = await connection.query<mysql.RowDataPacket[]>("show tables");
    for (const row of tables) {
      const name = Object.values(row)[0];
      await connection.query(`drop table if exists \`${name}\``);
    }
    await connection.query("set foreign_key_checks = 1");
  } finally {
    await connection.end();
  }

  execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
    stdio: "inherit",
    env: process.env,
  });
}

export async function openPool() {
  return mysql.createPool({
    uri: databaseUrl,
    timezone: "Z",
    connectionLimit: 4,
  });
}

export async function clearAppTables(pool: mysql.Pool) {
  await pool.query("set foreign_key_checks = 0");
  await pool.query("delete from movement_submissions");
  await pool.query("delete from movements");
  await pool.query("delete from items");
  await pool.query("delete from employees");
  await pool.query("delete from locations");
  await pool.query("delete from activity_log");
  await pool.query("delete from account");
  await pool.query("delete from session");
  await pool.query("delete from `user`");
  await pool.query("set foreign_key_checks = 1");
}

export async function seedBaseRecords(pool: mysql.Pool) {
  const now = new Date("2026-01-01T00:00:00.000Z");
  await pool.query(
    `insert into \`user\`
      (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
     values (?, 'Ruta Manager', 'manager@example.local', 1, ?, ?, 'manager', 0, 0, 0)`,
    [ids.manager, now, now],
  );
  const [warehouseRows] = await pool.query<mysql.RowDataPacket[]>(
    "select id from locations where kind = 'warehouse' and archived = 0 limit 1",
  );
  if (warehouseRows[0]?.id) {
    if (warehouseRows[0].id !== ids.warehouse) {
      throw new Error(
        `Expected the default warehouse id ${ids.warehouse}, found ${warehouseRows[0].id}.`,
      );
    }
    await pool.query(
      "update locations set name = 'Main warehouse', address = null, updated_at = ? where id = ?",
      [now, ids.warehouse],
    );
  } else {
    await pool.query(
      `insert into locations (id, kind, name, address, archived, created_at, updated_at)
       values (?, 'warehouse', 'Main warehouse', null, 0, ?, ?)`,
      [ids.warehouse, now, now],
    );
  }
  await pool.query(
    `insert into locations (id, kind, name, address, archived, created_at, updated_at)
     values
      (?, 'site', 'Vilnius office renovation', null, 0, ?, ?),
      (?, 'site', 'Kaunas fit-out', null, 0, ?, ?)`,
    [ids.vilnius, now, now, ids.kaunas, now, now],
  );
  await pool.query(
    `insert into employees (id, name, phone, archived, created_at, updated_at)
     values
      (?, 'Jonas Petrauskas', null, 0, ?, ?),
      (?, 'Aiste Kazlauskaite', null, 0, ?, ?)`,
    [ids.jonas, now, now, ids.aiste, now, now],
  );
  await pool.query(
    `insert into items
      (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
     values
      (?, 'individual', 'EQ-1001', 'Bosch rotary hammer', 'GBH-220-19', 'pcs', 289.00, 0, ?, ?),
      (?, 'quantity', 'EQ-2001', 'Safety helmet', null, 'pcs', 18.00, 0, ?, ?),
      (?, 'quantity', 'EQ-2002', 'Power cable', null, 'm', 1.40, 0, ?, ?)`,
    [ids.hammer, now, now, ids.helmet, now, now, ids.cable, now, now],
  );
}

export function utc(iso: string) {
  return new Date(iso);
}
