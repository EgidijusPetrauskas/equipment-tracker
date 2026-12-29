import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { migrateDatabase } from "@/db/migrate-database";
import { UpgradeError } from "@/db/upgrade-check";

const uri = process.env.DATABASE_URL!;
const LAST_MIGRATION_WITH_AMOUNTS = 5;

let connection: mysql.Connection;

async function dropAllTables() {
  await connection.query("set foreign_key_checks = 0");
  const [tables] = await connection.query<mysql.RowDataPacket[]>("show tables");
  for (const table of tables) {
    await connection.query("drop table ??", [Object.values(table)[0]]);
  }
  await connection.query("set foreign_key_checks = 1");
}

/** Builds the database as the previous version of the app left it. */
async function migrateToPreviousVersion() {
  const folder = mkdtempSync(join(tmpdir(), "previous-migrations-"));
  try {
    cpSync("drizzle", folder, { recursive: true });
    const journalPath = join(folder, "meta", "_journal.json");
    const journal = JSON.parse(readFileSync(journalPath, "utf8"));
    journal.entries = journal.entries.filter(
      (entry: { idx: number }) => entry.idx <= LAST_MIGRATION_WITH_AMOUNTS,
    );
    writeFileSync(journalPath, JSON.stringify(journal));
    await migrate(drizzle({ client: connection }), { migrationsFolder: folder });
  } finally {
    rmSync(folder, { recursive: true, force: true });
  }
}

async function addItem(id: string, kind: string, unit: string, receipts: number[]) {
  await connection.query(
    `insert into items (id, kind, inventory_number, name, unit, created_at, updated_at)
     values (?, ?, ?, ?, ?, now(3), now(3))`,
    [id, kind, `EQ-${id}`, `Item ${id}`, unit],
  );
  for (const [index, quantity] of receipts.entries()) {
    await connection.query(
      `insert into movements
        (id, type, item_id, quantity, to_location_id, employee_id, effective_at, recorded_at, recorded_by)
       select ?, 'receive', ?, ?, id, 'e', '2026-02-01 08:00:00', '2026-02-01 08:00:00', 'u' from locations`,
      [`${id}-${index}`, id, quantity],
    );
  }
}

async function readAll() {
  const [items] = await connection.query("select * from items order by id");
  const [movements] = await connection.query("select * from movements order by id");
  return { items, movements };
}

describe("upgrading a database that still has quantities", () => {
  beforeEach(async () => {
    vi.spyOn(console, "log").mockImplementation(() => undefined);
    connection = await mysql.createConnection({ uri, timezone: "Z", multipleStatements: true });
    await dropAllTables();
    await migrateToPreviousVersion();
    await connection.query("update locations set name = 'Warehouse'");
    await connection.query(
      "insert into `user` (id, name, email, created_at, updated_at, role) values ('u', 'U', 'u@example.local', now(3), now(3), 'manager')",
    );
    await connection.query(
      "insert into employees (id, name, created_at, updated_at) values ('e', 'E', now(3), now(3))",
    );
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await dropAllTables();
    await connection.end();
  });

  it.each([
    ["one receipt of several units", [40]],
    ["several receipts of one unit", [1, 1]],
  ])("stops and changes nothing for %s", async (_name, receipts) => {
    await addItem("one", "individual", "pcs", [1]);
    await addItem("many", "quantity", "m", receipts);
    const before = await readAll();

    const error = await migrateDatabase(uri).then(
      () => null,
      (reason: Error) => reason,
    );
    expect(error?.message).toContain("Nothing was changed or deleted");
    expect(error).toBeInstanceOf(UpgradeError);
    expect(error?.message).toContain("Niekas nepakeista ir neištrinta");
    expect(error?.message.match(/EQ-many  Item many/g)).toHaveLength(2);
    expect(error?.message).not.toContain("EQ-one");
    expect(error?.message).toContain("npm run db:reset");
    expect(await readAll()).toEqual(before);
  });

  it("keeps every item and movement when each item is one unit", async () => {
    await addItem("one", "individual", "pcs", [1]);
    await addItem("two", "quantity", "m", [1]);
    await migrateDatabase(uri);

    const { items, movements } = await readAll();
    expect(items).toMatchObject([{ inventory_number: "EQ-one" }, { inventory_number: "EQ-two" }]);
    expect(movements).toMatchObject([
      { item_id: "one", employee_id: "e", moved_employee_id: null },
      { item_id: "two", employee_id: "e", moved_employee_id: null },
    ]);
    await expect(migrateDatabase(uri)).resolves.toBeUndefined();

    const [locations] = await connection.query<mysql.RowDataPacket[]>("select name from locations");
    expect(locations.map((row) => row.name)).toEqual(["Warehouse"]);
    const [users] = await connection.query<mysql.RowDataPacket[]>("select language from `user`");
    expect(users.map((row) => row.language)).toEqual(["lt"]);
  });
});
