import { eq } from "drizzle-orm";
import { db } from "@/db";
import { rateLimit } from "@/db/schema";

export const LOGIN_LIMIT_WINDOW_MS = 15 * 60 * 1000;
export const LOGIN_LIMIT_MAX = 8;

export type LoginLimitResult =
  | { allowed: true }
  | { allowed: false; retryAfterSeconds: number };

function windowExpired(lastRequest: number, now: number): boolean {
  return now - lastRequest >= LOGIN_LIMIT_WINDOW_MS;
}

/**
 * Count one password or two-factor attempt. Stored in rate_limit so the
 * count survives app restarts.
 */
export async function consumeLoginAttempt(
  key: string,
): Promise<LoginLimitResult> {
  const now = Date.now();
  const [existing] = await db
    .select()
    .from(rateLimit)
    .where(eq(rateLimit.key, key))
    .limit(1);

  if (!existing) {
    try {
      await db.insert(rateLimit).values({
        id: crypto.randomUUID(),
        key,
        count: 1,
        lastRequest: now,
      });
      return { allowed: true };
    } catch {
      return consumeLoginAttempt(key);
    }
  }

  if (windowExpired(existing.lastRequest, now)) {
    await db
      .update(rateLimit)
      .set({ count: 1, lastRequest: now })
      .where(eq(rateLimit.id, existing.id));
    return { allowed: true };
  }

  if (existing.count >= LOGIN_LIMIT_MAX) {
    return {
      allowed: false,
      retryAfterSeconds: Math.max(
        1,
        Math.ceil((existing.lastRequest + LOGIN_LIMIT_WINDOW_MS - now) / 1000),
      ),
    };
  }

  await db
    .update(rateLimit)
    .set({ count: existing.count + 1, lastRequest: existing.lastRequest })
    .where(eq(rateLimit.id, existing.id));
  return { allowed: true };
}

export async function resetLoginAttempts(key: string): Promise<void> {
  await db.delete(rateLimit).where(eq(rateLimit.key, key));
}

export function passwordAttemptKey(ip: string, email: string): string {
  return `login:password:${ip}:${email.trim().toLowerCase()}`.slice(0, 255);
}

export function twoFactorAttemptKey(ip: string): string {
  return `login:2fa:${ip}`.slice(0, 255);
}
