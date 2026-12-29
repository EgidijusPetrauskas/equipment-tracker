import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { correct } from "@/lib/movements";
import { getPlacement, listPlacements } from "@/lib/placements";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { expectMovementError, item, move, place, record } from "./movement-helpers";

const hammer = item(ids.hammer);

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

describe("repairs", () => {
  it("keeps the site and the employee, and stays in repair after a move", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z", { employeeId: ids.jonas });
    await record("repair", hammer, ids.vilnius, null, "2026-02-02T08:00:00.000Z");
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
      inRepair: true,
    });

    await move(hammer, ids.vilnius, ids.kaunas, "2026-02-03T08:00:00.000Z", {
      employeeId: ids.aiste,
    });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.kaunas,
      holderId: ids.aiste,
      inRepair: true,
    });

    await record("repair_done", hammer, ids.kaunas, null, "2026-02-04T08:00:00.000Z");
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.kaunas,
      holderId: ids.aiste,
      inRepair: false,
    });
  });

  it("uses the site the item had on a backdated day", async () => {
    await place(hammer, ids.warehouse, "2026-02-01T08:00:00.000Z");
    await move(hammer, ids.warehouse, ids.vilnius, "2026-02-10T08:00:00.000Z");
    const sent = await record("repair", hammer, ids.vilnius, null, "2026-02-05T08:00:00.000Z");
    expect(sent.fromLocationId).toBe(ids.warehouse);
    expect(sent.toLocationId).toBe(ids.warehouse);
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      locationId: ids.vilnius,
      inRepair: true,
    });
    const [onFifth] = await listPlacements("equipment", {
      ids: [ids.hammer],
      asOf: "2026-02-05",
    });
    expect(onFifth).toMatchObject({ locationId: ids.warehouse, inRepair: true });
  });

  it("refuses a second repair, a return when it is not in repair, and a repair with no site", async () => {
    await expectMovementError(
      record("repair", hammer, ids.vilnius, null, "2026-02-01T08:00:00.000Z"),
      "wrong_place",
      /not at a site/,
    );
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      record("repair_done", hammer, ids.vilnius, null, "2026-02-02T08:00:00.000Z"),
      "repair_state",
      /not in repair/,
    );
    await record("repair", hammer, ids.vilnius, null, "2026-02-02T08:00:00.000Z");
    await expectMovementError(
      record("repair", hammer, ids.vilnius, null, "2026-02-03T08:00:00.000Z"),
      "repair_state",
      /already in repair/,
    );
  });

  it("can correct a repair, and refuses a correction that breaks a later repair", async () => {
    await place(hammer, ids.vilnius, "2026-02-01T08:00:00.000Z");
    const sent = await record("repair", hammer, ids.vilnius, null, "2026-02-02T08:00:00.000Z");
    const back = await record("repair_done", hammer, ids.vilnius, null, "2026-02-04T08:00:00.000Z");
    await correct(ids.manager, { movementId: back.id });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({ inRepair: true });

    await expectMovementError(
      correct(ids.manager, { movementId: sent.id }),
      "repair_state",
      /later repair/,
    );
  });

  it("does not offer repair for an employee", async () => {
    await place({ subject: "employee", id: ids.jonas }, ids.vilnius, "2026-02-01T08:00:00.000Z");
    await expectMovementError(
      record("repair", { subject: "employee", id: ids.jonas }, ids.vilnius, null),
      "invalid_input",
    );
  });
});
