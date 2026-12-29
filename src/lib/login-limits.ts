import { createHash } from "node:crypto";
import type { RowDataPacket } from "mysql2";
import { getPool } from "@/db";

/** Per-address limit. Extra layer on top of the per-account limit. */
export const LOGIN_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LIMIT_MAX = 8;

/**
 * Per-account limit. Higher than the address limit, with a short wait, so a
 * stranger who rotates address headers still hits a cap and cannot lock a
 * real user out for long.
 */
export const ACCOUNT_LOGIN_LIMIT_WINDOW_MS = 5 * 60 * 1000;
export const ACCOUNT_LOGIN_LIMIT_MAX = 20;

export type LoginLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

export type LoginLimitRule = {
  max: number;
  windowMs: number;
};

const ADDRESS_RULE: LoginLimitRule = {
  max: LOGIN_LIMIT_MAX,
  windowMs: LOGIN_LIMIT_WINDOW_MS,
};

const ACCOUNT_RULE: LoginLimitRule = {
  max: ACCOUNT_LOGIN_LIMIT_MAX,
  windowMs: ACCOUNT_LOGIN_LIMIT_WINDOW_MS,
};

function windowExpired(lastRequest: number, now: number, windowMs: number): boolean {
  return now - lastRequest >= windowMs;
}

function retryAfterSeconds(lastRequest: number, now: number, windowMs: number): number {
  return Math.max(1, Math.ceil((lastRequest + windowMs - now) / 1000));
}

/**
 * Count one password or two-factor attempt. The row is locked so simultaneous
 * attempts cannot lose updates. Stored in rate_limit so the count survives
 * app restarts.
 */
export async function consumeLoginAttempt(
  key: string,
  rule: LoginLimitRule = ADDRESS_RULE,
): Promise<LoginLimitResult> {
  let lastError: unknown;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    try {
      return await consumeLoginAttemptOnce(key, rule);
    } catch (error) {
      lastError = error;
      const code = (error as { code?: string }).code;
      if (code !== "ER_LOCK_DEADLOCK" && code !== "ER_DUP_ENTRY") {
        throw error;
      }
    }
  }
  throw lastError;
}

async function consumeLoginAttemptOnce(
  key: string,
  rule: LoginLimitRule,
): Promise<LoginLimitResult> {
  const connection = await getPool().getConnection();
  try {
    await connection.beginTransaction();
    const now = Date.now();
    await connection.query(
      `insert into rate_limit (id, \`key\`, count, last_request)
       values (?, ?, 0, ?)
       on duplicate key update id = id`,
      [crypto.randomUUID(), key, now],
    );
    const [rows] = await connection.query<RowDataPacket[]>(
      "select id, count, last_request from rate_limit where `key` = ? for update",
      [key],
    );
    const existing = rows[0];
    if (!existing) {
      throw new Error("Login limit row was not stored.");
    }

    const lastRequest = Number(existing.last_request);
    const count = Number(existing.count);

    if (count === 0 || windowExpired(lastRequest, now, rule.windowMs)) {
      await connection.query(
        "update rate_limit set count = 1, last_request = ? where id = ?",
        [now, existing.id],
      );
      await connection.commit();
      return { allowed: true };
    }

    if (count >= rule.max) {
      await connection.commit();
      return {
        allowed: false,
        retryAfterSeconds: retryAfterSeconds(lastRequest, now, rule.windowMs),
      };
    }

    await connection.query("update rate_limit set count = count + 1 where id = ?", [
      existing.id,
    ]);
    await connection.commit();
    return { allowed: true };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function consumeAddressAndAccountLimits(
  addressKey: string,
  accountKey: string,
): Promise<LoginLimitResult> {
  const address = await consumeLoginAttempt(addressKey, ADDRESS_RULE);
  if (!address.allowed) {
    return address;
  }
  return consumeLoginAttempt(accountKey, ACCOUNT_RULE);
}

export async function resetLoginAttempts(key: string): Promise<void> {
  await getPool().query("delete from rate_limit where `key` = ?", [key]);
}

function emailDigest(email: string): string {
  return createHash("sha256").update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
}

export function passwordAttemptKey(ip: string, email: string): string {
  return `login:password:${ip}:${email.trim().toLowerCase()}`.slice(0, 255);
}

export function passwordAccountKey(email: string): string {
  return `login:account:password:${emailDigest(email)}`;
}

export function twoFactorAttemptKey(ip: string): string {
  return `login:2fa:${ip}`.slice(0, 255);
}

export function twoFactorAccountKey(accountId: string): string {
  return `login:account:2fa:${accountId}`.slice(0, 255);
}

function readCookie(headers: Headers, suffix: string): string | null {
  const raw = headers.get("cookie");
  if (!raw) {
    return null;
  }
  for (const part of raw.split(";")) {
    const trimmed = part.trim();
    const eq = trimmed.indexOf("=");
    if (eq <= 0) {
      continue;
    }
    const name = trimmed.slice(0, eq);
    if (name === suffix || name.endsWith(`.${suffix}`) || name.endsWith(`-${suffix}`)) {
      return decodeURIComponent(trimmed.slice(eq + 1));
    }
  }
  return null;
}

/**
 * Identify the account behind a pending authenticator check. The address
 * headers are ignored. A missing or unknown challenge still gets a stable
 * bucket so the response does not depend on whether the account exists.
 */
export async function pendingTwoFactorAccountId(headers: Headers): Promise<string> {
  const signed = readCookie(headers, "two_factor");
  if (!signed) {
    return "anonymous";
  }
  const identifier = signed.split(".")[0]?.trim() ?? "";
  if (!identifier) {
    return "anonymous";
  }
  const challengeKey = createHash("sha256").update(identifier).digest("hex").slice(0, 32);
  const mapIdentifier = `login-2fa-account:${challengeKey}`;
  const [rows] = await getPool().query<RowDataPacket[]>(
    "select value from verification where identifier = ? limit 1",
    [identifier],
  );
  const userId = rows[0]?.value;
  if (typeof userId === "string" && userId.length > 0) {
    const now = new Date();
    const expires = new Date(now.getTime() + 15 * 60 * 1000);
    const [existingMap] = await getPool().query<RowDataPacket[]>(
      "select id from verification where identifier = ? limit 1",
      [mapIdentifier],
    );
    if (existingMap[0]?.id) {
      await getPool().query(
        "update verification set value = ?, expires_at = ?, updated_at = ? where id = ?",
        [userId, expires, now, existingMap[0].id],
      );
    } else {
      await getPool().query(
        `insert into verification (id, identifier, value, expires_at, created_at, updated_at)
         values (?, ?, ?, ?, ?, ?)`,
        [crypto.randomUUID(), mapIdentifier, userId, expires, now, now],
      );
    }
    return userId;
  }
  const [mapped] = await getPool().query<RowDataPacket[]>(
    "select value from verification where identifier = ? and expires_at > ? limit 1",
    [mapIdentifier, new Date()],
  );
  const mappedUserId = mapped[0]?.value;
  if (typeof mappedUserId === "string" && mappedUserId.length > 0) {
    return mappedUserId;
  }
  return `challenge:${challengeKey}`;
}

export async function emailForUserId(userId: string): Promise<string | null> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "select email from `user` where id = ? limit 1",
    [userId],
  );
  const email = rows[0]?.email;
  return typeof email === "string" ? email : null;
}
