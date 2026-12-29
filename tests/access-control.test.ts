import { hashPassword } from "better-auth/crypto";
import { NextRequest } from "next/server";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET as exportReport } from "@/app/reports/export/route";
import { proxy } from "@/proxy";
import { handleAuthRequest } from "@/lib/auth-handler";
import {
  loadRecordsViewer,
} from "@/lib/records-view";
import {
  requireAdminPage,
  requireAppPage,
} from "@/lib/session";
import { receive } from "@/lib/movements";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";

const headerState = {
  current: new Headers(),
};

vi.mock("next/headers", () => ({
  headers: async () => headerState.current,
}));

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

const accountantId = "22222222-2222-4222-8222-222222222222";
const adminId = "33333333-3333-4333-8333-333333333333";
const pendingId = "44444444-4444-4444-8444-444444444444";
const disabledId = "55555555-5555-4555-8555-555555555555";
const freshAdminId = "66666666-6666-4666-8666-666666666666";

const AUTH_ORIGIN = process.env.BETTER_AUTH_URL || "http://127.0.0.1:43147";

type RoleName =
  | "signed-out"
  | "manager"
  | "accountant"
  | "admin"
  | "pending"
  | "disabled"
  | "admin-no-2fa";

async function insertLoginUser(
  pool: mysql.Pool,
  input: {
    id: string;
    name: string;
    email: string;
    role: "admin" | "manager" | "accountant";
    password: string;
    twoFactorEnabled?: boolean;
    mustChangePassword?: boolean;
    banned?: boolean;
  },
) {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const password = await hashPassword(input.password);
  await pool.query(
    `insert into \`user\`
      (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
     values (?, ?, ?, 1, ?, ?, ?, ?, ?, ?)`,
    [
      input.id,
      input.name,
      input.email,
      now,
      now,
      input.role,
      input.banned ? 1 : 0,
      input.twoFactorEnabled ? 1 : 0,
      input.mustChangePassword ? 1 : 0,
    ],
  );
  await pool.query(
    `insert into account
      (id, account_id, provider_id, user_id, password, created_at, updated_at)
     values (?, ?, 'credential', ?, ?, ?, ?)`,
    [crypto.randomUUID(), input.id, input.id, password, now, now],
  );
}

function cookieFrom(response: Response) {
  return (response.headers.getSetCookie?.() ?? [])
    .map((entry) => entry.split(";")[0])
    .join("; ");
}

async function signIn(email: string, password: string) {
  const { auth } = await import("@/lib/auth");
  const response = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  return { response, cookie: cookieFrom(response) };
}

function asCookie(cookie: string | null, fetchSite = "same-origin") {
  const headers = new Headers();
  headers.set("sec-fetch-site", fetchSite);
  if (cookie) headers.set("cookie", cookie);
  headerState.current = headers;
}

function form(values: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(values)) {
    data.set(key, value);
  }
  return data;
}

async function cookiesForRoles(pool: mysql.Pool) {
  const manager = await signIn("manager@example.local", "sample-manager");
  const accountant = await signIn("accountant@example.local", "sample-accountant");
  const admin = await signIn("admin@example.local", "sample-admin");
  await pool.query("update `user` set two_factor_enabled = 1 where id = ?", [adminId]);
  const pending = await signIn("pending@example.local", "temp-password");
  const freshAdmin = await signIn("fresh-admin@example.local", "admin-password");
  const disabled = await signIn("disabled@example.local", "disabled-password");
  return {
    "signed-out": null,
    manager: manager.cookie,
    accountant: accountant.cookie,
    admin: admin.cookie,
    pending: pending.cookie,
    disabled: disabled.cookie,
    "admin-no-2fa": freshAdmin.cookie,
  } satisfies Record<RoleName, string | null>;
}

describe("direct access control", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    headerState.current = new Headers({ "sec-fetch-site": "same-origin" });
    await clearAppTables(pool);
    await seedBaseRecords(pool);
    const managerPassword = await hashPassword("sample-manager");
    const now = new Date("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into account
        (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values (?, ?, 'credential', ?, ?, ?, ?)`,
      [
        "31111111-1111-4111-8111-111111111111",
        ids.manager,
        ids.manager,
        managerPassword,
        now,
        now,
      ],
    );
    await insertLoginUser(pool, {
      id: accountantId,
      name: "Petras Accountant",
      email: "accountant@example.local",
      role: "accountant",
      password: "sample-accountant",
    });
    await insertLoginUser(pool, {
      id: adminId,
      name: "Site Admin",
      email: "admin@example.local",
      role: "admin",
      password: "sample-admin",
      twoFactorEnabled: false,
    });
    await insertLoginUser(pool, {
      id: pendingId,
      name: "Pending Manager",
      email: "pending@example.local",
      role: "manager",
      password: "temp-password",
      mustChangePassword: true,
    });
    await insertLoginUser(pool, {
      id: disabledId,
      name: "Disabled Manager",
      email: "disabled@example.local",
      role: "manager",
      password: "disabled-password",
      banned: true,
    });
    await insertLoginUser(pool, {
      id: freshAdminId,
      name: "Fresh Admin",
      email: "fresh-admin@example.local",
      role: "admin",
      password: "admin-password",
    });
    await receive(ids.manager, {
      itemId: ids.hammer,
      quantity: 1,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-02T09:00:00.000Z"),
    });
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 8,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-01T08:00:00.000Z"),
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("refuses public sign-up and cross-site auth writes", async () => {
    const signUp = await handleAuthRequest(
      new Request(`${AUTH_ORIGIN}/api/auth/sign-up/email`, {
        method: "POST",
        headers: {
          origin: AUTH_ORIGIN,
          "content-type": "application/json",
        },
        body: JSON.stringify({
          name: "Intruder",
          email: "intruder@example.local",
          password: "password123",
        }),
      }),
    );
    expect(signUp.status).toBe(403);

    const crossSite = await handleAuthRequest(
      new Request(`${AUTH_ORIGIN}/api/auth/sign-in/email`, {
        method: "POST",
        headers: {
          origin: "https://evil.example",
          "content-type": "application/json",
          "sec-fetch-site": "cross-site",
        },
        body: JSON.stringify({
          email: "manager@example.local",
          password: "sample-manager",
        }),
      }),
    );
    expect(crossSite.status).toBe(403);
  });

  it("redirects signed-out page requests and refuses a cross-site page write", async () => {
    const home = proxy(new NextRequest("http://127.0.0.1:43147/equipment"));
    expect(home.status).toBe(307);
    expect(home.headers.get("location")).toContain("/login");

    const exportPage = proxy(
      new NextRequest("http://127.0.0.1:43147/reports/export?date=2026-03-20"),
    );
    expect(exportPage.status).toBe(307);

    const crossSite = proxy(
      new NextRequest("http://127.0.0.1:43147/equipment", {
        method: "POST",
        headers: { "sec-fetch-site": "cross-site" },
      }),
    );
    expect(crossSite.status).toBe(403);
  });

  it("lets only ready signed-in users through page guards", async () => {
    const cookies = await cookiesForRoles(pool);

    asCookie(cookies["signed-out"]);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/login");
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/login");

    asCookie(cookies.manager);
    await expect(requireAppPage()).resolves.toMatchObject({ role: "manager" });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");
    await expect(loadRecordsViewer()).resolves.toMatchObject({
      canWriteEquipment: true,
      canRecordMovements: true,
    });

    asCookie(cookies.accountant);
    await expect(requireAppPage()).resolves.toMatchObject({ role: "accountant" });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");
    await expect(loadRecordsViewer()).resolves.toMatchObject({
      canWriteEquipment: false,
      canRecordMovements: false,
      canCorrectMovements: false,
    });

    asCookie(cookies.admin);
    await expect(requireAppPage()).resolves.toMatchObject({ role: "admin" });
    await expect(requireAdminPage()).resolves.toMatchObject({ role: "admin" });

    asCookie(cookies.pending);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/change-password");
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/change-password");

    asCookie(cookies["admin-no-2fa"]);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/setup-2fa");
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/setup-2fa");

    asCookie(cookies.disabled);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/login");
  });

  it("checks every server action without a session and as each role", async () => {
    const cookies = await cookiesForRoles(pool);
    const equipment = await import("@/app/equipment/actions");
    const sites = await import("@/app/sites/actions");
    const employees = await import("@/app/employees/actions");
    const move = await import("@/app/move/actions");
    const admin = await import("@/app/admin/actions");

    const writeActions = [
      () =>
        equipment.createEquipmentAction(
          form({
            kind: "individual",
            inventoryNumber: "EQ-7777",
            name: "Access drill",
          }),
        ),
      () =>
        equipment.updateEquipmentAction(
          ids.hammer,
          form({ inventoryNumber: "EQ-1001", name: "Bosch rotary hammer" }),
        ),
      () =>
        equipment.receiveStockAction(
          ids.helmet,
          form({ toLocationId: ids.warehouse, quantity: "1" }),
        ),
      () => equipment.archiveEquipmentAction(ids.cable),
      () => equipment.restoreEquipmentAction(ids.cable),
      () => equipment.deleteEquipmentAction(ids.cable),
      () =>
        equipment.correctMovementAction(
          form({ movementId: "missing", itemId: ids.hammer }),
        ),
      () => sites.createSiteAction(form({ name: "Access site" })),
      () =>
        sites.updateSiteAction(ids.vilnius, form({ name: "Vilnius office renovation" })),
      () => sites.archiveSiteAction(ids.kaunas),
      () => sites.restoreSiteAction(ids.kaunas),
      () => sites.deleteSiteAction(ids.kaunas),
      () => employees.createEmployeeAction(form({ name: "Access Employee" })),
      () =>
        employees.updateEmployeeAction(ids.jonas, form({ name: "Jonas Petrauskas" })),
      () => employees.archiveEmployeeAction(ids.aiste),
      () => employees.restoreEmployeeAction(ids.aiste),
      () => employees.deleteEmployeeAction(ids.aiste),
      () =>
        move.recordHandover({
          requestId: crypto.randomUUID(),
          type: "move",
          itemId: ids.hammer,
          quantity: 1,
          fromLocationId: ids.warehouse,
          toLocationId: ids.vilnius,
          effectiveAtLocal: "2026-02-03T10:00",
        }),
    ];

    const adminActions = [
      () =>
        admin.createUserAction({
          name: "New Person",
          email: "new-person@example.local",
          role: "manager",
        }),
      () => admin.changeRoleAction({ userId: accountantId, role: "manager" }),
      () => admin.disableUserAction(accountantId),
      () => admin.enableUserAction(accountantId),
      () => admin.resetPasswordAction(accountantId),
      () => admin.resetAuthenticatorAction(accountantId),
    ];

    async function expectRefused(
      cookie: string | null,
      actions: Array<() => Promise<{ ok: boolean }>>,
    ) {
      asCookie(cookie);
      for (const action of actions) {
        const result = await action();
        expect(result.ok).toBe(false);
      }
    }

    await expectRefused(cookies["signed-out"], [...writeActions, ...adminActions]);
    await expectRefused(cookies.accountant, [...writeActions, ...adminActions]);
    await expectRefused(cookies.manager, adminActions);
    await expectRefused(cookies.pending, [...writeActions, ...adminActions]);
    await expectRefused(cookies["admin-no-2fa"], [...writeActions, ...adminActions]);
    await expectRefused(cookies.disabled, [...writeActions, ...adminActions]);

    asCookie(cookies.manager, "cross-site");
    expect(
      await equipment.createEquipmentAction(
        form({
          kind: "individual",
          inventoryNumber: "EQ-8888",
          name: "Cross site drill",
        }),
      ),
    ).toMatchObject({ ok: false });
    expect(
      (
        await move.recordHandover({
          requestId: crypto.randomUUID(),
          type: "move",
          itemId: ids.hammer,
          quantity: 1,
          fromLocationId: ids.warehouse,
          toLocationId: ids.vilnius,
          effectiveAtLocal: "2026-02-03T10:00",
        })
      ).ok,
    ).toBe(false);

    asCookie(cookies.manager);
    expect(
      (
        await equipment.createEquipmentAction(
          form({
            kind: "individual",
            inventoryNumber: "EQ-7777",
            name: "Access drill",
          }),
        )
      ).ok,
    ).toBe(true);

    asCookie(cookies.admin);
    expect(
      (
        await admin.createUserAction({
          name: "Allowed Person",
          email: "allowed-person@example.local",
          role: "accountant",
        })
      ).ok,
    ).toBe(true);
  });

  it("checks the Excel route without a session and as each role", async () => {
    const cookies = await cookiesForRoles(pool);
    const query = "date=2026-03-20";

    async function exportAs(cookie: string | null) {
      const headers = new Headers();
      if (cookie) headers.set("cookie", cookie);
      headerState.current = headers;
      return exportReport(
        new Request(`${AUTH_ORIGIN}/reports/export?${query}`, { headers }),
      );
    }

    expect((await exportAs(cookies["signed-out"])).status).toBe(401);
    expect((await exportAs(cookies.pending)).status).toBe(401);
    expect((await exportAs(cookies["admin-no-2fa"])).status).toBe(401);
    expect((await exportAs(cookies.disabled)).status).toBe(401);
    expect((await exportAs(cookies.manager)).status).toBe(200);
    expect((await exportAs(cookies.accountant)).status).toBe(200);
    expect((await exportAs(cookies.admin)).status).toBe(200);
  });

  it("calls each app page guard path used by the screens", async () => {
    const cookies = await cookiesForRoles(pool);
    asCookie(cookies["signed-out"]);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/login");
    await expect(loadRecordsViewer()).rejects.toThrow("REDIRECT:/login");
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/login");

    asCookie(cookies.accountant);
    await expect(requireAppPage()).resolves.toMatchObject({ role: "accountant" });
    await expect(loadRecordsViewer()).resolves.toMatchObject({
      canWriteEquipment: false,
    });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");

    asCookie(cookies.manager);
    await expect(requireAppPage()).resolves.toMatchObject({ role: "manager" });
    await expect(loadRecordsViewer()).resolves.toMatchObject({
      canWriteEquipment: true,
    });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");

    asCookie(cookies.admin);
    await expect(requireAdminPage()).resolves.toMatchObject({ role: "admin" });

    asCookie(cookies.pending);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/change-password");

    asCookie(cookies["admin-no-2fa"]);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/setup-2fa");

    asCookie(cookies.disabled);
    await expect(requireAppPage()).rejects.toThrow("REDIRECT:/login");
  });
});
