import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";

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
        (input.action === "equipment.receive" ||
          input.action === "movement.correct" ||
          input.action === "movement.record")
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

  it("rolls back a receive when the activity log write fails", async () => {
    const { receiveMoreStock } = await import("@/lib/records");
    const { receive } = await import("@/lib/movements");
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      toLocationId: ids.warehouse,
    });

    activityState.failNext = true;
    await expect(
      receiveMoreStock(ids.manager, ids.helmet, {
        toLocationId: ids.warehouse,
        quantity: 3,
      }),
    ).rejects.toThrow("activity log write failed");

    const [moves] = await pool.query<mysql.RowDataPacket[]>(
      "select quantity from movements where item_id = ?",
      [ids.helmet],
    );
    expect(moves).toHaveLength(1);
    expect(Number(moves[0]?.quantity)).toBe(4);

    const [logs] = await pool.query<mysql.RowDataPacket[]>(
      "select id from activity_log where action = 'equipment.receive'",
    );
    expect(logs).toHaveLength(0);
  });

  it("rolls back a correction when the activity log write fails", async () => {
    const { correctMovement } = await import("@/lib/records");
    const { receive } = await import("@/lib/movements");
    const received = await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.warehouse,
    });

    activityState.failNext = true;
    await expect(
      correctMovement(ids.manager, received.id, "Entered twice"),
    ).rejects.toThrow("activity log write failed");

    const [moves] = await pool.query<mysql.RowDataPacket[]>(
      "select type from movements where item_id = ?",
      [ids.hammer],
    );
    expect(moves.map((row) => row.type)).toEqual(["receive"]);

    const [logs] = await pool.query<mysql.RowDataPacket[]>(
      "select id from activity_log where action = 'movement.correct'",
    );
    expect(logs).toHaveLength(0);
  });

  it("writes the receive log in the same successful save", async () => {
    const { receiveMoreStock } = await import("@/lib/records");
    await receiveMoreStock(ids.manager, ids.helmet, {
      toLocationId: ids.warehouse,
      quantity: 5,
    });
    const [moves] = await pool.query<mysql.RowDataPacket[]>(
      "select id from movements where item_id = ?",
      [ids.helmet],
    );
    const [logs] = await pool.query<mysql.RowDataPacket[]>(
      "select action from activity_log where entity_id = ?",
      [ids.helmet],
    );
    expect(moves).toHaveLength(1);
    expect(logs.map((row) => row.action)).toEqual(["equipment.receive"]);
  });
});
