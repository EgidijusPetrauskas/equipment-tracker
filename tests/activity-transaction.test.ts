import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { item, person, place } from "./movement-helpers";

const activityState = {
  failNext: false,
};

vi.mock("@/lib/activity", async () => {
  const actual = await vi.importActual<typeof import("@/lib/activity")>(
    "@/lib/activity",
  );
  return {
    ...actual,
    logActivity: async (
      writer: Parameters<typeof actual.logActivity>[0],
      input: Parameters<typeof actual.logActivity>[1],
    ) => {
      if (
        activityState.failNext &&
        (input.action === "movement.correct" ||
          input.action === "employee.archive")
      ) {
        activityState.failNext = false;
        throw new Error("activity log write failed");
      }
      return actual.logActivity(writer, input);
    },
  };
});

describe("movement activity log transactions", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    activityState.failNext = false;
    await clearAppTables(pool);
    await seedBaseRecords(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  async function movementTypes() {
    const [rows] = await pool.query<mysql.RowDataPacket[]>("select type from movements");
    return rows.map((row) => row.type);
  }

  async function loggedActions() {
    const [rows] = await pool.query<mysql.RowDataPacket[]>("select action from activity_log");
    return rows.map((row) => row.action);
  }

  it("rolls back a correction when the activity log write fails", async () => {
    const { correctMovement } = await import("@/lib/records");
    const received = await place(item(ids.hammer), ids.warehouse);
    activityState.failNext = true;
    await expect(correctMovement(ids.manager, received.id, "Entered twice")).rejects.toThrow(
      "activity log write failed",
    );
    expect(await movementTypes()).toEqual(["receive"]);
    expect(await loggedActions()).toEqual([]);

    await correctMovement(ids.manager, received.id, "Entered twice");
    expect((await movementTypes()).sort()).toEqual(["correction", "receive"]);
    expect(await loggedActions()).toEqual(["movement.correct"]);
  });

  it("does not record that an employee left when archiving them fails", async () => {
    const { archiveSubject } = await import("@/lib/records");
    await place(person(ids.jonas), ids.vilnius);
    activityState.failNext = true;
    await expect(archiveSubject(ids.manager, "employee", ids.jonas)).rejects.toThrow(
      "activity log write failed",
    );
    expect(await movementTypes()).toEqual(["receive"]);
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select archived from employees where id = ?",
      [ids.jonas],
    );
    expect(Boolean(rows[0]?.archived)).toBe(false);
  });

  it("does not keep a new record when its site is refused", async () => {
    const { createEquipment } = await import("@/lib/records");
    await expect(
      createEquipment(ids.manager, {
        inventoryNumber: "EQ-9",
        name: "Drill",
        placement: { toLocationId: "missing" },
      }),
    ).rejects.toThrow("That site was not found.");
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select id from items where inventory_number = 'EQ-9'",
    );
    expect(rows).toHaveLength(0);
    expect(await loggedActions()).toEqual([]);
  });
});
