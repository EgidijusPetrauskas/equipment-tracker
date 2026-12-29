import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import { auth } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import {
  crossSiteRefusalResponse,
  isForbiddenCrossSiteRequest,
} from "@/lib/csrf";
import {
  consumeLoginAttempt,
  passwordAttemptKey,
  resetLoginAttempts,
  twoFactorAttemptKey,
} from "@/lib/login-limits";

function authPath(request: Request): string {
  const url = new URL(request.url);
  return url.pathname.replace(/^\/api\/auth/, "") || "/";
}

function isSignUpPath(path: string): boolean {
  return path === "/sign-up" || path.startsWith("/sign-up/");
}

async function readJsonBody(request: Request): Promise<Record<string, unknown>> {
  try {
    const clone = request.clone();
    const body = (await clone.json()) as unknown;
    if (body && typeof body === "object") {
      return body as Record<string, unknown>;
    }
  } catch {
    // Ignore non-JSON bodies.
  }
  return {};
}

export async function handleAuthRequest(request: Request): Promise<Response> {
  if (isForbiddenCrossSiteRequest(request)) {
    return crossSiteRefusalResponse();
  }

  const path = authPath(request);
  if (isSignUpPath(path)) {
    return Response.json(
      { message: "Public sign-up is disabled." },
      { status: 403 },
    );
  }

  const ip = getClientIp(request.headers);
  let limitKey: string | null = null;

  if (request.method === "POST" && path === "/sign-in/email") {
    const body = await readJsonBody(request);
    const email = typeof body.email === "string" ? body.email : "";
    limitKey = passwordAttemptKey(ip, email);
    const limit = await consumeLoginAttempt(limitKey);
    if (!limit.allowed) {
      return Response.json(
        { message: "Too many sign-in attempts. Try again later." },
        {
          status: 429,
          headers: { "X-Retry-After": String(limit.retryAfterSeconds) },
        },
      );
    }
  }

  if (
    request.method === "POST" &&
    (path === "/two-factor/verify-totp" ||
      path === "/two-factor/verify-backup-code")
  ) {
    limitKey = twoFactorAttemptKey(ip);
    const limit = await consumeLoginAttempt(limitKey);
    if (!limit.allowed) {
      return Response.json(
        { message: "Too many authenticator attempts. Try again later." },
        {
          status: 429,
          headers: { "X-Retry-After": String(limit.retryAfterSeconds) },
        },
      );
    }
  }

  const response = await auth.handler(request);

  if (limitKey && response.ok && path === "/sign-in/email") {
    const payload = (await response.clone().json().catch(() => null)) as
      | { twoFactorRedirect?: boolean; user?: { id?: string } }
      | null;
    if (!payload?.twoFactorRedirect) {
      await resetLoginAttempts(limitKey);
      if (payload?.user?.id) {
        await markLastLogin(payload.user.id);
      }
    }
  }

  if (
    limitKey &&
    response.ok &&
    (path === "/two-factor/verify-totp" ||
      path === "/two-factor/verify-backup-code")
  ) {
    await resetLoginAttempts(limitKey);
    const payload = (await response.clone().json().catch(() => null)) as
      | { user?: { id?: string } }
      | null;
    if (payload?.user?.id) {
      await markLastLogin(payload.user.id);
    }
  }

  return response;
}

async function markLastLogin(userId: string) {
  await db
    .update(user)
    .set({ lastLoginAt: new Date() })
    .where(eq(user.id, userId));
}
