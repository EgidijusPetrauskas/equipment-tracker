import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { recoverAdminTwoFactor } from "@/db/admin-recovery";
import { createI18n } from "@/i18n";
import { describeActivity, redactActivityDetails } from "@/lib/activity-format";
import { listActivity } from "@/lib/activity-query";
import {
  changeUserRole,
  createUserWithTemporaryPassword,
  disableUser,
  enableUser,
  listUsers,
  resetUserAuthenticator,
  resetUserPassword,
} from "@/lib/users";
import { requireAdminPage } from "@/lib/session";
import {
  authRequest,
  currentTotp,
  insertUser,
  resetAuthTables,
  signIn,
} from "./auth-helpers";

const databaseUrl = process.env.DATABASE_URL!;
const ADMIN_SECRET = "test-admin-totp-secret-32chars!!";
const SECOND_SECRET = "test-second-totp-secret-32chars!";

let requestHeaders = new Headers();

vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("./next-headers");
  return nextHeaders(() => requestHeaders);
});

vi.mock("next/navigation", () => ({
  redirect: (url: string) => {
    throw new Error(`REDIRECT:${url}`);
  },
}));

describe("admin users, activity, and recovery", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
      stdio: "inherit",
      env: process.env,
    });
    pool = mysql.createPool({ uri: databaseUrl, timezone: "Z", connectionLimit: 4 });
  });

  beforeEach(async () => {
    requestHeaders = new Headers();
    await resetAuthTables(pool);
    await insertUser(pool, {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      name: "Admin User",
      email: "admin@example.local",
      password: "admin-password",
      role: "admin",
      twoFactorEnabled: true,
      totpSecret: ADMIN_SECRET,
    });
    await insertUser(pool, {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2",
      name: "Manager User",
      email: "manager@example.local",
      password: "manager-password",
      role: "manager",
    });
    await insertUser(pool, {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa3",
      name: "Accountant User",
      email: "accountant@example.local",
      password: "accountant-password",
      role: "accountant",
    });
    await insertUser(pool, {
      id: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1",
      name: "Second Admin",
      email: "second-admin@example.local",
      password: "admin-password",
      role: "admin",
      twoFactorEnabled: true,
      totpSecret: SECOND_SECRET,
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function signInAdmin(email = "admin@example.local", secret = ADMIN_SECRET) {
    const first = await signIn(email, "admin-password");
    expect(first.body?.twoFactorRedirect).toBe(true);
    const code = await currentTotp(secret);
    const second = await authRequest("/two-factor/verify-totp", {
      method: "POST",
      cookie: first.cookie,
      ip: "203.0.113.10",
      body: JSON.stringify({ code }),
    });
    expect(second.ok).toBe(true);
    return mergeCookies(second, first.cookie);
  }

  function mergeCookies(response: Response, previous: string) {
    const next = response.headers.getSetCookie?.() ?? [];
    const merged = new Map<string, string>();
    for (const part of previous.split("; ").filter(Boolean)) {
      const [name, ...rest] = part.split("=");
      merged.set(name, rest.join("="));
    }
    for (const cookie of next) {
      const [pair] = cookie.split(";");
      const [name, ...rest] = pair.split("=");
      merged.set(name, rest.join("="));
    }
    return [...merged.entries()].map(([name, value]) => `${name}=${value}`).join("; ");
  }

  async function asAdmin() {
    requestHeaders = new Headers({ cookie: await signInAdmin() });
  }

  it("lets an admin list users with role, status, two-factor, and last login", async () => {
    await asAdmin();
    const users = await listUsers();
    const admin = users.find((user) => user.email === "admin@example.local");
    expect(admin?.role).toBe("admin");
    expect(admin?.banned).toBe(false);
    expect(admin?.twoFactorEnabled).toBe(true);
    expect(admin?.lastLoginAt).toBeInstanceOf(Date);
  });

  it("refuses manager and accountant access to every admin action", async () => {
    const manager = await signIn("manager@example.local", "manager-password");
    requestHeaders = new Headers({ cookie: manager.cookie });
    await expect(listUsers()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listActivity({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");
    await expect(
      createUserWithTemporaryPassword({
        name: "Nope",
        email: "nope@example.local",
        role: "manager",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      changeUserRole({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2", role: "accountant" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      disableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      enableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      resetUserPassword({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      resetUserAuthenticator({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const accountant = await signIn("accountant@example.local", "accountant-password");
    requestHeaders = new Headers({ cookie: accountant.cookie });
    await expect(listUsers()).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listActivity({})).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(requireAdminPage()).rejects.toThrow("REDIRECT:/");
  });

  it("creates a user, changes role, disables, enables, and resets a password", async () => {
    await asAdmin();
    const created = await createUserWithTemporaryPassword({
      name: "Site Manager",
      email: "site-manager@example.local",
      role: "manager",
    });
    expect(created.temporaryPassword.length).toBeGreaterThanOrEqual(8);
    expect(created.mustChangePassword).toBe(true);

    const signedIn = await signIn("site-manager@example.local", created.temporaryPassword);
    expect(signedIn.response.ok).toBe(true);

    await asAdmin();
    await changeUserRole({ userId: created.id, role: "accountant" });
    const reset = await resetUserPassword({ userId: created.id });
    expect(reset.temporaryPassword).not.toBe(created.temporaryPassword);
    await disableUser({ userId: created.id });
    const disabled = await signIn("site-manager@example.local", reset.temporaryPassword);
    expect(disabled.response.ok).toBe(false);
    await enableUser({ userId: created.id });
    const enabled = await signIn("site-manager@example.local", reset.temporaryPassword);
    expect(enabled.response.ok).toBe(true);
  });

  it("resets a lost authenticator and ends that user's sessions", async () => {
    const secondCookie = await signInAdmin("second-admin@example.local", SECOND_SECRET);
    await asAdmin();
    await resetUserAuthenticator({ userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1" });

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select two_factor_enabled from `user` where id = ?",
      ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"],
    );
    expect(Number(rows[0]?.two_factor_enabled)).toBe(0);
    const [secrets] = await pool.query<mysql.RowDataPacket[]>(
      "select id from two_factor where user_id = ?",
      ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"],
    );
    expect(secrets).toHaveLength(0);
    const [sessions] = await pool.query<mysql.RowDataPacket[]>(
      "select id from session where user_id = ?",
      ["bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1"],
    );
    expect(sessions).toHaveLength(0);

    requestHeaders = new Headers({ cookie: secondCookie });
    await expect(listUsers()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
  });

  it("keeps one active admin when two disable requests run together", async () => {
    await asAdmin();
    const results = await Promise.allSettled([
      disableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1" }),
      disableUser({ userId: "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbb1" }),
    ]);
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter((result) => result.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select id from `user` where role = 'admin' and banned = 0",
    );
    expect(rows).toHaveLength(1);
  });

  it("shows readable activity, hides secrets, and pages newest first", async () => {
    await asAdmin();
    await createUserWithTemporaryPassword({
      name: "Logged User",
      email: "logged@example.local",
      role: "manager",
      temporaryPassword: "temp-password",
    });
    await pool.query(
      `insert into activity_log
        (id, actor_user_id, action, entity_type, entity_id, details, created_at)
       values (?, ?, 'item.custom_note', 'item', ?, ?, ?)`,
      [
        crypto.randomUUID(),
        "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        crypto.randomUUID(),
        JSON.stringify({ name: "Laser", password: "should-not-appear", secret: "nope" }),
        new Date(),
      ],
    );

    const lithuanian = await listActivity({ page: 1 });
    expect(lithuanian.rows.map((row) => row.sentence)).toContain(
      "Admin User pridėjo naudotoją: logged@example.local, rolė – vadovas.",
    );
    expect(lithuanian.rows.map((row) => row.sentence)).toContain(
      "Admin User atliko veiksmą „item custom note“ (Įranga): Laser.",
    );

    await pool.query("update `user` set language = 'en' where email = 'admin@example.local'");
    const page = await listActivity({ page: 1 });
    expect(page.rows[0]?.sentence).toMatch(/Admin User/);
    expect(page.rows.some((row) => row.sentence.includes("added a user"))).toBe(true);
    expect(page.rows.some((row) => row.sentence.includes("item custom note"))).toBe(true);
    expect(JSON.stringify(page.rows)).not.toMatch(/should-not-appear|temp-password|nope/);

    const filtered = await listActivity({
      actorUserId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
      entityType: "user",
    });
    expect(filtered.rows.every((row) => row.entityType === "user")).toBe(true);

    expect(
      describeActivity(createI18n("en", "Europe/Vilnius"), {
        actorName: "Admin User",
        action: "site.relabel",
        entityType: "location",
        details: null,
      }),
    ).toBe("Admin User site relabel (Sites).");
    expect(redactActivityDetails(JSON.stringify({ password: "x", name: "Saw" }))).toBe(
      JSON.stringify({ name: "Saw" }),
    );
  });

  it("resets the only admin authenticator once from hosting recovery variables", async () => {
    await pool.query("update `user` set banned = 1 where email = ?", [
      "second-admin@example.local",
    ]);
    const first = await recoverAdminTwoFactor(pool, {
      email: "admin@example.local",
      secret: "recovery-secret-once",
    });
    expect(first.status).toBe("reset");
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select two_factor_enabled from `user` where email = ?",
      ["admin@example.local"],
    );
    expect(Number(rows[0]?.two_factor_enabled)).toBe(0);

    const again = await recoverAdminTwoFactor(pool, {
      email: "admin@example.local",
      secret: "recovery-secret-once",
    });
    expect(again.status).toBe("already-used");

    const signInAfter = await signIn("admin@example.local", "admin-password");
    expect(signInAfter.response.ok).toBe(true);
    expect(signInAfter.body?.twoFactorRedirect).toBeFalsy();
  });
});
