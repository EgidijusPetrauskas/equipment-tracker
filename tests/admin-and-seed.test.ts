import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { verifyPassword } from "better-auth/crypto";

const databaseUrl = process.env.DATABASE_URL!;

describe("first admin and sample data", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
      stdio: "inherit",
      env: process.env,
    });
    pool = mysql.createPool({ uri: databaseUrl, timezone: "Z", connectionLimit: 2 });
    await pool.query("delete from activity_log");
    await pool.query("delete from movements where type = 'correction'");
    await pool.query("delete from movements");
    await pool.query("delete from items");
    await pool.query("delete from employees");
    await pool.query("delete from locations");
    await pool.query("delete from two_factor");
    await pool.query("delete from rate_limit");
    await pool.query("delete from verification");
    await pool.query("delete from account");
    await pool.query("delete from session");
    await pool.query("delete from `user`");
  });

  afterAll(async () => {
    await pool.end();
  });

  it("creates the first admin with a Better Auth password hash", async () => {
    execFileSync(
      "npx",
      [
        "tsx",
        "src/db/create-admin.ts",
        "--email",
        "admin@example.com",
        "--name",
        "Site Admin",
        "--password",
        "change-me-now",
      ],
      { stdio: "pipe", env: process.env },
    );

    const [users] = await pool.query<mysql.RowDataPacket[]>(
      "select role, must_change_password as mustChangePassword from `user` where email = 'admin@example.com'",
    );
    expect(users[0]?.role).toBe("admin");
    expect(Number(users[0]?.mustChangePassword)).toBe(1);

    const [accounts] = await pool.query<mysql.RowDataPacket[]>(
      "select password from account where provider_id = 'credential'",
    );
    const ok = await verifyPassword({
      hash: String(accounts[0]?.password),
      password: "change-me-now",
    });
    expect(ok).toBe(true);
  });

  it("refuses to create a second admin from the local command", () => {
    expect(() =>
      execFileSync(
        "npx",
        [
          "tsx",
          "src/db/create-admin.ts",
          "--email",
          "other@example.com",
          "--name",
          "Other",
          "--password",
          "change-me-now",
        ],
        { stdio: "pipe", env: process.env },
      ),
    ).toThrow();
  });

  it("lets the production ensure step succeed when an admin already exists", () => {
    const output = execFileSync("npx", ["tsx", "src/db/ensure-admin.ts"], {
      encoding: "utf8",
      env: {
        ...process.env,
        ADMIN_EMAIL: "admin@example.com",
        ADMIN_INITIAL_PASSWORD: "should-not-be-logged",
      },
    });
    expect(output).toContain("already exists");
    expect(output).not.toContain("should-not-be-logged");
  });

  it("loads sample data with never-negative balances and the required movement kinds", async () => {
    execFileSync("npx", ["tsx", "src/db/seed.ts"], {
      stdio: "inherit",
      env: process.env,
    });

    const [types] = await pool.query<mysql.RowDataPacket[]>(
      "select distinct type from movements",
    );
    expect(types.map((row) => row.type).sort()).toEqual(
      ["correction", "move", "receive", "return", "use"].sort(),
    );

    const [backdated] = await pool.query<mysql.RowDataPacket[]>(
      "select id from movements where recorded_at > effective_at and type = 'move'",
    );
    expect(backdated.length).toBeGreaterThan(0);

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `select item_id as itemId, from_location_id as fromLocationId, to_location_id as toLocationId, quantity
       from movements
       order by effective_at, recorded_at, id`,
    );
    const balances = new Map<string, number>();
    for (const row of rows) {
      const key = (locationId: string) => `${row.itemId}:${locationId}`;
      if (row.fromLocationId) {
        const next = (balances.get(key(row.fromLocationId)) ?? 0) - Number(row.quantity);
        expect(next).toBeGreaterThanOrEqual(0);
        balances.set(key(row.fromLocationId), next);
      }
      if (row.toLocationId) {
        balances.set(
          key(row.toLocationId),
          (balances.get(key(row.toLocationId)) ?? 0) + Number(row.quantity),
        );
      }
    }
  });
});
