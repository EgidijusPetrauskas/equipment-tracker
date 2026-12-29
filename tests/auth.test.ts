import { execFileSync } from "node:child_process";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { AuthError } from "@/lib/auth-errors";
import { isForbiddenCrossSiteRequest } from "@/lib/csrf";
import {
  ACCOUNT_LOGIN_LIMIT_MAX,
  ACCOUNT_LOGIN_LIMIT_WINDOW_MS,
  consumeLoginAttempt,
  LOGIN_LIMIT_MAX,
  passwordAccountKey,
} from "@/lib/login-limits";
import { hasPermission } from "@/lib/permissions";
import {
  changeUserRole,
  createUserWithTemporaryPassword,
  disableUser,
  enableUser,
  resetUserPassword,
} from "@/lib/users";
import {
  getCurrentUserFromHeaders,
  requireRole,
  requireUserFromHeaders,
} from "@/lib/session";
import {
  authRequest,
  currentTotp,
  insertUser,
  resetAuthTables,
  signIn,
} from "./auth-helpers";

function rotatingAddressHeaders(index: number): Headers {
  const headers = new Headers();
  headers.set("x-real-ip", `198.51.100.${index + 1}`);
  headers.set("x-forwarded-for", `203.0.113.${index + 1}, 10.0.0.1`);
  return headers;
}

async function limitedPasswordAttempts(email: string, password: string) {
  for (let i = 0; i < ACCOUNT_LOGIN_LIMIT_MAX; i += 1) {
    const attempt = await authRequest("/sign-in/email", {
      method: "POST",
      headers: rotatingAddressHeaders(i),
      body: JSON.stringify({ email, password }),
    });
    expect(attempt.status).not.toBe(429);
  }
  const limited = await authRequest("/sign-in/email", {
    method: "POST",
    headers: rotatingAddressHeaders(ACCOUNT_LOGIN_LIMIT_MAX),
    body: JSON.stringify({ email, password }),
  });
  const body = (await limited.json()) as { message?: string };
  return {
    status: limited.status,
    message: body.message,
    retryAfter: Number(limited.headers.get("X-Retry-After")),
  };
}

const databaseUrl = process.env.DATABASE_URL!;
const ADMIN_SECRET = "test-admin-totp-secret-32chars!!";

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

describe("auth flows and roles", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    execFileSync("npx", ["tsx", "src/db/migrate.ts"], {
      stdio: "inherit",
      env: process.env,
    });
    pool = mysql.createPool({ uri: databaseUrl, timezone: "Z", connectionLimit: 3 });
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
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa4",
      name: "Pending User",
      email: "pending@example.local",
      password: "temp-password",
      role: "manager",
      mustChangePassword: true,
    });
    await insertUser(pool, {
      id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5",
      name: "New Admin",
      email: "new-admin@example.local",
      password: "admin-password",
      role: "admin",
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function signInAdmin() {
    const first = await signIn("admin@example.local", "admin-password");
    expect(first.body?.twoFactorRedirect).toBe(true);
    const code = await currentTotp(ADMIN_SECRET);
    const second = await authRequest("/two-factor/verify-totp", {
      method: "POST",
      cookie: first.cookie,
      ip: "203.0.113.10",
      body: JSON.stringify({ code }),
    });
    expect(second.ok).toBe(true);
    return cookieHeaderFrom(second, first.cookie);
  }

  function cookieHeaderFrom(response: Response, previous: string) {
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

  it("refuses public sign-up on the auth endpoint", async () => {
    const response = await authRequest("/sign-up/email", {
      method: "POST",
      body: JSON.stringify({
        name: "Intruder",
        email: "intruder@example.local",
        password: "password123",
      }),
    });
    expect(response.status).toBe(403);
  });

  it("signs a manager in and out", async () => {
    const signedIn = await signIn("manager@example.local", "manager-password");
    expect(signedIn.response.ok).toBe(true);
    requestHeaders = new Headers({ cookie: signedIn.cookie });
    const user = await requireUserFromHeaders(requestHeaders);
    expect(user.role).toBe("manager");

    const signedOut = await authRequest("/sign-out", {
      method: "POST",
      cookie: signedIn.cookie,
      body: JSON.stringify({}),
    });
    expect(signedOut.ok).toBe(true);
  });

  it("requires two-factor for the sample-style admin login", async () => {
    const cookie = await signInAdmin();
    requestHeaders = new Headers({ cookie });
    const user = await requireUserFromHeaders(requestHeaders);
    expect(user.role).toBe("admin");
    expect(user.twoFactorEnabled).toBe(true);
  });

  it("blocks an admin who has not set up two-factor", async () => {
    const signedIn = await signIn("new-admin@example.local", "admin-password");
    expect(signedIn.response.ok).toBe(true);
    await expect(requireUserFromHeaders(new Headers({ cookie: signedIn.cookie }))).rejects.toMatchObject({
      code: "TWO_FACTOR_SETUP_REQUIRED",
    });
  });

  it("blocks a temporary password until it is changed", async () => {
    const signedIn = await signIn("pending@example.local", "temp-password");
    expect(signedIn.response.ok).toBe(true);
    await expect(requireUserFromHeaders(new Headers({ cookie: signedIn.cookie }))).rejects.toMatchObject({
      code: "PASSWORD_CHANGE_REQUIRED",
    });

    const changed = await authRequest("/change-password", {
      method: "POST",
      cookie: signedIn.cookie,
      body: JSON.stringify({
        currentPassword: "temp-password",
        newPassword: "new-password",
      }),
    });
    expect(changed.ok).toBe(true);
    const user = await requireUserFromHeaders(new Headers({ cookie: signedIn.cookie }));
    expect(user.mustChangePassword).toBe(false);
  });

  it("ends sessions immediately when a user is disabled", async () => {
    const adminCookie = await signInAdmin();
    const manager = await signIn("manager@example.local", "manager-password");
    requestHeaders = new Headers({ cookie: adminCookie });
    await disableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2" });

    const current = await getCurrentUserFromHeaders(new Headers({ cookie: manager.cookie }));
    expect(current).toBeNull();
    const [sessions] = await pool.query<mysql.RowDataPacket[]>(
      "select id from session where user_id = ?",
      ["aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa2"],
    );
    expect(sessions).toHaveLength(0);
  });

  it("lets each role through only the matching permission checks", async () => {
    const manager = await signIn("manager@example.local", "manager-password");
    const accountant = await signIn("accountant@example.local", "accountant-password");
    const adminCookie = await signInAdmin();

    await expect(
      requireRoleFrom(manager.cookie, "admin"),
    ).rejects.toBeInstanceOf(AuthError);
    const managerUser = await requireUserFromHeaders(new Headers({ cookie: manager.cookie }));
    expect(hasPermission(managerUser.role, "movements.record")).toBe(true);
    expect(hasPermission(managerUser.role, "users.manage")).toBe(false);

    const accountantUser = await requireUserFromHeaders(
      new Headers({ cookie: accountant.cookie }),
    );
    expect(hasPermission(accountantUser.role, "records.view")).toBe(true);
    expect(hasPermission(accountantUser.role, "movements.record")).toBe(false);

    const adminUser = await requireUserFromHeaders(new Headers({ cookie: adminCookie }));
    expect(hasPermission(adminUser.role, "users.manage")).toBe(true);
  });

  async function requireRoleFrom(cookie: string, role: "admin" | "manager" | "accountant") {
    requestHeaders = new Headers({ cookie });
    return requireRole(role);
  }

  it("refuses manager and accountant attempts to manage users", async () => {
    const manager = await signIn("manager@example.local", "manager-password");
    requestHeaders = new Headers({ cookie: manager.cookie });
    await expect(
      createUserWithTemporaryPassword({
        name: "Nope",
        email: "nope@example.local",
        role: "manager",
        temporaryPassword: "temp-password",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    const accountant = await signIn("accountant@example.local", "accountant-password");
    requestHeaders = new Headers({ cookie: accountant.cookie });
    await expect(
      createUserWithTemporaryPassword({
        name: "Nope",
        email: "nope2@example.local",
        role: "accountant",
        temporaryPassword: "temp-password",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("creates users, changes roles, resets passwords, and protects the last admin", async () => {
    const adminCookie = await signInAdmin();
    requestHeaders = new Headers({ cookie: adminCookie });

    const created = await createUserWithTemporaryPassword({
      name: "New Manager",
      email: "new-manager@example.local",
      role: "manager",
      temporaryPassword: "temp-password",
    });
    expect(created.mustChangePassword).toBe(true);

    await changeUserRole({ userId: created.id, role: "accountant" });
    await resetUserPassword({ userId: created.id, temporaryPassword: "another-temp" });
    await disableUser({ userId: created.id });
    await enableUser({ userId: created.id });

    await expect(
      disableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa5" }),
    ).resolves.toBeTruthy();

    await expect(
      changeUserRole({
        userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1",
        role: "manager",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });

    await expect(
      disableUser({ userId: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaa1" }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
  });

  it("stores login limits in the database and survives a new process-style read", async () => {
    const key = "login:password:198.51.100.20:manager@example.local";
    for (let i = 0; i < LOGIN_LIMIT_MAX; i += 1) {
      const result = await consumeLoginAttempt(key);
      expect(result.allowed).toBe(true);
    }
    const blocked = await consumeLoginAttempt(key);
    expect(blocked.allowed).toBe(false);

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select count from rate_limit where `key` = ?",
      [key],
    );
    expect(Number(rows[0]?.count)).toBe(LOGIN_LIMIT_MAX);

    for (let i = 0; i < LOGIN_LIMIT_MAX; i += 1) {
      await signIn("manager@example.local", "wrong-password", "198.51.100.30");
    }
    const limited = await signIn("manager@example.local", "manager-password", "198.51.100.30");
    expect(limited.response.status).toBe(429);
  });

  it("counts two-factor attempts against the database limit", async () => {
    const first = await signIn("admin@example.local", "admin-password", "198.51.100.40");
    for (let i = 0; i < LOGIN_LIMIT_MAX; i += 1) {
      await authRequest("/two-factor/verify-totp", {
        method: "POST",
        cookie: first.cookie,
        ip: "198.51.100.40",
        body: JSON.stringify({ code: "000000" }),
      });
    }
    const limited = await authRequest("/two-factor/verify-totp", {
      method: "POST",
      cookie: first.cookie,
      ip: "198.51.100.40",
      body: JSON.stringify({ code: "000000" }),
    });
    expect(limited.status).toBe(429);
  });

  it("still limits password attempts when the address headers change every time", async () => {
    const known = await limitedPasswordAttempts("manager@example.local", "wrong-password");
    const unknown = await limitedPasswordAttempts("nobody@example.local", "wrong-password");
    expect(known.status).toBe(429);
    expect(unknown.status).toBe(429);
    expect(known.message).toBe(unknown.message);
    expect(known.message).toBe("Too many sign-in attempts. Try again later.");
    expect(known.retryAfter).toBeGreaterThan(0);
    expect(known.retryAfter).toBeLessThanOrEqual(ACCOUNT_LOGIN_LIMIT_WINDOW_MS / 1000);

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select count from rate_limit where `key` = ?",
      [passwordAccountKey("manager@example.local")],
    );
    expect(Number(rows[0]?.count)).toBe(ACCOUNT_LOGIN_LIMIT_MAX);
  });

  it("still limits authenticator attempts when the address headers change every time", async () => {
    const first = await signIn("admin@example.local", "admin-password", "198.51.100.50");
    expect(first.body?.twoFactorRedirect).toBe(true);
    for (let i = 0; i < ACCOUNT_LOGIN_LIMIT_MAX; i += 1) {
      const attempt = await authRequest("/two-factor/verify-totp", {
        method: "POST",
        cookie: first.cookie,
        headers: rotatingAddressHeaders(i),
        body: JSON.stringify({ code: "000000" }),
      });
      expect(attempt.status).not.toBe(429);
    }
    const limited = await authRequest("/two-factor/verify-totp", {
      method: "POST",
      cookie: first.cookie,
      headers: rotatingAddressHeaders(ACCOUNT_LOGIN_LIMIT_MAX),
      body: JSON.stringify({ code: "000000" }),
    });
    expect(limited.status).toBe(429);
    const body = (await limited.json()) as { message?: string };
    expect(body.message).toBe("Too many authenticator attempts. Try again later.");
  });

  it("counts simultaneous password attempts against the account limit", async () => {
    const attempts = await Promise.all(
      Array.from({ length: ACCOUNT_LOGIN_LIMIT_MAX + 8 }, (_, index) =>
        authRequest("/sign-in/email", {
          method: "POST",
          headers: rotatingAddressHeaders(index),
          body: JSON.stringify({
            email: "manager@example.local",
            password: "wrong-password",
          }),
        }),
      ),
    );
    const statuses = attempts.map((response) => response.status);
    expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
    expect(statuses.filter((status) => status !== 429).length).toBeLessThanOrEqual(
      ACCOUNT_LOGIN_LIMIT_MAX,
    );

    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select count from rate_limit where `key` = ?",
      [passwordAccountKey("manager@example.local")],
    );
    expect(Number(rows[0]?.count)).toBe(ACCOUNT_LOGIN_LIMIT_MAX);
  });

  it("counts simultaneous authenticator attempts against the account limit", async () => {
    const first = await signIn("admin@example.local", "admin-password", "198.51.100.60");
    expect(first.body?.twoFactorRedirect).toBe(true);
    const attempts = await Promise.all(
      Array.from({ length: ACCOUNT_LOGIN_LIMIT_MAX + 8 }, (_, index) =>
        authRequest("/two-factor/verify-totp", {
          method: "POST",
          cookie: first.cookie,
          headers: rotatingAddressHeaders(index + 30),
          body: JSON.stringify({ code: "000000" }),
        }),
      ),
    );
    const statuses = attempts.map((response) => response.status);
    expect(statuses.filter((status) => status === 429).length).toBeGreaterThan(0);
    expect(statuses.filter((status) => status !== 429).length).toBeLessThanOrEqual(
      ACCOUNT_LOGIN_LIMIT_MAX,
    );
  });

  it("refuses cross-site state-changing requests and ignores a missing header", async () => {
    expect(
      isForbiddenCrossSiteRequest(
        new Request("http://127.0.0.1:43147/api/auth/sign-out", {
          method: "POST",
          headers: { "sec-fetch-site": "cross-site" },
        }),
      ),
    ).toBe(true);
    expect(
      isForbiddenCrossSiteRequest(
        new Request("http://127.0.0.1:43147/api/auth/sign-out", {
          method: "POST",
        }),
      ),
    ).toBe(false);

    const refused = await handleCrossSite();
    expect(refused.status).toBe(403);
  });

  async function handleCrossSite() {
    const { handleAuthRequest } = await import("@/lib/auth-handler");
    return handleAuthRequest(
      new Request("http://127.0.0.1:43147/api/auth/sign-out", {
        method: "POST",
        headers: {
          "sec-fetch-site": "cross-site",
          origin: "https://evil.example",
        },
      }),
    );
  }

  it("does not treat a mismatched Host as the CSRF check", async () => {
    const response = await authRequest("/sign-in/email", {
      method: "POST",
      ip: "203.0.113.55",
      headers: {
        host: "internal-hostinger-upstream",
        "sec-fetch-site": "same-origin",
      },
      body: JSON.stringify({
        email: "manager@example.local",
        password: "manager-password",
      }),
    });
    expect(response.ok).toBe(true);
  });
});
