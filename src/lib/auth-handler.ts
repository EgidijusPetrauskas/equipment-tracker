import { eq } from "drizzle-orm";
import { db } from "@/db";
import { user } from "@/db/schema";
import type { Dictionary } from "@/i18n/dictionaries";
import { languageCookieHeader } from "@/i18n/language-cookie";
import { auth } from "@/lib/auth";
import { getClientIp } from "@/lib/client-ip";
import {
  crossSiteRefusalResponse,
  isForbiddenCrossSiteRequest,
} from "@/lib/csrf";
import {
  consumeAddressAndAccountLimits,
  emailForUserId,
  passwordAccountKey,
  passwordAttemptKey,
  pendingTwoFactorAccountId,
  resetLoginAttempts,
  twoFactorAccountKey,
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

type AuthErrorBody = {
  code: keyof Dictionary["authErrors"];
  message: string;
};

function tooManyAttempts(body: AuthErrorBody, retryAfterSeconds: number): Response {
  return Response.json(
    body,
    {
      status: 429,
      headers: { "X-Retry-After": String(retryAfterSeconds) },
    },
  );
}

export async function handleAuthRequest(request: Request): Promise<Response> {
  if (isForbiddenCrossSiteRequest(request)) {
    return crossSiteRefusalResponse();
  }

  const path = authPath(request);
  if (isSignUpPath(path)) {
    return Response.json(
      {
        code: "SIGN_UP_DISABLED",
        message: "Public sign-up is disabled.",
      } satisfies AuthErrorBody,
      { status: 403 },
    );
  }

  const ip = getClientIp(request.headers);
  let addressKey: string | null = null;
  let accountKey: string | null = null;
  let passwordEmail = "";

  if (request.method === "POST" && path === "/sign-in/email") {
    const body = await readJsonBody(request);
    passwordEmail = typeof body.email === "string" ? body.email : "";
    addressKey = passwordAttemptKey(ip, passwordEmail);
    accountKey = passwordAccountKey(passwordEmail);
    const limit = await consumeAddressAndAccountLimits(addressKey, accountKey);
    if (!limit.allowed) {
      return tooManyAttempts(
        {
          code: "TOO_MANY_SIGN_IN_ATTEMPTS",
          message: "Too many sign-in attempts. Try again later.",
        },
        limit.retryAfterSeconds,
      );
    }
  }

  if (
    request.method === "POST" &&
    (path === "/two-factor/verify-totp" ||
      path === "/two-factor/verify-backup-code")
  ) {
    const accountId = await pendingTwoFactorAccountId(request.headers);
    addressKey = twoFactorAttemptKey(ip);
    accountKey = twoFactorAccountKey(accountId);
    const limit = await consumeAddressAndAccountLimits(addressKey, accountKey);
    if (!limit.allowed) {
      return tooManyAttempts(
        {
          code: "TOO_MANY_CODE_ATTEMPTS",
          message: "Too many authenticator attempts. Try again later.",
        },
        limit.retryAfterSeconds,
      );
    }
  }

  const response = await auth.handler(request);
  let signedInUserId: string | null = null;

  if (addressKey && accountKey && response.ok && path === "/sign-in/email") {
    const payload = (await response.clone().json().catch(() => null)) as
      | { twoFactorRedirect?: boolean; user?: { id?: string } }
      | null;
    if (!payload?.twoFactorRedirect) {
      await resetLoginAttempts(addressKey);
      await resetLoginAttempts(accountKey);
      signedInUserId = payload?.user?.id ?? null;
    }
  }

  if (
    addressKey &&
    accountKey &&
    response.ok &&
    (path === "/two-factor/verify-totp" ||
      path === "/two-factor/verify-backup-code")
  ) {
    await resetLoginAttempts(addressKey);
    await resetLoginAttempts(accountKey);
    const payload = (await response.clone().json().catch(() => null)) as
      | { user?: { id?: string } }
      | null;
    if (payload?.user?.id) {
      signedInUserId = payload.user.id;
      const email = await emailForUserId(payload.user.id);
      if (email) {
        await resetLoginAttempts(passwordAccountKey(email));
      }
      await resetLoginAttempts(twoFactorAccountKey(payload.user.id));
    }
  }

  return signedInUserId ? finishSignIn(response, signedInUserId) : response;
}

/**
 * The saved language replaces whatever was picked on the login page, so the
 * login page also shows it after the next sign-out.
 */
async function finishSignIn(response: Response, userId: string): Promise<Response> {
  await db
    .update(user)
    .set({ lastLoginAt: new Date() })
    .where(eq(user.id, userId));
  const [row] = await db
    .select({ language: user.language })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row) return response;
  const headers = new Headers(response.headers);
  headers.append("set-cookie", languageCookieHeader(row.language));
  return new Response(response.body, {
    status: response.status,
    statusText: response.statusText,
    headers,
  });
}
