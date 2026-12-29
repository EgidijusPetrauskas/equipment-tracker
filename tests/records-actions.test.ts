import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { hasPermission, type Permission } from "@/lib/permissions";
import type { AppRole } from "@/lib/roles";
import { AuthError } from "@/lib/auth-errors";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";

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
};

vi.mock("next/headers", () => ({
  headers: async () => {
    const requestHeaders = new Headers();
    if (authState.fetchSite) {
      requestHeaders.set("sec-fetch-site", authState.fetchSite);
    }
    return requestHeaders;
  },
}));

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

vi.mock("@/lib/session", () => ({
  requirePermission: async (permission: Permission) => {
    if (!authState.user) {
      throw new AuthError("UNAUTHENTICATED", "Sign in to continue.");
    }
    if (!hasPermission(authState.user.role, permission)) {
      throw new AuthError("FORBIDDEN", "You do not have access to this action.");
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

  it("lets a manager add equipment and receive it, and writes the activity log", async () => {
    asRole("manager", ids.manager);
    const { createEquipmentAction } = await import("@/app/equipment/actions");
    const result = await createEquipmentAction(
      form({
        kind: "quantity",
        inventoryNumber: "EQ-3001",
        name: "Work gloves",
        unit: "pcs",
        purchaseValue: "4.50",
        receiveNow: "on",
        toLocationId: ids.warehouse,
        quantity: "12",
        effectiveAt: "2026-02-01T10:00",
      }),
    );
    expect(result.ok).toBe(true);
    if (!result.ok) return;

    const [items] = await pool.query<mysql.RowDataPacket[]>(
      "select inventory_number, purchase_value from items where id = ?",
      [result.id],
    );
    expect(items[0]?.inventory_number).toBe("EQ-3001");
    const [moves] = await pool.query<mysql.RowDataPacket[]>(
      "select type, quantity from movements where item_id = ?",
      [result.id],
    );
    expect(moves).toHaveLength(1);
    expect(moves[0]?.type).toBe("receive");
    expect(Number(moves[0]?.quantity)).toBe(12);

    const [logs] = await pool.query<mysql.RowDataPacket[]>(
      "select action from activity_log where entity_id = ? order by created_at",
      [result.id],
    );
    expect(logs.map((row) => row.action)).toEqual([
      "equipment.create",
      "equipment.receive",
    ]);
  });

  it("lets an admin add a site and an employee", async () => {
    asRole("admin", adminId);
    const { createSiteAction } = await import("@/app/sites/actions");
    const { createEmployeeAction } = await import("@/app/employees/actions");
    const site = await createSiteAction(
      form({ name: "Klaipeda harbour", address: "Naujoji uosto g. 1" }),
    );
    const employee = await createEmployeeAction(
      form({ name: "Mantas Petraitis", phone: "+37060000003" }),
    );
    expect(site.ok).toBe(true);
    expect(employee.ok).toBe(true);
  });

  it("refuses every write from an accountant", async () => {
    asRole("accountant", accountantId);
    const { createEquipmentAction, archiveEquipmentAction, correctMovementAction } =
      await import("@/app/equipment/actions");
    const { createSiteAction } = await import("@/app/sites/actions");
    const { createEmployeeAction } = await import("@/app/employees/actions");

    const created = await createEquipmentAction(
      form({
        kind: "individual",
        inventoryNumber: "EQ-9001",
        name: "Forbidden drill",
      }),
    );
    expect(created).toEqual({
      ok: false,
      error: "You do not have access to this action.",
    });
    expect(await createSiteAction(form({ name: "Nope" }))).toMatchObject({
      ok: false,
    });
    expect(await createEmployeeAction(form({ name: "Nope" }))).toMatchObject({
      ok: false,
    });
    expect(await archiveEquipmentAction(ids.hammer)).toMatchObject({ ok: false });
    expect(
      await correctMovementAction(form({ movementId: "missing" })),
    ).toMatchObject({ ok: false });
  });

  it("refuses a cross-site write even for a manager", async () => {
    asRole("manager", ids.manager);
    authState.fetchSite = "cross-site";
    const { createEmployeeAction } = await import("@/app/employees/actions");
    const result = await createEmployeeAction(form({ name: "Cross Site" }));
    expect(result).toEqual({
      ok: false,
      error: "This request was blocked because it came from another site.",
    });
  });

  it("refuses invalid equipment input", async () => {
    asRole("manager", ids.manager);
    const { createEquipmentAction } = await import("@/app/equipment/actions");
    const missingName = await createEquipmentAction(
      form({
        kind: "individual",
        inventoryNumber: "EQ-3002",
        name: "  ",
        receiveNow: "on",
        toLocationId: ids.warehouse,
      }),
    );
    expect(missingName).toEqual({ ok: false, error: "Name is required." });

    const badValue = await createEquipmentAction(
      form({
        kind: "quantity",
        inventoryNumber: "EQ-3003",
        name: "Tape",
        unit: "pcs",
        purchaseValue: "-3",
        receiveNow: "on",
        toLocationId: ids.warehouse,
        quantity: "2",
      }),
    );
    expect(badValue.ok).toBe(false);
    if (!badValue.ok) {
      expect(badValue.error).toMatch(/euro amount|cannot be negative/i);
    }
  });

  it("blocks archive while stock remains, then archives after stock is gone", async () => {
    asRole("manager", ids.manager);
    const { receive } = await import("@/lib/movements");
    const { use } = await import("@/lib/movements");
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      toLocationId: ids.warehouse,
    });

    const { archiveEquipmentAction, archiveSiteAction, archiveEmployeeAction } =
      await import("@/app/equipment/actions").then(async (equipment) => ({
        archiveEquipmentAction: equipment.archiveEquipmentAction,
        archiveSiteAction: (await import("@/app/sites/actions")).archiveSiteAction,
        archiveEmployeeAction: (await import("@/app/employees/actions"))
          .archiveEmployeeAction,
      }));

    const blockedItem = await archiveEquipmentAction(ids.helmet);
    expect(blockedItem).toEqual({
      ok: false,
      error:
        "This item still has stock. Move, return, or use the remaining quantity before archiving.",
    });

    const blockedSite = await archiveSiteAction(ids.warehouse);
    expect(blockedSite.ok).toBe(false);
    if (!blockedSite.ok) {
      expect(blockedSite.error).toMatch(/warehouse cannot be archived/i);
    }

    await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
    });
    const blockedEmployee = await archiveEmployeeAction(ids.jonas);
    expect(blockedEmployee).toEqual({
      ok: false,
      error:
        "This employee still holds equipment. Return or move those items before archiving.",
    });

    await use(ids.manager, {
      itemId: ids.helmet,
      quantity: 4,
      fromLocationId: ids.warehouse,
    });
    const archived = await archiveEquipmentAction(ids.helmet);
    expect(archived.ok).toBe(true);

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select archived from items where id = ?",
      [ids.helmet],
    );
    expect(Boolean(rows[0]?.archived)).toBe(true);

    const { deleteEquipmentAction } = await import("@/app/equipment/actions");
    const deleted = await deleteEquipmentAction(ids.helmet);
    expect(deleted).toEqual({
      ok: false,
      error:
        "This equipment has movement history, so it can only be archived, not deleted.",
    });
  });

  it("shows a movement error as-is when a correction is refused", async () => {
    asRole("manager", ids.manager);
    const { receive, correct } = await import("@/lib/movements");
    const received = await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.warehouse,
    });
    await correct(ids.manager, { movementId: received.id });
    const { correctMovementAction } = await import("@/app/equipment/actions");
    const result = await correctMovementAction(
      form({ movementId: received.id, itemId: ids.hammer }),
    );
    expect(result).toEqual({
      ok: false,
      error: "This movement has already been corrected.",
    });
  });
});
