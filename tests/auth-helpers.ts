import { hashPassword, symmetricEncrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import mysql from "mysql2/promise";
import { handleAuthRequest } from "@/lib/auth-handler";

export const AUTH_ORIGIN = process.env.BETTER_AUTH_URL || "http://127.0.0.1:43147";

export type TestRole = "admin" | "manager" | "accountant";

export async function resetAuthTables(pool: mysql.Pool) {
  await pool.query("delete from movement_submissions");
  await pool.query("delete from movements where type = 'correction'");
  await pool.query("delete from movements");
  await pool.query("delete from activity_log");
  await pool.query("delete from two_factor");
  await pool.query("delete from rate_limit");
  await pool.query("delete from verification");
  await pool.query("delete from account");
  await pool.query("delete from session");
  await pool.query("delete from `user`");
}

export async function insertUser(
  pool: mysql.Pool,
  input: {
    id: string;
    name: string;
    email: string;
    password: string;
    role: TestRole;
    banned?: boolean;
    twoFactorEnabled?: boolean;
    mustChangePassword?: boolean;
    totpSecret?: string;
  },
) {
  const now = new Date();
  const passwordHash = await hashPassword(input.password);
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
    [crypto.randomUUID(), input.id, input.id, passwordHash, now, now],
  );
  if (input.totpSecret) {
    const secret = await symmetricEncrypt({
      key: process.env.BETTER_AUTH_SECRET!,
      data: input.totpSecret,
    });
    const backupCodes = await symmetricEncrypt({
      key: process.env.BETTER_AUTH_SECRET!,
      data: JSON.stringify(["TEST-BACKUP-CODE"]),
    });
    await pool.query(
      `insert into two_factor
        (id, secret, backup_codes, user_id, verified, failed_verification_count)
       values (?, ?, ?, ?, 1, 0)`,
      [crypto.randomUUID(), secret, backupCodes, input.id],
    );
  }
}

export function cookieHeader(response: Response): string {
  const cookies = response.headers.getSetCookie?.() ?? [];
  return cookies
    .map((cookie) => cookie.split(";")[0])
    .filter(Boolean)
    .join("; ");
}

export async function authRequest(
  path: string,
  init: RequestInit & { cookie?: string; ip?: string } = {},
) {
  const headers = new Headers(init.headers);
  headers.set("origin", AUTH_ORIGIN);
  headers.set("content-type", "application/json");
  if (init.cookie) {
    headers.set("cookie", init.cookie);
  }
  if (init.ip) {
    headers.set("x-real-ip", init.ip);
    headers.set("x-forwarded-for", `${init.ip}, 10.0.0.1`);
  }
  return handleAuthRequest(
    new Request(`${AUTH_ORIGIN}/api/auth${path}`, {
      ...init,
      headers,
    }),
  );
}

export async function signIn(email: string, password: string, ip = "203.0.113.10") {
  const response = await authRequest("/sign-in/email", {
    method: "POST",
    ip,
    body: JSON.stringify({ email, password }),
  });
  return { response, cookie: cookieHeader(response), body: await response.clone().json().catch(() => null) };
}

export async function currentTotp(secret: string) {
  return createOTP(secret).totp();
}
