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

describe("schema on MariaDB", () => {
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

  it("rejects a movement with a non-positive quantity", async () => {
    await expect(
      pool.query(
        `insert into movements
          (id, type, item_id, quantity, effective_at, recorded_at, recorded_by)
         values ('x', 'receive', 'missing', 0, utc_timestamp(3), utc_timestamp(3), 'missing')`,
      ),
    ).rejects.toThrow();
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
