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
  type BalanceFilters,
  type LocationBalance,
  type MovementHistoryRow,
} from "@/lib/balances";
import { replayLedger } from "@/lib/ledger";
import { correct, move, receive, returnItem, use as recordUse } from "@/lib/movements";
import { resolveAsOfInstant } from "@/lib/timezone";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";

type ItemRow = {
  id: string;
  kind: "individual" | "quantity";
  inventoryNumber: string;
  name: string;
  serialNumber: string | null;
  unit: string;
  purchaseValue: string | null;
  archived: boolean;
};

type LocationRow = {
  id: string;
  name: string;
  kind: "warehouse" | "site";
  archived: boolean;
};

type MovementRow = {
  id: string;
  type: string;
  itemId: string;
  quantity: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  recordedBy: string;
  correctsMovementId: string | null;
  note: string | null;
};

function mulberry32(seed: number) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let next = Math.imul(state ^ (state >>> 15), 1 | state);
    next ^= next + Math.imul(next ^ (next >>> 7), 61 | next);
    return ((next ^ (next >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, values: T[]): T {
  return values[Math.floor(random() * values.length)]!;
}

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function normalizeLocations(rows: LocationBalance[]) {
  return rows.map((row) => ({
    ...row,
    lastMovedAt: row.lastMovedAt?.toISOString() ?? null,
  }));
}

function normalizeHistory(rows: MovementHistoryRow[]) {
  return rows.map((row) => ({
    ...row,
    effectiveAt: row.effectiveAt.toISOString(),
    recordedAt: row.recordedAt.toISOString(),
  }));
}

async function loadAll(pool: mysql.Pool) {
  const [itemRows] = await pool.query<mysql.RowDataPacket[]>("select * from items");
  const [locationRows] = await pool.query<mysql.RowDataPacket[]>("select * from locations");
  const [employeeRows] = await pool.query<mysql.RowDataPacket[]>("select * from employees");
  const [movementRows] = await pool.query<mysql.RowDataPacket[]>("select * from movements");
  const [userRows] = await pool.query<mysql.RowDataPacket[]>("select * from `user`");

  const items: ItemRow[] = itemRows.map((row) => ({
    id: String(row.id),
    kind: row.kind,
    inventoryNumber: String(row.inventory_number),
    name: String(row.name),
    serialNumber: row.serial_number == null ? null : String(row.serial_number),
    unit: String(row.unit),
    purchaseValue: row.purchase_value == null ? null : String(row.purchase_value),
    archived: asBool(row.archived),
  }));
  const locations: LocationRow[] = locationRows.map((row) => ({
    id: String(row.id),
    name: String(row.name),
    kind: row.kind,
    archived: asBool(row.archived),
  }));
  const employees = new Map(
    employeeRows.map((row) => [String(row.id), String(row.name)]),
  );
  const users = new Map(userRows.map((row) => [String(row.id), String(row.name)]));
  const movements: MovementRow[] = movementRows.map((row) => ({
    id: String(row.id),
    type: String(row.type),
    itemId: String(row.item_id),
    quantity: Number(row.quantity),
    fromLocationId: row.from_location_id == null ? null : String(row.from_location_id),
    toLocationId: row.to_location_id == null ? null : String(row.to_location_id),
    employeeId: row.employee_id == null ? null : String(row.employee_id),
    effectiveAt: new Date(row.effective_at),
    recordedAt: new Date(row.recorded_at),
    recordedBy: String(row.recorded_by),
    correctsMovementId:
      row.corrects_movement_id == null ? null : String(row.corrects_movement_id),
    note: row.note == null ? null : String(row.note),
  }));
  return { items, locations, employees, users, movements };
}

function matchesSearch(item: ItemRow, search: string | undefined): boolean {
  if (!search) return true;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [item.inventoryNumber, item.name, item.serialNumber ?? ""]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

async function oldLocationsAt(
  pool: mysql.Pool,
  asOf: Date,
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  const { items, locations, employees, movements } = await loadAll(pool);
  const selectedItems = items.filter((item) => {
    if (filters?.itemIds && !filters.itemIds.includes(item.id)) return false;
    if (filters?.kinds && !filters.kinds.includes(item.kind)) return false;
    if (filters?.includeArchivedItems === false && item.archived) return false;
    return matchesSearch(item, filters?.search);
  });
  const selectedIds = new Set(selectedItems.map((item) => item.id));
  const locationMap = new Map(locations.map((row) => [row.id, row]));
  const eventsByItem = new Map<string, MovementRow[]>();
  for (const movement of movements) {
    if (!selectedIds.has(movement.itemId)) continue;
    if (movement.effectiveAt.getTime() > asOf.getTime()) continue;
    const list = eventsByItem.get(movement.itemId) ?? [];
    list.push(movement);
    eventsByItem.set(movement.itemId, list);
  }

  const rows: LocationBalance[] = [];
  for (const item of selectedItems) {
    const { snapshot } = replayLedger(
      (eventsByItem.get(item.id) ?? []).map((movement) => ({
        id: movement.id,
        quantity: movement.quantity,
        fromLocationId: movement.fromLocationId,
        toLocationId: movement.toLocationId,
        employeeId: movement.employeeId,
        effectiveAt: movement.effectiveAt,
        recordedAt: movement.recordedAt,
      })),
      item.kind,
      { stopOnFailure: false },
    );

    for (const [locationId, quantity] of snapshot.balances) {
      if (quantity <= 0) continue;
      const location = locationMap.get(locationId);
      if (!location) continue;
      if (filters?.locationIds && !filters.locationIds.includes(locationId)) continue;
      if (filters?.includeArchivedLocations === false && location.archived) continue;
      const employeeId = item.kind === "individual" ? snapshot.holderEmployeeId : null;
      if (filters?.employeeIds) {
        if (!employeeId || !filters.employeeIds.includes(employeeId)) continue;
      }
      rows.push({
        itemId: item.id,
        inventoryNumber: item.inventoryNumber,
        name: item.name,
        serialNumber: item.serialNumber,
        kind: item.kind,
        unit: item.unit,
        purchaseValue: item.purchaseValue,
        archived: item.archived,
        locationId,
        locationName: location.name,
        locationKind: location.kind,
        locationArchived: location.archived,
        quantity,
        employeeId,
        employeeName: employeeId ? (employees.get(employeeId) ?? null) : null,
        lastMovedAt: snapshot.lastMovedAt,
      });
    }
  }

  rows.sort((a, b) => {
    const byNumber = a.inventoryNumber.localeCompare(b.inventoryNumber);
    if (byNumber !== 0) return byNumber;
    return a.locationName.localeCompare(b.locationName);
  });
  return rows;
}

async function insertMovement(
  pool: mysql.Pool,
  row: {
    id: string;
    type: string;
    itemId: string;
    quantity: number;
    fromLocationId: string | null;
    toLocationId: string | null;
    employeeId: string | null;
    effectiveAt: Date;
    recordedAt: Date;
    correctsMovementId?: string | null;
    note?: string | null;
  },
) {
  await pool.query(
    `insert into movements
      (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
       effective_at, recorded_at, recorded_by, corrects_movement_id, note)
     values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [
      row.id,
      row.type,
      row.itemId,
      row.quantity,
      row.fromLocationId,
      row.toLocationId,
      row.employeeId,
      row.effectiveAt,
      row.recordedAt,
      ids.manager,
      row.correctsMovementId ?? null,
      row.note ?? null,
    ],
  );
}

async function seedRandomHistory(pool: mysql.Pool, seed: number) {
  const random = mulberry32(seed);
  const now = utc("2026-01-01T00:00:00.000Z");
  const extraItems = [
    {
      id: "10000000-0000-4000-8000-000000000201",
      kind: "quantity" as const,
      inventory: "EQ-R-201",
      name: "Random cable",
    },
    {
      id: "10000000-0000-4000-8000-000000000202",
      kind: "individual" as const,
      inventory: "EQ-R-202",
      name: "Random drill",
    },
    {
      id: "10000000-0000-4000-8000-000000000203",
      kind: "quantity" as const,
      inventory: "EQ-R-203",
      name: "Random helmets",
    },
  ];
  for (const item of extraItems) {
    await pool.query(
      `insert into items
        (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
       values (?, ?, ?, ?, null, 'pcs', 5.00, 0, ?, ?)`,
      [item.id, item.kind, item.inventory, item.name, now, now],
    );
  }

  await receive(ids.manager, {
    itemId: extraItems[0]!.id,
    quantity: 80,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-01T08:00:00.000Z"),
  });
  await receive(ids.manager, {
    itemId: extraItems[1]!.id,
    quantity: 1,
    toLocationId: ids.warehouse,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-01T08:05:00.000Z"),
  });
  await receive(ids.manager, {
    itemId: extraItems[2]!.id,
    quantity: 40,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-01T08:10:00.000Z"),
  });

  const sites = [ids.vilnius, ids.kaunas];
  const people = [ids.jonas, ids.aiste];
  for (let step = 0; step < 18; step += 1) {
    const day = 2 + Math.floor(random() * 20);
    const hour = 8 + Math.floor(random() * 8);
    const effectiveAt = utc(
      `2026-02-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:00:00.000Z`,
    );
    const quantityItem = pick(random, [extraItems[0]!.id, extraItems[2]!.id]);
    const current = await getCurrentLocations({ itemIds: [quantityItem] });
    const source = current.find((row) => row.quantity > 1);
    if (!source) continue;
    const qty = 1 + Math.floor(random() * Math.min(5, source.quantity - 1));
    const destination =
      source.locationId === ids.warehouse ? pick(random, sites) : ids.warehouse;
    try {
      if (destination === ids.warehouse) {
        await returnItem(ids.manager, {
          itemId: quantityItem,
          quantity: qty,
          fromLocationId: source.locationId,
          toLocationId: ids.warehouse,
          employeeId: pick(random, people),
          effectiveAt,
        });
      } else {
        await move(ids.manager, {
          itemId: quantityItem,
          quantity: qty,
          fromLocationId: source.locationId,
          toLocationId: destination,
          employeeId: pick(random, people),
          effectiveAt,
        });
      }
    } catch {
      // The random date can land before stock exists. Skip that step.
    }
  }

  const firstDrillMove = await move(ids.manager, {
    itemId: extraItems[1]!.id,
    quantity: 1,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-12T10:00:00.000Z"),
  });
  await returnItem(ids.manager, {
    itemId: extraItems[1]!.id,
    quantity: 1,
    fromLocationId: ids.vilnius,
    toLocationId: ids.warehouse,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-18T16:00:00.000Z"),
  });
  const laterDrillMove = await move(ids.manager, {
    itemId: extraItems[1]!.id,
    quantity: 1,
    fromLocationId: ids.warehouse,
    toLocationId: ids.kaunas,
    employeeId: ids.aiste,
    effectiveAt: utc("2026-03-04T09:00:00.000Z"),
  });
  if (random() > 0.3) {
    await correct(ids.manager, {
      movementId: laterDrillMove.id,
      note: "Random correction of the Kaunas drill move",
    });
  }

  await move(ids.manager, {
    itemId: extraItems[0]!.id,
    quantity: 3,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-08T09:00:00.000Z"),
    note: "Backdated after later random moves",
  });

  await receive(ids.manager, {
    itemId: extraItems[2]!.id,
    quantity: 10,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-14T11:00:00.000Z"),
  });
  const tiedAt = utc("2026-02-14T12:00:00.000Z");
  await insertMovement(pool, {
    id: `tie-a-${seed}`,
    type: "move",
    itemId: extraItems[2]!.id,
    quantity: 2,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: tiedAt,
    recordedAt: utc("2026-02-14T12:00:01.000Z"),
    note: "Tied effective time, earlier record",
  });
  await insertMovement(pool, {
    id: `tie-b-${seed}`,
    type: "move",
    itemId: extraItems[2]!.id,
    quantity: 2,
    fromLocationId: ids.warehouse,
    toLocationId: ids.kaunas,
    employeeId: ids.aiste,
    effectiveAt: tiedAt,
    recordedAt: utc("2026-02-14T12:00:02.000Z"),
    note: "Tied effective time, later record",
  });

  try {
    await recordUse(ids.manager, {
      itemId: extraItems[0]!.id,
      quantity: 1,
      fromLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAt: utc("2026-03-06T11:00:00.000Z"),
    });
  } catch {
    // Vilnius may not hold cable on that date.
  }

  void firstDrillMove;
}

async function expectSameLocations(
  pool: mysql.Pool,
  date: Date | string,
  filters?: BalanceFilters,
) {
  const asOf = resolveAsOfInstant(date);
  const [oldRows, newRows] = await Promise.all([
    oldLocationsAt(pool, asOf, filters),
    typeof date === "string" || date instanceof Date
      ? getLocationsOnDate(date, filters)
      : getLocationsOnDate(asOf, filters),
  ]);
  expect(normalizeLocations(newRows)).toEqual(normalizeLocations(oldRows));
}

describe("SQL balance reads", () => {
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

  it("matches the old replay on random histories with ties, corrections, and backdated moves", async () => {
    for (const seed of [7, 19, 41, 83]) {
      await clearAppTables(pool);
      await seedBaseRecords(pool);
      await seedRandomHistory(pool, seed);

      await expectSameLocations(pool, "2026-02-01");
      await expectSameLocations(pool, "2026-02-14");
      await expectSameLocations(pool, "2026-02-28");
      await expectSameLocations(pool, "2026-03-10");
      await expectSameLocations(pool, "2026-02-14", {
        locationIds: [ids.vilnius],
      });
      await expectSameLocations(pool, "2026-03-10", {
        employeeIds: [ids.jonas],
      });
      await expectSameLocations(pool, "2026-03-10", {
        kinds: ["individual"],
        search: "drill",
      });
      await expectSameLocations(pool, "2026-03-10", {
        includeArchivedItems: false,
        includeArchivedLocations: false,
      });

      const current = await getCurrentLocations();
      const oldCurrent = await oldLocationsAt(pool, new Date("2026-12-31T00:00:00.000Z"));
      expect(normalizeLocations(current)).toEqual(normalizeLocations(oldCurrent));

      const lastMoved = await getLastMovedAt();
      const { items, movements } = await loadAll(pool);
      const expectedLast = items
        .map((item) => {
          const times = movements
            .filter((movement) => movement.itemId === item.id)
            .map((movement) => movement.effectiveAt.getTime());
          return {
            itemId: item.id,
            lastMovedAt: times.length ? new Date(Math.max(...times)).toISOString() : null,
          };
        })
        .sort((a, b) => a.itemId.localeCompare(b.itemId));
      expect(
        lastMoved.map((row) => ({
          itemId: row.itemId,
          lastMovedAt: row.lastMovedAt?.toISOString() ?? null,
        })),
      ).toEqual(expectedLast);

      const itemHistory = await getItemHistory(extraItemId);
      expect(itemHistory.map((row) => row.effectiveAt.getTime())).toEqual(
        [...itemHistory]
          .sort((a, b) => a.effectiveAt.getTime() - b.effectiveAt.getTime())
          .map((row) => row.effectiveAt.getTime()),
      );
      const siteHistory = await getSiteHistory(ids.vilnius);
      const employeeHistory = await getEmployeeHistory(ids.jonas);
      const period = await getMovementsInPeriod("2026-02-01", "2026-03-10");
      expect(siteHistory.every((row) => row.fromLocationId === ids.vilnius || row.toLocationId === ids.vilnius)).toBe(true);
      expect(employeeHistory.every((row) => row.employeeId === ids.jonas)).toBe(true);
      expect(period.length).toBeGreaterThan(0);
      expect(normalizeHistory(itemHistory).length).toBeGreaterThan(0);
    }
  });
});

const extraItemId = "10000000-0000-4000-8000-000000000201";
