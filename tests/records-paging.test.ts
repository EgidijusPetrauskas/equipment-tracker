import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { recordsHref, RECORD_PAGE_SIZE } from "@/lib/paging";

describe("record list and history paging", () => {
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

  async function insertItems(
    count: number,
    options?: { prefix?: string; kind?: "individual" | "quantity"; archived?: boolean },
  ) {
    const now = new Date("2026-01-01T00:00:00.000Z");
    const prefix = options?.prefix ?? "PG";
    const kind = options?.kind ?? "quantity";
    const archived = options?.archived ? 1 : 0;
    const idOffset =
      prefix === "IND" ? 2000 : prefix === "ARC" ? 1000 : prefix === "BAL" ? 3000 : 0;
    const values: unknown[] = [];
    const placeholders: string[] = [];
    for (let i = 0; i < count; i += 1) {
      const id = `30000000-0000-4000-8000-${String(i + idOffset).padStart(12, "0")}`;
      placeholders.push("(?, ?, ?, ?, null, 'pcs', 1.00, ?, ?, ?)");
      values.push(
        id,
        kind,
        `${prefix}-${String(i).padStart(3, "0")}`,
        `${prefix} item ${i}`,
        archived,
        now,
        now,
      );
    }
    await pool.query(
      `insert into items
        (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
       values ${placeholders.join(",")}`,
      values,
    );
  }

  it("pages equipment in the database and keeps search, type and archived filters", async () => {
    await insertItems(60, { prefix: "PG", kind: "quantity" });
    await insertItems(8, { prefix: "IND", kind: "individual" });
    await insertItems(12, { prefix: "ARC", kind: "quantity", archived: true });

    const { listEquipment } = await import("@/lib/records");

    const page1 = await listEquipment({ page: 1 });
    expect(page1.pageSize).toBe(RECORD_PAGE_SIZE);
    expect(page1.rows).toHaveLength(RECORD_PAGE_SIZE);
    expect(page1.total).toBeGreaterThan(RECORD_PAGE_SIZE);
    expect(page1.page).toBe(1);
    expect(page1.rows.every((row) => row.archived === false)).toBe(true);

    const page2 = await listEquipment({ page: 2 });
    expect(page2.page).toBe(2);
    expect(page2.rows.length).toBeGreaterThan(0);
    const page1Ids = new Set(page1.rows.map((row) => row.id));
    expect(page2.rows.some((row) => page1Ids.has(row.id))).toBe(false);

    const searched = await listEquipment({ search: "PG item 1", page: 1 });
    expect(searched.total).toBeGreaterThan(0);
    expect(searched.rows.every((row) => row.name.includes("PG item 1"))).toBe(true);
    expect(searched.page).toBe(1);

    const searchedPage2 = await listEquipment({ search: "PG-", page: 2 });
    expect(searchedPage2.total).toBe(60);
    expect(searchedPage2.pageCount).toBe(2);
    expect(searchedPage2.rows).toHaveLength(10);
    expect(searchedPage2.rows.every((row) => row.inventoryNumber.startsWith("PG-"))).toBe(
      true,
    );

    const quantityOnly = await listEquipment({ kind: "quantity", search: "PG-", page: 1 });
    expect(quantityOnly.total).toBe(60);
    expect(quantityOnly.rows.every((row) => row.kind === "quantity")).toBe(true);

    const individualOnly = await listEquipment({ kind: "individual", page: 1 });
    expect(individualOnly.rows.every((row) => row.kind === "individual")).toBe(true);
    expect(individualOnly.total).toBeGreaterThanOrEqual(8);

    const archived = await listEquipment({ archived: true, search: "ARC-", page: 1 });
    expect(archived.total).toBe(12);
    expect(archived.rows.every((row) => row.archived)).toBe(true);

    const pastEnd = await listEquipment({ search: "PG-", page: 9 });
    expect(pastEnd.page).toBe(2);
    expect(pastEnd.rows).toHaveLength(10);
  });

  it("loads balances only for the equipment on the current page", async () => {
    await insertItems(55, { prefix: "BAL", kind: "quantity" });
    const now = new Date("2026-02-01T08:00:00.000Z");
    await pool.query(
      `insert into movements
        (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
         effective_at, recorded_at, recorded_by, corrects_movement_id, note)
       values (?, 'receive', ?, 4, null, ?, null, ?, ?, ?, null, null)`,
      [
        "bal-receive-0001",
        "30000000-0000-4000-8000-000000003000",
        ids.warehouse,
        now,
        now,
        ids.manager,
      ],
    );

    const { listEquipment } = await import("@/lib/records");
    const page1 = await listEquipment({ search: "BAL-", page: 1 });
    const first = page1.rows.find(
      (row) => row.id === "30000000-0000-4000-8000-000000003000",
    );
    expect(first?.totalQuantity).toBe(4);
    expect(page1.rows).toHaveLength(50);

    const page2 = await listEquipment({ search: "BAL-", page: 2 });
    expect(page2.rows).toHaveLength(5);
    expect(page2.rows.every((row) => row.totalQuantity === 0)).toBe(true);
  });

  it("pages sites and employees with search and the archived view", async () => {
    const now = new Date("2026-01-01T00:00:00.000Z");
    for (let i = 0; i < 55; i += 1) {
      await pool.query(
        `insert into locations (id, kind, name, address, archived, created_at, updated_at)
         values (?, 'site', ?, ?, 0, ?, ?)`,
        [
          `40000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          `Paged site ${String(i).padStart(2, "0")}`,
          `Street ${i}`,
          now,
          now,
        ],
      );
      await pool.query(
        `insert into employees (id, name, phone, archived, created_at, updated_at)
         values (?, ?, ?, 0, ?, ?)`,
        [
          `50000000-0000-4000-8000-${String(i).padStart(12, "0")}`,
          `Paged worker ${String(i).padStart(2, "0")}`,
          `8600${String(i).padStart(4, "0")}`,
          now,
          now,
        ],
      );
    }
    await pool.query(
      `insert into locations (id, kind, name, address, archived, created_at, updated_at)
       values ('40000000-0000-4000-8000-000000000099', 'site', 'Archived paged site', null, 1, ?, ?)`,
      [now, now],
    );
    await pool.query(
      `insert into employees (id, name, phone, archived, created_at, updated_at)
       values ('50000000-0000-4000-8000-000000000099', 'Archived paged worker', null, 1, ?, ?)`,
      [now, now],
    );

    const { listEmployees, listSites } = await import("@/lib/records");
    const sites = await listSites({ search: "Paged site", page: 1 });
    expect(sites.total).toBe(55);
    expect(sites.rows).toHaveLength(50);
    expect(sites.rows.every((row) => row.name.startsWith("Paged site"))).toBe(true);

    const sitesPage2 = await listSites({ search: "Paged site", page: 2 });
    expect(sitesPage2.rows).toHaveLength(5);

    const archivedSites = await listSites({ archived: true, search: "Archived paged" });
    expect(archivedSites.total).toBe(1);
    expect(archivedSites.rows[0]?.archived).toBe(true);

    const employees = await listEmployees({ search: "Paged worker", page: 2 });
    expect(employees.total).toBe(55);
    expect(employees.page).toBe(2);
    expect(employees.rows).toHaveLength(5);

    const archivedEmployees = await listEmployees({
      archived: true,
      search: "Archived paged",
    });
    expect(archivedEmployees.total).toBe(1);
  });

  it("pages long item history and keeps a correction with its original", async () => {
    const itemId = "30000000-0000-4000-8000-000000000077";
    const now = new Date("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into items
        (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
       values (?, 'quantity', 'HIST-001', 'History item', null, 'pcs', 1.00, 0, ?, ?)`,
      [itemId, now, now],
    );

    for (let i = 0; i < 55; i += 1) {
      const effective = new Date(Date.UTC(2026, 1, 1, 8, 0, 0) + i * 1000);
      await pool.query(
        `insert into movements
          (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
           effective_at, recorded_at, recorded_by, corrects_movement_id, note)
         values (?, 'receive', ?, 1, null, ?, null, ?, ?, ?, null, null)`,
        [
          `hist-${String(i).padStart(4, "0")}`,
          itemId,
          ids.warehouse,
          effective,
          effective,
          ids.manager,
        ],
      );
    }

    await pool.query(
      `insert into movements
        (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
         effective_at, recorded_at, recorded_by, corrects_movement_id, note)
       values ('hist-corr-054', 'correction', ?, 1, ?, null, null, ?, ?, ?, 'hist-0054', 'Undo last receive')`,
      [
        itemId,
        ids.warehouse,
        new Date(Date.UTC(2026, 1, 1, 8, 0, 54)),
        new Date("2026-03-01T00:00:00.000Z"),
        ids.manager,
      ],
    );

    const { getEquipmentDetail, getSiteDetail } = await import("@/lib/records");
    const detail = await getEquipmentDetail(itemId, { historyPage: 1 });
    expect(detail?.history.total).toBe(55);
    expect(detail?.history.pageCount).toBe(2);
    const originals = detail?.history.rows.filter((row) => row.type !== "correction") ?? [];
    expect(originals).toHaveLength(50);
    expect(originals[0]?.id).toBe("hist-0054");
    expect(detail?.history.rows.some((row) => row.id === "hist-corr-054")).toBe(true);

    const page2 = await getEquipmentDetail(itemId, { historyPage: 2 });
    expect(page2?.history.rows.filter((row) => row.type !== "correction")).toHaveLength(5);
    expect(page2?.history.rows.some((row) => row.id === "hist-corr-054")).toBe(false);

    const site = await getSiteDetail(ids.warehouse, { historyPage: 1, contentsPage: 1 });
    expect(site?.history.total).toBeGreaterThan(50);
    expect(
      site?.history.rows.filter((row) => row.type !== "correction").length,
    ).toBeLessThanOrEqual(50);
  });

  it("builds list links that drop the page when filters change", () => {
    expect(
      recordsHref("/equipment", { q: "drill", kind: "quantity", view: "archived" }),
    ).toBe("/equipment?q=drill&kind=quantity&view=archived");
    expect(recordsHref("/equipment", { q: "drill", page: 1 })).toBe(
      "/equipment?q=drill",
    );
    expect(recordsHref("/equipment", { q: "drill", page: 3 })).toBe(
      "/equipment?q=drill&page=3",
    );
  });
});
