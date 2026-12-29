import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hasPermission, type Permission } from "@/lib/permissions";
import { getPlacement } from "@/lib/placements";
import type { AppRole } from "@/lib/roles";
import { SUBJECTS, type Subject } from "@/lib/subjects";
import { AuthError } from "@/lib/auth-errors";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { item, move, person, place, record } from "./movement-helpers";

const accountantId = "22222222-2222-4222-8222-222222222222";
const adminId = "33333333-3333-4333-8333-333333333333";

const authState = {
  user: null as null | {
    id: string;
    name: string;
    email: string;
    role: AppRole;
    twoFactorEnabled: boolean;
    mustChangePassword: boolean;
  },
  fetchSite: null as string | null,
  language: "en",
};

vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("./next-headers");
  return nextHeaders(() => {
    const requestHeaders = new Headers({ cookie: `language=${authState.language}` });
    if (authState.fetchSite) {
      requestHeaders.set("sec-fetch-site", authState.fetchSite);
    }
    return requestHeaders;
  });
});

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

vi.mock("@/lib/session", () => ({
  requirePermission: async (permission: Permission) => {
    if (!authState.user) {
      throw new AuthError("UNAUTHENTICATED", "signInRequired");
    }
    if (!hasPermission(authState.user.role, permission)) {
      throw new AuthError("FORBIDDEN", "noAccess");
    }
    return authState.user;
  },
}));

function asRole(role: AppRole, id: string) {
  authState.user = {
    id,
    name: role,
    email: `${role}@example.local`,
    role,
    twoFactorEnabled: role === "admin",
    mustChangePassword: false,
  };
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

describe("record server actions", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    authState.user = null;
    authState.fetchSite = "same-origin";
    authState.language = "en";
    await clearAppTables(pool);
    await seedBaseRecords(pool);
    const now = new Date("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into \`user\`
        (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
       values
        (?, 'Petras Accountant', 'accountant@example.local', 1, ?, ?, 'accountant', 0, 0, 0),
        (?, 'Site Admin', 'admin@example.local', 1, ?, ?, 'admin', 0, 1, 0)`,
      [accountantId, now, now, adminId, now, now],
    );
  });

  afterAll(async () => {
    await pool.end();
  });

  const newRecord = {
    equipment: { inventoryNumber: "EQ-3001", name: "Core drill", purchaseValue: "4,50" },
    employee: { name: "Mantas Petraitis", phone: "+37060000003" },
  };
  const tables = { equipment: "items", employee: "employees" };
  const subjectColumn = { equipment: "item_id", employee: "moved_employee_id" };

  async function movementsOf(subject: Subject, id: string) {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select type, to_location_id as place, employee_id as holder from movements where ?? = ? order by effective_at, recorded_at, id",
      [subjectColumn[subject], id],
    );
    return rows;
  }

  async function countRows(table: string) {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select count(*) as total from ??",
      [table],
    );
    return Number(rows[0]?.total);
  }

  describe.each(SUBJECTS)("%s", (subject) => {
    it("is added together with its site and logged", async () => {
      asRole("manager", ids.manager);
      const { createSubjectAction } = await import("@/lib/subject-actions");
      const result = await createSubjectAction(
        subject,
        form({
          ...newRecord[subject],
          toLocationId: ids.vilnius,
          effectiveAt: "2026-02-01T10:00",
        }),
      );
      expect(result.ok).toBe(true);
      if (!result.ok) return;
      expect(await movementsOf(subject, result.id!)).toEqual([
        { type: "receive", place: ids.vilnius, holder: null },
      ]);
      expect(await getPlacement(subject, result.id!)).toMatchObject({
        name: newRecord[subject].name,
        locationId: ids.vilnius,
        lastMovedAt: new Date("2026-02-01T08:00:00.000Z"),
      });
      const [logs] = await pool.query<mysql.RowDataPacket[]>(
        "select action from activity_log where entity_id = ?",
        [result.id],
      );
      expect(logs.map((row) => row.action)).toEqual([`${subject}.create`]);
    });

    it("is not added without a site, or with one that is archived or unknown", async () => {
      asRole("manager", ids.manager);
      await pool.query("update locations set archived = 1 where id = ?", [ids.kaunas]);
      const { createSubjectAction } = await import("@/lib/subject-actions");
      const before = await countRows(tables[subject]);
      for (const [toLocationId, error] of [
        ["", "Choose a site."],
        [ids.kaunas, "Kaunas fit-out is archived. Restore it first."],
        ["missing", "That site was not found."],
      ]) {
        expect(
          await createSubjectAction(subject, form({ ...newRecord[subject], toLocationId })),
        ).toEqual({ ok: false, error });
      }
      expect(await countRows(tables[subject])).toBe(before);
    });

    it("can be edited, and not while it is archived", async () => {
      asRole("manager", ids.manager);
      const { updateSubjectAction } = await import("@/lib/subject-actions");
      const id = subject === "equipment" ? ids.hammer : ids.jonas;
      const values = form({ ...newRecord[subject], name: "New name" });
      expect(await updateSubjectAction(subject, id, values)).toMatchObject({ ok: true });
      expect((await getPlacement(subject, id))?.name).toBe("New name");
      await pool.query("update ?? set archived = 1 where id = ?", [tables[subject], id]);
      expect(await updateSubjectAction(subject, id, values)).toMatchObject({ ok: false });
    });

    it("is refused for an accountant and for a request from another site", async () => {
      const actions = await import("@/lib/subject-actions");
      const id = subject === "equipment" ? ids.hammer : ids.jonas;
      const values = form({ ...newRecord[subject], toLocationId: ids.vilnius });
      const attempts = [
        () => actions.createSubjectAction(subject, values),
        () => actions.updateSubjectAction(subject, id, values),
        () => actions.archiveSubjectAction(subject, id),
        () => actions.restoreSubjectAction(subject, id),
        () => actions.correctMovementAction("missing", ""),
      ];

      asRole("accountant", accountantId);
      for (const attempt of attempts) {
        expect(await attempt()).toEqual({
          ok: false,
          error: "You do not have access to this action.",
        });
      }
      asRole("manager", ids.manager);
      authState.fetchSite = "cross-site";
      for (const attempt of attempts) {
        expect(await attempt()).toEqual({
          ok: false,
          error: "This request was blocked because it came from another site.",
        });
      }
    });
  });

  it("adds equipment with the employee who has it", async () => {
    asRole("manager", ids.manager);
    const { createSubjectAction } = await import("@/lib/subject-actions");
    const values = { ...newRecord.equipment, employeeId: ids.jonas };
    expect(
      await createSubjectAction("equipment", form({ ...values, toLocationId: ids.warehouse })),
    ).toMatchObject({ ok: false, error: expect.stringMatching(/warehouse has no employee/) });

    const result = await createSubjectAction(
      "equipment",
      form({ ...values, toLocationId: ids.vilnius }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(await getPlacement("equipment", result.id!)).toMatchObject({
      holderId: ids.jonas,
      purchaseValue: "4.50",
    });
  });

  it("refuses invalid equipment input", async () => {
    asRole("manager", ids.manager);
    const { createSubjectAction } = await import("@/lib/subject-actions");
    const add = (values: Record<string, string>) =>
      createSubjectAction(
        "equipment",
        form({ ...newRecord.equipment, toLocationId: ids.warehouse, ...values }),
      );
    expect(await add({ name: "  " })).toEqual({ ok: false, error: "Name is required." });
    expect(await add({ purchaseValue: "-3" })).toMatchObject({ ok: false });
    expect(await add({ inventoryNumber: "EQ-1001" })).toEqual({
      ok: false,
      error: "That inventory number is already used by another item.",
    });
    expect(await add({ effectiveAt: "2026-02-31T10:00" })).toEqual({
      ok: false,
      error: "Choose a valid date and time.",
    });
  });

  it("archives equipment from the warehouse, and not from a site or while in repair", async () => {
    asRole("manager", ids.manager);
    const { archiveSubjectAction, restoreSubjectAction } = await import("@/lib/subject-actions");
    await place(item(ids.hammer), ids.vilnius);
    expect(await archiveSubjectAction("equipment", ids.hammer)).toEqual({
      ok: false,
      error:
        "Bosch rotary hammer is still set to Vilnius office renovation. Return it to the warehouse before archiving it.",
    });
    await record("return", item(ids.hammer), ids.vilnius, ids.warehouse);
    await record("repair", item(ids.hammer), ids.warehouse, ids.warehouse);
    expect(await archiveSubjectAction("equipment", ids.hammer)).toEqual({
      ok: false,
      error: "Bosch rotary hammer is in repair. Mark it back from repair before archiving it.",
    });
    await record("repair_done", item(ids.hammer), ids.warehouse, ids.warehouse);
    expect(await archiveSubjectAction("equipment", ids.hammer)).toMatchObject({ ok: true });
    expect(await restoreSubjectAction("equipment", ids.hammer)).toMatchObject({ ok: true });
    expect(await getPlacement("equipment", ids.hammer)).toMatchObject({
      archived: false,
      status: "placed",
      locationId: ids.warehouse,
    });
  });

  it("does not archive an employee who has equipment, and names the items", async () => {
    asRole("manager", ids.manager);
    const { archiveSubjectAction, restoreSubjectAction } = await import("@/lib/subject-actions");
    const jonas = { employeeId: ids.jonas };
    await place(person(ids.jonas), ids.kaunas);
    await place(item(ids.hammer), ids.vilnius, undefined, jonas);
    await place(item(ids.grinder), ids.kaunas, undefined, jonas);

    expect(await archiveSubjectAction("employee", ids.jonas)).toEqual({
      ok: false,
      error:
        "Jonas Petrauskas still has equipment: EQ-1001 Bosch rotary hammer, EQ-1003 Makita angle grinder. Return it or give it to someone else before archiving.",
    });
    expect(await getPlacement("employee", ids.jonas)).toMatchObject({
      archived: false,
      status: "placed",
    });

    await record("return", item(ids.hammer), ids.vilnius, ids.warehouse);
    await move(item(ids.grinder), ids.kaunas, ids.vilnius);
    expect(await archiveSubjectAction("employee", ids.jonas)).toMatchObject({ ok: true });
    expect(await getPlacement("employee", ids.jonas)).toMatchObject({
      archived: true,
      status: "ended",
      locationId: null,
    });
    expect((await movementsOf("employee", ids.jonas)).map((row) => row.type)).toEqual([
      "receive",
      "use",
    ]);

    expect(await restoreSubjectAction("employee", ids.jonas)).toMatchObject({ ok: true });
    await place(person(ids.jonas), ids.vilnius);
    expect(await getPlacement("employee", ids.jonas)).toMatchObject({ status: "placed" });
  });

  it("names five items and counts the rest", async () => {
    asRole("manager", ids.manager);
    const { createEquipment } = await import("@/lib/records");
    const { archiveSubjectAction } = await import("@/lib/subject-actions");
    for (let index = 1; index <= 7; index += 1) {
      await createEquipment(ids.manager, {
        inventoryNumber: `N-${index}`,
        name: "Drill",
        placement: { toLocationId: ids.vilnius, employeeId: ids.aiste },
      });
    }
    const result = await archiveSubjectAction("employee", ids.aiste);
    expect(result).toMatchObject({
      ok: false,
      error: expect.stringMatching(/N-1 Drill, .*N-5 Drill and 2 more\. /),
    });
  });

  it("adds and edits a site with only a name", async () => {
    asRole("admin", adminId);
    const sites = await import("@/app/sites/actions");
    const added = await sites.createSiteAction(form({ name: "Klaipeda harbour" }));
    expect(added.ok).toBe(true);
    if (!added.ok) return;
    expect(
      await sites.updateSiteAction(
        added.id!,
        form({ name: "Klaipeda port", address: "Naujoji uosto g. 1" }),
      ),
    ).toMatchObject({ ok: true });
    const { getSite } = await import("@/lib/records");
    expect(await getSite(added.id!)).toMatchObject({
      name: "Klaipeda port",
      address: "Naujoji uosto g. 1",
    });
    expect(await sites.createSiteAction(form({ name: "Klaipeda port" }))).toEqual({
      ok: false,
      error: "That site name is already used.",
    });
  });

  it("archives a site only when nothing and nobody is there", async () => {
    asRole("manager", ids.manager);
    const { archiveSiteAction, restoreSiteAction } = await import("@/app/sites/actions");
    expect(await archiveSiteAction(ids.warehouse)).toMatchObject({
      ok: false,
      error: expect.stringMatching(/warehouse cannot be archived/i),
    });
    await place(item(ids.hammer), ids.vilnius);
    await place(person(ids.jonas), ids.vilnius);
    expect(await archiveSiteAction(ids.vilnius)).toEqual({
      ok: false,
      error:
        "Vilnius office renovation still has 1 item and 1 employee. Move them before archiving.",
    });
    await move(item(ids.hammer), ids.vilnius, ids.warehouse);
    expect(await archiveSiteAction(ids.vilnius)).toMatchObject({ ok: false });
    await move(person(ids.jonas), ids.vilnius, ids.kaunas);
    expect(await archiveSiteAction(ids.vilnius)).toMatchObject({ ok: true });
    expect(await restoreSiteAction(ids.vilnius)).toMatchObject({ ok: true });
  });

  it("does not let equipment arrive at a site while it is being archived", async () => {
    asRole("manager", ids.manager);
    const { archiveSite } = await import("@/lib/records");
    await place(item(ids.hammer), ids.warehouse);
    await Promise.allSettled([
      archiveSite(ids.manager, ids.vilnius),
      move(item(ids.hammer), ids.warehouse, ids.vilnius),
    ]);
    const { getSite } = await import("@/lib/records");
    const archived = (await getSite(ids.vilnius))!.archived;
    const there = (await getPlacement("equipment", ids.hammer))?.locationId === ids.vilnius;
    expect(archived).toBe(!there);
  });

  it("explains a refused correction in both languages", async () => {
    asRole("manager", ids.manager);
    const { correctMovementAction } = await import("@/lib/subject-actions");
    const received = await place(person(ids.jonas), ids.vilnius);
    expect(await correctMovementAction(received.id, "Wrong site")).toMatchObject({ ok: true });
    expect(await correctMovementAction(received.id, "")).toEqual({
      ok: false,
      error: "This movement has already been corrected.",
    });

    authState.language = "lt";
    expect(
      await correctMovementAction(received.id, ""),
    ).toEqual({ ok: false, error: "Šis judėjimas jau ištaisytas." });
  });
});
