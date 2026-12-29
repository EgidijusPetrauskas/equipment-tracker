import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { correct } from "@/lib/movements";
import { recordsHref, RECORD_PAGE_SIZE } from "@/lib/paging";
import { pagePlacements } from "@/lib/placements";
import { getSiteDetail, getSubjectDetail, listSites } from "@/lib/records";
import { SUBJECTS, type Subject } from "@/lib/subjects";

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

  const now = new Date("2026-01-01T00:00:00.000Z");
  const numbered = (prefix: string, index: number) =>
    `${prefix}-${String(index).padStart(4, "0")}`;

  async function insertSubjects(
    subject: Subject,
    count: number,
    options: { prefix?: string; archived?: boolean } = {},
  ) {
    const prefix = options.prefix ?? "PG";
    const rows = Array.from({ length: count }, (_, index) => {
      const key = numbered(prefix, index);
      const shared = [options.archived ?? false, now, now];
      return subject === "equipment"
        ? [key, key, `${prefix} item ${index}`, ...shared]
        : [key, `${prefix} worker ${index}`, `8600-${index}`, ...shared];
    });
    await pool.query(
      subject === "equipment"
        ? "insert into items (id, inventory_number, name, archived, created_at, updated_at) values ?"
        : "insert into employees (id, name, phone, archived, created_at, updated_at) values ?",
      [rows],
    );
  }

  /** Puts the first `count` numbered records at a site. */
  async function placeNumbered(subject: Subject, count: number, siteId: string) {
    const column = subject === "equipment" ? "item_id" : "moved_employee_id";
    await pool.query(
      `insert into movements
        (id, type, ${column}, to_location_id, effective_at, recorded_at, recorded_by) values ?`,
      [
        Array.from({ length: count }, (_, index) => [
          `${subject}-${index}`,
          "receive",
          numbered("PG", index),
          siteId,
          now,
          now,
          ids.manager,
        ]),
      ],
    );
  }

  describe.each(SUBJECTS)("%s list", (subject) => {
    it("pages with search and the archived view", async () => {
      await insertSubjects(subject, 60);
      await insertSubjects(subject, 12, { prefix: "ARC", archived: true });

      const first = await pagePlacements(subject, { archived: false, search: "PG " }, 1);
      expect(first).toMatchObject({ total: 60, page: 1, pageCount: 2 });
      expect(first.rows).toHaveLength(RECORD_PAGE_SIZE);
      const second = await pagePlacements(subject, { archived: false, search: "PG " }, 2);
      expect(second.rows).toHaveLength(10);
      const seen = new Set([...first.rows, ...second.rows].map((row) => row.id));
      expect(seen.size).toBe(60);

      const pastEnd = await pagePlacements(subject, { archived: false, search: "PG " }, 9);
      expect(pastEnd.page).toBe(2);
      const archived = await pagePlacements(subject, { archived: true }, 1);
      expect(archived.total).toBe(12);
      expect(archived.rows.every((row) => row.archived)).toBe(true);
    });

    it("shows and filters by site across pages", async () => {
      await insertSubjects(subject, 60);
      await placeNumbered(subject, 55, ids.vilnius);

      const there = await pagePlacements(subject, { archived: false, place: ids.vilnius }, 2);
      expect(there).toMatchObject({ total: 55, page: 2 });
      expect(there.rows).toHaveLength(5);
      expect(there.rows.every((row) => row.locationName === "Vilnius office renovation")).toBe(true);
      const nowhere = await pagePlacements(
        subject,
        { archived: false, place: "none", search: "PG " },
        1,
      );
      expect(nowhere.total).toBe(5);
      expect(
        (await pagePlacements(subject, { archived: false, place: ids.kaunas }, 1)).total,
      ).toBe(0);
    });
  });

  it("pages sites with search and the archived view", async () => {
    await pool.query(
      "insert into locations (id, kind, name, address, archived, created_at, updated_at) values ?",
      [
        Array.from({ length: 56 }, (_, index) => [
          numbered("site", index),
          "site",
          `Paged site ${index}`,
          `Street ${index}`,
          index === 55,
          now,
          now,
        ]),
      ],
    );
    expect(await listSites({ search: "Paged site" })).toMatchObject({ total: 55, pageCount: 2 });
    expect((await listSites({ search: "paged site", page: 2 })).rows).toHaveLength(5);
    expect((await listSites({ search: "Street 7" })).rows[0]?.name).toBe("Paged site 7");
    expect((await listSites({ archived: true })).rows.map((row) => row.name)).toEqual([
      "Paged site 55",
    ]);
    expect((await listSites({})).rows[0]?.kind).toBe("warehouse");
  });

  it("pages the equipment and employees at a site separately", async () => {
    for (const subject of SUBJECTS) await insertSubjects(subject, 60);
    await placeNumbered("equipment", 52, ids.vilnius);
    await placeNumbered("employee", 51, ids.vilnius);
    const site = await getSiteDetail(ids.vilnius, { equipment: 2, employees: 1 });
    expect(site?.equipment).toMatchObject({ total: 52, page: 2 });
    expect(site?.equipment.rows).toHaveLength(2);
    expect(site?.employees).toMatchObject({ total: 51, page: 1 });
    expect(site?.employees.rows).toHaveLength(50);
  });

  it("pages a long history and keeps a correction with its original", async () => {
    const at = (index: number) => new Date(Date.UTC(2026, 1, 1, 8) + index * 60_000);
    const placeAt = (index: number) => (index % 2 === 0 ? ids.warehouse : ids.vilnius);
    await pool.query(
      `insert into movements
        (id, type, item_id, from_location_id, to_location_id, effective_at, recorded_at, recorded_by) values ?`,
      [
        Array.from({ length: 55 }, (_, index) => [
          numbered("hist", index),
          index === 0 ? "receive" : "move",
          ids.hammer,
          index === 0 ? null : placeAt(index - 1),
          placeAt(index),
          at(index),
          at(index),
          ids.manager,
        ]),
      ],
    );
    await correct(ids.manager, { movementId: numbered("hist", 54), note: "Undo the last move" });

    const originals = (rows: { type: string; id: string }[]) =>
      rows.filter((row) => row.type !== "correction");
    const first = (await getSubjectDetail("equipment", ids.hammer, { history: 1 }))!.history;
    expect(first).toMatchObject({ total: 55, pageCount: 2 });
    expect(originals(first.rows)).toHaveLength(50);
    expect(originals(first.rows)[0]?.id).toBe(numbered("hist", 54));
    expect(first.rows.some((row) => row.note === "Undo the last move")).toBe(true);
    const second = (await getSubjectDetail("equipment", ids.hammer, { history: 2 }))!.history;
    expect(second.rows).toHaveLength(5);
    expect(originals(second.rows)).toHaveLength(5);
  });

  it("builds list links that drop the page when filters change", () => {
    expect(
      recordsHref("/equipment", { q: "drill", site: "abc", view: "archived" }),
    ).toBe("/equipment?q=drill&site=abc&view=archived");
    expect(recordsHref("/equipment", { q: "drill", page: 1 })).toBe(
      "/equipment?q=drill",
    );
    expect(recordsHref("/equipment", { q: "drill", page: 3 })).toBe(
      "/equipment?q=drill&page=3",
    );
  });
});
