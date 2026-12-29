import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";

const databaseUrl = process.env.DATABASE_URL!;

async function resetDatabase() {
  const connection = await mysql.createConnection({
    uri: databaseUrl,
    timezone: "Z",
    multipleStatements: true,
  });
  try {
    await connection.query("set foreign_key_checks = 0");
    const [tables] = await connection.query<mysql.RowDataPacket[]>(
      "show tables",
    );
    for (const row of tables) {
      const name = Object.values(row)[0];
      await connection.query(`drop table if exists \`${name}\``);
    }
    await connection.query("set foreign_key_checks = 1");
  } finally {
    await connection.end();
  }
}

describe("schema", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    await resetDatabase();
    execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
      stdio: "inherit",
      env: process.env,
    });
    execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
      stdio: "inherit",
      env: process.env,
    });
    pool = mysql.createPool({ uri: databaseUrl, timezone: "Z", connectionLimit: 2 });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates the tracking and auth tables", async () => {
    const [rows] = await pool.query<mysql.RowDataPacket[]>("show tables");
    const names = rows.map((row) => Object.values(row)[0]);
    expect(names).toEqual(
      expect.arrayContaining([
        "user",
        "session",
        "account",
        "verification",
        "two_factor",
        "rate_limit",
        "items",
        "locations",
        "employees",
        "movements",
        "activity_log",
      ]),
    );
  });

  it("has no quantity, unit or kind columns left", async () => {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `select table_name as t, column_name as c from information_schema.columns
       where table_schema = database() and table_name in ('items', 'movements')
         and column_name in ('quantity', 'unit', 'kind')`,
    );
    expect(rows).toEqual([]);
  });

  it("accepts one item or one employee in a movement, and a holder only for an item", async () => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query(
        "insert into `user` (id, name, email, created_at, updated_at, role) values ('u', 'U', 'u@example.local', now(3), now(3), 'manager')",
      );
      await connection.query(
        "insert into items (id, inventory_number, name, created_at, updated_at) values ('i', 'I-1', 'Item', now(3), now(3))",
      );
      await connection.query(
        "insert into employees (id, name, created_at, updated_at) values ('e', 'E', now(3), now(3)), ('f', 'F', now(3), now(3))",
      );
      const [[warehouse]] = await connection.query<mysql.RowDataPacket[]>(
        "select id from locations",
      );
      const insert = (id: string, item: string | null, moved: string | null, holder: string | null) =>
        connection.query(
          `insert into movements
            (id, type, item_id, moved_employee_id, to_location_id, employee_id, effective_at, recorded_at, recorded_by)
           values (?, 'receive', ?, ?, ?, ?, now(3), now(3), 'u')`,
          [id, item, moved, warehouse!.id, holder],
        );
      await insert("m1", "i", null, "e");
      await insert("m2", null, "e", null);
      await expect(insert("m3", null, null, null)).rejects.toThrow(/movements_one_subject/);
      await expect(insert("m4", "i", "e", null)).rejects.toThrow(/movements_one_subject/);
      await expect(insert("m5", null, "e", "f")).rejects.toThrow(/movements_holder_only_for_items/);
    } finally {
      await connection.rollback();
      connection.release();
    }
  });

  it("creates one default warehouse on an empty database", async () => {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select id, kind, name, archived from locations",
    );
    expect(rows).toHaveLength(1);
    expect(rows[0]?.kind).toBe("warehouse");
    expect(rows[0]?.name).toBe("Warehouse");
    expect(Boolean(rows[0]?.archived)).toBe(false);
  });

  it("locks an item with FOR UPDATE", async () => {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      await connection.query("select id from items where id = ? for update", [
        "missing",
      ]);
      await connection.commit();
    } finally {
      connection.release();
    }
  });
});
