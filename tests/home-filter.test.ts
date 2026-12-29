import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { chosenHomeSite, loadHomeSite, sortHomePlaces } from "@/lib/home-filter";
import { RECORD_PAGE_SIZE } from "@/lib/paging";
import { listPlaceOptions } from "@/lib/records";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";
import { item, person, place, record } from "./movement-helpers";

describe("home site filter", () => {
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

  it("sorts site choices in the reader's language", () => {
    const places = [
      { id: "warehouse", name: "Sandėlis", kind: "warehouse" as const },
      { id: "s", name: "Siauliai", kind: "site" as const },
      { id: "sh", name: "Šiauliai", kind: "site" as const },
      { id: "z", name: "Zarasai", kind: "site" as const },
      { id: "zh", name: "Žagarė", kind: "site" as const },
    ];
    expect(sortHomePlaces(places, "lt").map((place) => place.name)).toEqual([
      "Sandėlis",
      "Siauliai",
      "Šiauliai",
      "Zarasai",
      "Žagarė",
    ]);
    expect(sortHomePlaces(places, "en").map((place) => place.name)).toEqual([
      "Sandėlis",
      "Siauliai",
      "Šiauliai",
      "Žagarė",
      "Zarasai",
    ]);
  });

  it("accepts only an active place from the home URL", async () => {
    const places = await listPlaceOptions();
    expect(places.map((place) => place.id)).toEqual([
      ids.warehouse,
      ids.kaunas,
      ids.vilnius,
    ]);
    expect(chosenHomeSite("", places)).toBeNull();
    expect(chosenHomeSite("  ", places)).toBeNull();
    expect(chosenHomeSite("not-a-site", places)).toBeNull();
    expect(chosenHomeSite(ids.vilnius, places)).toBe(ids.vilnius);
    expect(chosenHomeSite(` ${ids.warehouse} `, places)).toBe(ids.warehouse);

    await pool.query("update locations set archived = 1 where id = ?", [ids.kaunas]);
    const active = await listPlaceOptions();
    expect(chosenHomeSite(ids.kaunas, active)).toBeNull();
  });

  it("shows equipment and employees at the chosen site, including repair and who has the item", async () => {
    await place(item(ids.hammer), ids.vilnius, "2026-02-01T08:00:00.000Z", {
      employeeId: ids.jonas,
    });
    await place(item(ids.grinder), ids.warehouse);
    await place(person(ids.jonas), ids.vilnius);
    await place(person(ids.aiste), ids.kaunas);
    await record("repair", item(ids.hammer), ids.vilnius, null, "2026-02-02T08:00:00.000Z");

    const atVilnius = await loadHomeSite(ids.vilnius, "", { equipment: 1, employees: 1 });
    expect(atVilnius.equipment.rows.map((row) => row.id)).toEqual([ids.hammer]);
    expect(atVilnius.equipment.rows[0]).toMatchObject({
      locationId: ids.vilnius,
      holderId: ids.jonas,
      holderName: "Jonas Petrauskas",
      inRepair: true,
    });
    expect(atVilnius.employees.rows.map((row) => row.id)).toEqual([ids.jonas]);

    const atWarehouse = await loadHomeSite(ids.warehouse, "", {
      equipment: 1,
      employees: 1,
    });
    expect(atWarehouse.equipment.rows.map((row) => row.id)).toEqual([ids.grinder]);
    expect(atWarehouse.employees.rows).toEqual([]);
  });

  it("keeps search inside the chosen site", async () => {
    await place(item(ids.hammer), ids.vilnius);
    await place(item(ids.grinder), ids.kaunas);
    await place(person(ids.jonas), ids.vilnius);
    await place(person(ids.aiste), ids.kaunas);

    const found = await loadHomeSite(ids.vilnius, "hammer", {
      equipment: 1,
      employees: 1,
    });
    expect(found.equipment.rows.map((row) => row.id)).toEqual([ids.hammer]);
    expect(found.employees.rows).toEqual([]);

    const otherSite = await loadHomeSite(ids.kaunas, "hammer", {
      equipment: 1,
      employees: 1,
    });
    expect(otherSite.equipment.total).toBe(0);
    expect(otherSite.employees.total).toBe(0);

    const personAtVilnius = await loadHomeSite(ids.vilnius, "Jonas", {
      equipment: 1,
      employees: 1,
    });
    expect(personAtVilnius.employees.rows.map((row) => row.id)).toEqual([ids.jonas]);
    expect(personAtVilnius.equipment.total).toBe(0);
  });

  it("pages a site and stays under a second with 5000 items", async () => {
    const itemCount = 5000;
    const now = utc("2026-01-01T00:00:00.000Z");
    const itemKey = (index: number) => `home-item-${index}`;
    await pool.query(
      "insert into items (id, inventory_number, name, purchase_value, archived, created_at, updated_at) values ?",
      [
        Array.from({ length: itemCount }, (_, index) => [
          itemKey(index),
          `EQ-H-${index}`,
          `Home item ${index}`,
          1,
          false,
          now,
          now,
        ]),
      ],
    );
    const movementRows = Array.from({ length: itemCount }, (_, index) => [
      `mhome-${String(index).padStart(8, "0")}`,
      "receive",
      itemKey(index),
      null,
      ids.vilnius,
      now,
      now,
      ids.manager,
    ]);
    for (let offset = 0; offset < movementRows.length; offset += 1000) {
      await pool.query(
        `insert into movements
          (id, type, item_id, from_location_id, to_location_id, effective_at, recorded_at, recorded_by)
         values ?`,
        [movementRows.slice(offset, offset + 1000)],
      );
    }

    const started = Date.now();
    const first = await loadHomeSite(ids.vilnius, "", { equipment: 1, employees: 1 });
    const elapsedMs = Date.now() - started;
    expect(first.equipment.total).toBe(itemCount);
    expect(first.equipment.rows).toHaveLength(RECORD_PAGE_SIZE);
    expect(first.equipment.pageCount).toBe(itemCount / RECORD_PAGE_SIZE);
    expect(elapsedMs).toBeLessThan(1000);

    const second = await loadHomeSite(ids.vilnius, "", { equipment: 2, employees: 1 });
    expect(second.equipment.page).toBe(2);
    expect(second.equipment.rows).toHaveLength(RECORD_PAGE_SIZE);
    expect(second.equipment.rows[0]?.id).not.toBe(first.equipment.rows[0]?.id);

    const searched = await loadHomeSite(ids.vilnius, "Home item 4999", {
      equipment: 1,
      employees: 1,
    });
    expect(searched.equipment.rows.map((row) => row.id)).toEqual([itemKey(4999)]);
  });
});
