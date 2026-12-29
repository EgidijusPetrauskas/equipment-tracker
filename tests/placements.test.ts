import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, expect, it } from "vitest";
import { replayLedger, type LedgerEvent } from "@/lib/ledger";
import { correct, MovementError } from "@/lib/movements";
import { listPlacements } from "@/lib/placements";
import { RECORDED_TYPES, SUBJECTS, type Subject } from "@/lib/subjects";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { record } from "./movement-helpers";

const PLACES = [ids.warehouse, ids.vilnius, ids.kaunas];
const PEOPLE = [ids.jonas, ids.aiste];
const RECORDS: Record<Subject, string[]> = {
  equipment: [ids.hammer, ids.grinder, ids.ladder],
  employee: PEOPLE,
};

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

function randomFrom(seed: number) {
  let state = seed;
  return (limit: number) => {
    state = (state * 48271) % 2147483647;
    return state % limit;
  };
}

async function eventsOf(subject: Subject, id: string): Promise<LedgerEvent[]> {
  const [rows] = await pool.query<mysql.RowDataPacket[]>(
    `select id, from_location_id as fromLocationId, to_location_id as toLocationId,
       employee_id as employeeId, effective_at as effectiveAt, recorded_at as recordedAt
     from movements where ${subject === "equipment" ? "item_id" : "moved_employee_id"} = ?`,
    [id],
  );
  return rows as LedgerEvent[];
}

it.each([11, 23, 47])("reads the same places in SQL as a replay of the history, seed %i", async (seed) => {
  const next = randomFrom(seed);
  const start = Date.UTC(2026, 1, 1, 8);
  const saved: string[] = [];
  let refused = 0;

  for (let step = 0; step < 90; step += 1) {
    const subject = SUBJECTS[next(2)]!;
    const id = RECORDS[subject][next(RECORDS[subject].length)]!;
    const { state } = replayLedger(await eventsOf(subject, id));
    try {
      if (saved.length > 5 && next(5) === 0) {
        saved.push((await correct(ids.manager, { movementId: saved[next(saved.length)]! })).id);
        continue;
      }
      const types = RECORDED_TYPES[subject].filter((type) => type !== "receive");
      const type = state.locationId ? types[next(types.length)]! : "receive";
      const to =
        type === "use"
          ? null
          : type === "return"
            ? ids.warehouse
            : type === "repair" || type === "repair_done"
              ? state.locationId
              : PLACES[next(3)]!;
      const holder =
        subject === "equipment" && to !== ids.warehouse && next(2) === 0 ? PEOPLE[next(2)] : null;
      const minutes = next(4) === 0 ? next(step + 1) : step;
      const movement = await record(
        type,
        { subject, id },
        type === "receive" ? null : state.locationId,
        to,
        new Date(start + minutes * 60_000).toISOString(),
        { employeeId: holder },
      );
      saved.push(movement.id);
    } catch (error) {
      if (!(error instanceof MovementError)) throw error;
      refused += 1;
    }
  }
  expect(saved.length).toBeGreaterThan(20);
  expect(refused).toBeGreaterThan(0);

  for (const minutes of [0, 15, 45, 90]) {
    const asOf = new Date(start + minutes * 60_000);
    for (const subject of SUBJECTS) {
      const rows = await listPlacements(subject, { asOf });
      for (const row of rows) {
        const events = (await eventsOf(subject, row.id)).filter(
          (event) => event.effectiveAt <= asOf,
        );
        const { state, failure } = replayLedger(events);
        expect(failure).toBeNull();
        expect({
          locationId: row.locationId,
          employeeId: row.holderId,
        }).toEqual({ locationId: state.locationId, employeeId: state.employeeId });
      }
    }
  }
});

it("filters by site, by employee, and by having no site", async () => {
  await record("receive", { subject: "equipment", id: ids.hammer }, null, ids.vilnius, undefined, {
    employeeId: ids.jonas,
  });
  await record("receive", { subject: "equipment", id: ids.grinder }, null, ids.warehouse);
  const found = async (filters: Parameters<typeof listPlacements>[1]) =>
    (await listPlacements("equipment", filters)).map((row) => row.id);

  expect(await found({ place: ids.vilnius })).toEqual([ids.hammer]);
  expect(await found({ place: "none" })).toEqual([ids.ladder]);
  expect(await found({ placedOnly: true })).toEqual([ids.hammer, ids.grinder]);
  expect(await found({ holderId: ids.jonas })).toEqual([ids.hammer]);
  expect(await found({ holderId: ids.aiste })).toEqual([]);
  expect(await found({ search: "gbh-220" })).toEqual([ids.hammer]);
  expect(await found({ search: "100%" })).toEqual([]);
  expect(await found({ ids: [] })).toEqual([]);
});
