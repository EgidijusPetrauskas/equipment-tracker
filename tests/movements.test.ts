import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  getCurrentLocations,
  getEmployeeHistory,
  getItemHistory,
  getLastMovedAt,
  getLocationsOnDate,
  getMovementsInPeriod,
  getSiteHistory,
} from "@/lib/balances";
import {
  correct,
  move,
  MovementError,
  receive,
  returnItem,
  use,
} from "@/lib/movements";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";

async function expectMovementError(
  promise: Promise<unknown>,
  code: MovementError["code"],
) {
  try {
    await promise;
    throw new Error(`Expected MovementError ${code}`);
  } catch (error) {
    expect(error).toBeInstanceOf(MovementError);
    expect((error as MovementError).code).toBe(code);
    expect((error as MovementError).message.length).toBeGreaterThan(10);
  }
}

describe("movement rules", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    await clearAppTables(pool);
    await seedBaseRecords(pool);
  });

  afterAll(async () => {
    await pool.end();
  });

  it("receives stock, splits a quantity, returns some, and uses the rest", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 40,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 15,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    await returnItem(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      fromLocationId: ids.vilnius,
      toLocationId: ids.warehouse,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-02-25T16:00:00.000Z"),
    });
    await use(ids.manager, {
      itemId: ids.helmet,
      quantity: 2,
      fromLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-03-02T13:00:00.000Z"),
    });

    const current = await getCurrentLocations({ itemIds: [ids.helmet] });
    expect(current).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 30 }),
        expect.objectContaining({ locationId: ids.vilnius, quantity: 8 }),
      ]),
    );
  });

  it("shows past-date locations and ignores later movements", async () => {
    await receive(ids.manager, {
      itemId: ids.cable,
      quantity: 200,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    await move(ids.manager, {
      itemId: ids.cable,
      quantity: 50,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      employeeId: ids.aiste,
      effectiveAt: utc("2026-02-20T09:30:00.000Z"),
    });

    const onFeb10 = await getLocationsOnDate("2026-02-10", { itemIds: [ids.cable] });
    expect(onFeb10).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 200 }),
    ]);

    const onFeb20 = await getLocationsOnDate("2026-02-20", { itemIds: [ids.cable] });
    expect(onFeb20).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 150 }),
        expect.objectContaining({ locationId: ids.kaunas, quantity: 50 }),
      ]),
    );
  });

  it("refuses a move that would overdraw stock", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 5,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        effectiveAt: utc("2026-02-02T08:00:00.000Z"),
      }),
      "insufficient_stock",
    );
  });

  it("accepts a valid backdated move and refuses one that later stock cannot support", async () => {
    await receive(ids.manager, {
      itemId: ids.cable,
      quantity: 200,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    await move(ids.manager, {
      itemId: ids.cable,
      quantity: 50,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      effectiveAt: utc("2026-02-20T09:30:00.000Z"),
    });

    await move(ids.manager, {
      itemId: ids.cable,
      quantity: 10,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-02-10T10:00:00.000Z"),
      note: "Backdated after the Kaunas move",
    });

    const onFeb15 = await getLocationsOnDate("2026-02-15", { itemIds: [ids.cable] });
    expect(onFeb15).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 190 }),
        expect.objectContaining({ locationId: ids.vilnius, quantity: 10 }),
      ]),
    );

    await expectMovementError(
      move(ids.manager, {
        itemId: ids.cable,
        quantity: 150,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        effectiveAt: utc("2026-02-05T10:00:00.000Z"),
      }),
      "insufficient_stock",
    );
  });

  it("corrects a movement from its original date and keeps both rows visible", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 40,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    const mistaken = await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 8,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      employeeId: ids.aiste,
      effectiveAt: utc("2026-03-10T08:00:00.000Z"),
    });
    const correction = await correct(ids.manager, {
      movementId: mistaken.id,
      note: "Moved in error",
    });

    expect(correction.type).toBe("correction");
    expect(correction.correctsMovementId).toBe(mistaken.id);
    expect(correction.effectiveAt.toISOString()).toBe(mistaken.effectiveAt.toISOString());
    expect(correction.fromLocationId).toBe(ids.kaunas);
    expect(correction.toLocationId).toBe(ids.warehouse);

    const history = await getItemHistory(ids.helmet);
    expect(history.map((row) => row.id)).toEqual(
      expect.arrayContaining([mistaken.id, correction.id]),
    );

    const current = await getCurrentLocations({ itemIds: [ids.helmet] });
    expect(current).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 40 }),
    ]);
  });

  it("refuses a second correction of the same movement", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 10,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    const mistaken = await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 3,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    await correct(ids.manager, { movementId: mistaken.id });
    await expectMovementError(
      correct(ids.manager, { movementId: mistaken.id }),
      "already_corrected",
    );
  });

  it("lets a correction itself be corrected, which restores the earlier effect", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 10,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    const mistaken = await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 3,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    const firstCorrection = await correct(ids.manager, { movementId: mistaken.id });
    await correct(ids.manager, { movementId: firstCorrection.id });

    const current = await getCurrentLocations({ itemIds: [ids.helmet] });
    expect(current).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 7 }),
        expect.objectContaining({ locationId: ids.vilnius, quantity: 3 }),
      ]),
    );
  });

  it("refuses a correction when later moves depend on the original", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 10,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    const outbound = await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 10,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    await use(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      fromLocationId: ids.vilnius,
      effectiveAt: utc("2026-02-13T11:00:00.000Z"),
    });

    await expectMovementError(
      correct(ids.manager, { movementId: outbound.id }),
      "insufficient_stock",
    );
  });

  it("lets only one of two simultaneous moves take the last unit", async () => {
    await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-02T09:00:00.000Z"),
    });

    const results = await Promise.allSettled([
      move(ids.manager, {
        itemId: ids.hammer,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        employeeId: ids.jonas,
      }),
      move(ids.manager, {
        itemId: ids.hammer,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.kaunas,
        employeeId: ids.aiste,
      }),
    ]);

    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);
    expect((rejected[0] as PromiseRejectedResult).reason).toBeInstanceOf(MovementError);
    expect(((rejected[0] as PromiseRejectedResult).reason as MovementError).code).toBe(
      "insufficient_stock",
    );

    const current = await getCurrentLocations({ itemIds: [ids.hammer] });
    expect(current).toHaveLength(1);
    expect(current[0]?.quantity).toBe(1);
  });

  it("uses a fixed order when two movements share an effective time", async () => {
    const effectiveAt = utc("2026-02-12T11:00:00.000Z");
    const recordedAt = utc("2026-02-12T11:00:01.000Z");
    await pool.query(
      `insert into movements
        (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
         effective_at, recorded_at, recorded_by, corrects_movement_id, note)
       values
        ('m-receive', 'receive', ?, 1, null, ?, null, ?, ?, ?, null, null),
        ('m-b-vilnius', 'move', ?, 1, ?, ?, ?, ?, ?, ?, null, null),
        ('m-a-kaunas', 'move', ?, 1, ?, ?, ?, ?, ?, ?, null, null)`,
      [
        ids.hammer,
        ids.warehouse,
        utc("2026-02-02T09:00:00.000Z"),
        utc("2026-02-02T09:00:01.000Z"),
        ids.manager,
        ids.hammer,
        ids.kaunas,
        ids.vilnius,
        ids.jonas,
        effectiveAt,
        recordedAt,
        ids.manager,
        ids.hammer,
        ids.warehouse,
        ids.kaunas,
        ids.aiste,
        effectiveAt,
        recordedAt,
        ids.manager,
      ],
    );

    const current = await getCurrentLocations({ itemIds: [ids.hammer] });
    expect(current).toEqual([
      expect.objectContaining({
        locationId: ids.vilnius,
        employeeId: ids.jonas,
        quantity: 1,
      }),
    ]);
  });

  it("treats a calendar day as the end of that day in Europe/Vilnius", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-03-28T21:59:59.999Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 2,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-03-28T22:00:00.000Z"),
    });

    const onMarch28 = await getLocationsOnDate("2026-03-28", { itemIds: [ids.helmet] });
    expect(onMarch28).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 5 }),
    ]);

    const onMarch29 = await getLocationsOnDate("2026-03-29", { itemIds: [ids.helmet] });
    expect(onMarch29).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 3 }),
        expect.objectContaining({ locationId: ids.vilnius, quantity: 2 }),
      ]),
    );
  });

  it("includes a late movement on the daylight-saving spring day", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-03-29T20:59:59.999Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 1,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-03-29T21:00:00.000Z"),
    });

    const onMarch29 = await getLocationsOnDate("2026-03-29", { itemIds: [ids.helmet] });
    expect(onMarch29).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 5 }),
    ]);
  });

  it("includes a late movement on the daylight-saving autumn day", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-10-25T21:59:59.999Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 1,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      effectiveAt: utc("2026-10-25T22:00:00.000Z"),
    });

    const onOct25 = await getLocationsOnDate("2026-10-25", { itemIds: [ids.helmet] });
    expect(onOct25).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 5 }),
    ]);
  });

  it("keeps an individual item in one place with quantity 1 and records the holder", async () => {
    await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-02T09:00:00.000Z"),
    });
    await expectMovementError(
      receive(ids.manager, {
        itemId: ids.hammer,
        quantity: 1,
        toLocationId: ids.vilnius,
        effectiveAt: utc("2026-02-03T09:00:00.000Z"),
      }),
      "individual_location",
    );
    await expectMovementError(
      receive(ids.manager, {
        itemId: ids.hammer,
        quantity: 2,
        toLocationId: ids.warehouse,
        effectiveAt: utc("2026-02-03T09:00:00.000Z"),
      }),
      "individual_quantity",
    );

    await move(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-02-12T11:10:00.000Z"),
    });

    const current = await getCurrentLocations({ itemIds: [ids.hammer] });
    expect(current).toEqual([
      expect.objectContaining({
        locationId: ids.vilnius,
        quantity: 1,
        employeeId: ids.jonas,
        employeeName: "Jonas Petrauskas",
      }),
    ]);
  });

  it("refuses archived items, locations and employees, future dates, and same-location moves", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });

    await pool.query("update items set archived = 1 where id = ?", [ids.helmet]);
    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
      }),
      "archived",
    );
    await pool.query("update items set archived = 0 where id = ?", [ids.helmet]);

    await pool.query("update locations set archived = 1 where id = ?", [ids.vilnius]);
    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
      }),
      "archived",
    );
    await pool.query("update locations set archived = 0 where id = ?", [ids.vilnius]);

    await pool.query("update employees set archived = 1 where id = ?", [ids.jonas]);
    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        employeeId: ids.jonas,
      }),
      "archived",
    );
    await pool.query("update employees set archived = 0 where id = ?", [ids.jonas]);

    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.warehouse,
      }),
      "same_location",
    );

    await expectMovementError(
      move(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        effectiveAt: new Date(Date.now() + 60_000),
      }),
      "future_date",
    );
  });

  it("refuses a return that does not go from a site to the warehouse", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 2,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    await expectMovementError(
      returnItem(ids.manager, {
        itemId: ids.helmet,
        quantity: 1,
        fromLocationId: ids.vilnius,
        toLocationId: ids.kaunas,
      }),
      "invalid_return",
    );
  });

  it("filters history, last-moved dates, and period movements without dropping corrections", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 10,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
    const outbound = await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    });
    await correct(ids.manager, { movementId: outbound.id });

    const siteHistory = await getSiteHistory(ids.vilnius);
    expect(siteHistory.some((row) => row.id === outbound.id)).toBe(true);

    const employeeHistory = await getEmployeeHistory(ids.jonas);
    expect(employeeHistory.some((row) => row.employeeId === ids.jonas)).toBe(true);

    const period = await getMovementsInPeriod("2026-02-01", "2026-02-28", {
      itemIds: [ids.helmet],
    });
    expect(period.map((row) => row.type)).toEqual(
      expect.arrayContaining(["receive", "move", "correction"]),
    );

    const lastMoved = await getLastMovedAt([ids.helmet]);
    expect(lastMoved[0]?.lastMovedAt?.toISOString()).toBe("2026-02-12T11:00:00.000Z");
  });
});
