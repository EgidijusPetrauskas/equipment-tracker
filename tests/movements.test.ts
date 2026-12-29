import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { correct, MovementError } from "@/lib/movements";
import {
  getPlacement,
  listMovements,
  listPlacements,
  pagePastHoldings,
  pageSubjectHistory,
} from "@/lib/placements";
import type { Subject } from "@/lib/subjects";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";
import { expectMovementError, item, move, person, place, record } from "./movement-helpers";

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

async function placeOn(subject: Subject, id: string, day: string) {
  const [row] = await listPlacements(subject, { ids: [id], asOf: day });
  return row?.locationId ?? null;
}

describe.each([
  { subject: "equipment" as const, id: ids.hammer, table: "items" },
  { subject: "employee" as const, id: ids.jonas, table: "employees" },
])("rules shared by equipment and employees: $subject", ({ subject, id, table }) => {
  const moved = { subject, id };

  it("starts without a site and shows the site for each date", async () => {
    expect(await getPlacement(subject, id)).toMatchObject({
      status: "unset",
      locationId: null,
      lastMovedAt: null,
    });
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    await move(moved, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    await move(moved, ids.vilnius, ids.kaunas, "2026-02-20T08:00:00.000Z");

    expect(await placeOn(subject, id, "2026-01-31")).toBeNull();
    expect(await placeOn(subject, id, "2026-02-09")).toBe(ids.warehouse);
    expect(await placeOn(subject, id, "2026-02-15")).toBe(ids.vilnius);
    expect(await getPlacement(subject, id)).toMatchObject({
      status: "placed",
      locationId: ids.kaunas,
      locationName: "Kaunas fit-out",
    });
  });

  it("cannot be in two places", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      place(moved, ids.vilnius, "2026-02-02T08:00:00.000Z"),
      "wrong_place",
      /already at Main warehouse/,
    );
    await expectMovementError(
      move(moved, ids.kaunas, ids.vilnius, "2026-02-02T08:00:00.000Z"),
      "wrong_place",
      /was not at Kaunas fit-out .* shows Main warehouse/,
    );
  });

  it("accepts a backdated move that fits and refuses one that does not", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    await move(moved, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    expect(await placeOn(subject, id, "2026-02-10")).toBe(ids.vilnius);

    await expectMovementError(
      move(moved, ids.warehouse, ids.kaunas, "2026-02-05T08:00:00.000Z"),
      "wrong_place",
      /later movement/,
    );
    await expectMovementError(
      move(moved, ids.vilnius, ids.kaunas, "2026-02-05T08:00:00.000Z"),
      "wrong_place",
    );
  });

  it("corrects from the original date and keeps both rows", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    const mistaken = await move(moved, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    const correction = await correct(ids.manager, {
      movementId: mistaken.id,
      note: "Wrong site",
    });

    expect(correction).toMatchObject({
      type: "correction",
      correctsMovementId: mistaken.id,
      fromLocationId: ids.vilnius,
      toLocationId: ids.warehouse,
      effectiveAt: mistaken.effectiveAt,
    });
    expect(await placeOn(subject, id, "2026-02-10")).toBe(ids.warehouse);
    const history = await pageSubjectHistory(subject, id);
    expect(history.rows.map((row) => row.id)).toEqual(
      expect.arrayContaining([mistaken.id, correction.id]),
    );
    await expectMovementError(
      correct(ids.manager, { movementId: mistaken.id }),
      "already_corrected",
    );
  });

  it("lets a correction be corrected, which restores the original", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    const original = await move(moved, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    const first = await correct(ids.manager, { movementId: original.id });
    await correct(ids.manager, { movementId: first.id });
    expect(await getPlacement(subject, id)).toMatchObject({ locationId: ids.vilnius });
  });

  it("refuses a correction while a later movement depends on it", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    const outbound = await move(moved, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    await move(moved, ids.vilnius, ids.kaunas, "2026-02-11T08:00:00.000Z");
    await expectMovementError(
      correct(ids.manager, { movementId: outbound.id }),
      "wrong_place",
      /later movement/,
    );
  });

  it("reads as ended after an employee leaves, also when that was corrected back and forth", async () => {
    if (subject === "equipment") {
      await place(moved, ids.kaunas, "2026-02-01T08:00:00.000Z");
      await expectMovementError(
        record("use", moved, ids.kaunas, null, "2026-02-10T08:00:00.000Z"),
        "invalid_input",
      );
      return;
    }
    await place(moved, ids.kaunas, "2026-02-01T08:00:00.000Z");
    const ended = await record("use", moved, ids.kaunas, null, "2026-02-10T08:00:00.000Z");
    expect(await getPlacement(subject, id)).toMatchObject({ status: "ended" });
    const undone = await correct(ids.manager, { movementId: ended.id });
    expect(await getPlacement(subject, id)).toMatchObject({ status: "placed" });
    await correct(ids.manager, { movementId: undone.id });
    expect(await getPlacement(subject, id)).toMatchObject({ status: "ended" });
  });

  it("reads as not set after its first movement is corrected", async () => {
    const first = await place(moved, ids.kaunas, "2026-02-01T08:00:00.000Z");
    await correct(ids.manager, { movementId: first.id });
    expect(await getPlacement(subject, id)).toMatchObject({ status: "unset" });
    await place(moved, ids.vilnius, "2026-02-01T08:00:00.000Z");
    expect(await getPlacement(subject, id)).toMatchObject({ locationId: ids.vilnius });
  });

  it("saves only one of two moves made at the same moment", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    const results = await Promise.allSettled([
      move(moved, ids.warehouse, ids.vilnius),
      move(moved, ids.warehouse, ids.kaunas),
    ]);
    const refused = results.filter((result) => result.status === "rejected");
    expect(refused).toHaveLength(1);
    expect(refused[0]!.reason).toBeInstanceOf(MovementError);
    expect((await pageSubjectHistory(subject, id)).total).toBe(2);
  });

  it("uses the id to order movements with the same times", async () => {
    const column = subject === "equipment" ? "item_id" : "moved_employee_id";
    const at = new Date("2026-02-12T11:00:00.000Z");
    const early = new Date("2026-02-01T11:00:00.000Z");
    await pool.query(
      `insert into movements
        (id, type, ${column}, from_location_id, to_location_id, effective_at, recorded_at, recorded_by)
       values
        ('m-first', 'receive', ?, null, ?, ?, ?, ?),
        ('m-b', 'move', ?, ?, ?, ?, ?, ?),
        ('m-a', 'move', ?, ?, ?, ?, ?, ?)`,
      [
        id, ids.warehouse, early, early, ids.manager,
        id, ids.kaunas, ids.vilnius, at, at, ids.manager,
        id, ids.warehouse, ids.kaunas, at, at, ids.manager,
      ],
    );
    expect(await getPlacement(subject, id)).toMatchObject({ locationId: ids.vilnius });
    await move(moved, ids.vilnius, ids.warehouse, "2026-02-13T11:00:00.000Z");
  });

  it.each([
    ["an ordinary day", "2026-03-10", "2026-03-10T21:59:59.999Z", "2026-03-10T22:00:00.000Z"],
    ["the spring clock change", "2026-03-29", "2026-03-29T20:59:59.999Z", "2026-03-29T21:00:00.000Z"],
    ["the autumn clock change", "2026-10-25", "2026-10-25T21:59:59.999Z", "2026-10-25T22:00:00.000Z"],
  ])("ends a day at midnight in Vilnius on %s", async (_name, day, last, next) => {
    await place(moved, ids.warehouse, last);
    await move(moved, ids.warehouse, ids.vilnius, next);
    expect(await placeOn(subject, id, day)).toBe(ids.warehouse);
  });

  it("refuses archived records and sites, future dates and the same site", async () => {
    await place(moved, ids.warehouse, "2026-02-01T08:00:00.000Z");
    const attempt = () => move(moved, ids.warehouse, ids.vilnius);

    for (const [name, rowId] of [[table, id], ["locations", ids.vilnius]]) {
      await pool.query("update ?? set archived = 1 where id = ?", [name, rowId]);
      await expectMovementError(attempt(), "archived");
      await pool.query("update ?? set archived = 0 where id = ?", [name, rowId]);
    }
    await expectMovementError(move(moved, ids.warehouse, ids.warehouse), "same_location");
    await expectMovementError(
      move(moved, ids.warehouse, ids.vilnius, new Date(Date.now() + 60_000).toISOString()),
      "future_date",
    );
    await expectMovementError(move(moved, ids.warehouse, "missing"), "not_found");
    await expectMovementError(
      record("move", { subject, id: "missing" }, ids.warehouse, ids.vilnius),
      "not_found",
    );
  });
});

describe("equipment and the employee who has it", () => {
  const hammer = item(ids.hammer);

  it("keeps the employee optional when adding and moving", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z", { employeeId: ids.jonas });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
      holderName: "Jonas Petrauskas",
    });
    await move(hammer, ids.vilnius, ids.kaunas, "2026-02-02T08:00:00.000Z");
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.kaunas,
      holderId: null,
    });
  });

  it("clears the employee on a return, and keeps them while the item is in repair", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z", { employeeId: ids.jonas });
    const returned = await record(
      "return", hammer, ids.vilnius, ids.warehouse, "2026-02-02T08:00:00.000Z",
      { employeeId: ids.jonas },
    );
    expect(returned.employeeId).toBeNull();
    expect((await getPlacement("equipment", ids.hammer))?.holderId).toBeNull();

    await move(hammer, ids.warehouse, ids.vilnius, "2026-02-03T08:00:00.000Z", {
      employeeId: ids.jonas,
    });
    const sent = await record("repair", hammer, ids.vilnius, ids.vilnius, "2026-02-04T08:00:00.000Z");
    expect(sent.employeeId).toBe(ids.jonas);
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
      inRepair: true,
    });
  });

  it("still reads an old write-off, and can set that item to a site again", async () => {
    await place(hammer, ids.kaunas, "2026-02-01T08:00:00.000Z");
    await pool.query(
      `insert into movements
        (id, type, item_id, from_location_id, to_location_id, effective_at, recorded_at, recorded_by)
       values (?, 'use', ?, ?, null, ?, ?, ?)`,
      [
        "old-write-off",
        ids.hammer,
        ids.kaunas,
        utc("2026-02-10T08:00:00.000Z"),
        utc("2026-02-10T08:00:00.000Z"),
        ids.manager,
      ],
    );
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      status: "ended",
      locationId: null,
    });
    await place(hammer, ids.vilnius, "2026-02-11T08:00:00.000Z");
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      status: "placed",
      locationId: ids.vilnius,
    });
  });

  it("refuses an employee for equipment in the warehouse", async () => {
    await expectMovementError(
      place(hammer, ids.warehouse, undefined, { employeeId: ids.jonas }),
      "warehouse_holder",
    );
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      move(hammer, ids.vilnius, ids.warehouse, undefined, { employeeId: ids.jonas }),
      "warehouse_holder",
    );
  });

  it("refuses an archived or unknown employee", async () => {
    await pool.query("update employees set archived = 1 where id = ?", [ids.jonas]);
    await expectMovementError(
      place(hammer, ids.vilnius, undefined, { employeeId: ids.jonas }),
      "archived",
      /Jonas Petrauskas is archived/,
    );
    await expectMovementError(
      place(hammer, ids.vilnius, undefined, { employeeId: "missing" }),
      "not_found",
    );
  });

  it("only returns equipment from a site to the warehouse", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      record("return", hammer, ids.vilnius, ids.kaunas),
      "invalid_return",
    );
  });

  it("allows an employee who is set to another site", async () => {
    await place(person(ids.jonas), ids.kaunas, "2026-02-01T08:00:00.000Z");
    await place(hammer, ids.vilnius, "2026-02-02T08:00:00.000Z", { employeeId: ids.jonas });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
    });
    expect(await getPlacement("employee", ids.jonas)).toMatchObject({
      locationId: ids.kaunas,
    });
  });

  it("does not move equipment when its employee moves, or the other way round", async () => {
    await place(person(ids.jonas), ids.vilnius, "2026-02-01T08:00:00.000Z");
    await place(hammer, ids.vilnius, "2026-02-01T09:00:00.000Z", { employeeId: ids.jonas });

    await move(person(ids.jonas), ids.vilnius, ids.kaunas, "2026-02-02T08:00:00.000Z");
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
    });

    await move(hammer, ids.vilnius, ids.warehouse, "2026-02-03T08:00:00.000Z");
    expect(await getPlacement("employee", ids.jonas)).toMatchObject({
      locationId: ids.kaunas,
    });
  });

  it("gives equipment back to the previous employee when a move is corrected", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z", { employeeId: ids.jonas });
    const mistaken = await move(hammer, ids.vilnius, ids.kaunas, "2026-02-02T08:00:00.000Z", {
      employeeId: ids.aiste,
    });
    const correction = await correct(ids.manager, { movementId: mistaken.id });
    expect(correction.employeeId).toBe(ids.jonas);
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
    });
    await correct(ids.manager, { movementId: correction.id });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.kaunas,
      holderId: ids.aiste,
    });
  });

  it("lists what an employee has now and had before", async () => {
    const grinder = item(ids.grinder);
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z", { employeeId: ids.jonas });
    await move(hammer, ids.vilnius, ids.kaunas, "2026-02-05T08:00:00.000Z", {
      employeeId: ids.jonas,
    });
    await record("return", hammer, ids.kaunas, ids.warehouse, "2026-02-10T08:00:00.000Z");
    await place(grinder, ids.kaunas, "2026-02-11T08:00:00.000Z", { employeeId: ids.jonas });
    const mistaken = await place(item(ids.ladder), ids.kaunas, "2026-02-12T08:00:00.000Z", {
      employeeId: ids.jonas,
    });
    await correct(ids.manager, { movementId: mistaken.id });

    const now = await listPlacements("equipment", { holderId: ids.jonas });
    expect(now.map((row) => row.id)).toEqual([ids.grinder]);
    const before = await pagePastHoldings(ids.jonas);
    expect(before.rows).toEqual([
      {
        itemId: ids.hammer,
        inventoryNumber: "EQ-1001",
        name: "Bosch rotary hammer",
        from: new Date("2026-02-01T08:00:00.000Z"),
        until: new Date("2026-02-10T08:00:00.000Z"),
      },
    ]);
    expect((await pagePastHoldings(ids.aiste)).total).toBe(0);
  });
});

describe("employee movements", () => {
  it("has no return and no employee of its own", async () => {
    const jonas = person(ids.jonas);
    await place(jonas, ids.vilnius, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      record("return", jonas, ids.vilnius, ids.warehouse),
      "invalid_input",
    );
    await expectMovementError(
      move(jonas, ids.vilnius, ids.kaunas, undefined, { employeeId: ids.aiste }),
      "invalid_input",
    );
  });

  it("finds both kinds of movement by employee, site, search and period", async () => {
    await place(person(ids.jonas), ids.vilnius, "2026-02-01T08:00:00.000Z");
    await place(item(ids.hammer), ids.vilnius, "2026-02-02T08:00:00.000Z", {
      employeeId: ids.jonas,
    });
    await place(item(ids.grinder), ids.kaunas, "2026-02-03T08:00:00.000Z");

    const found = async (filters: Parameters<typeof listMovements>[0]) =>
      (await listMovements(filters)).map((row) => row.subjectName);
    expect(await found({ employeeId: ids.jonas })).toEqual([
      "Jonas Petrauskas",
      "Bosch rotary hammer",
    ]);
    expect(await found({ locationId: ids.kaunas })).toEqual(["Makita angle grinder"]);
    expect(await found({ search: "jonas" })).toEqual(["Jonas Petrauskas"]);
    expect(await found({ search: "eq-1003" })).toEqual(["Makita angle grinder"]);
    expect(await found({ from: "2026-02-02", to: "2026-02-02" })).toEqual([
      "Bosch rotary hammer",
    ]);
  });
});
