import "server-only";

import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { db } from "@/db";
import { session as sessionTable, user as userTable } from "@/db/schema";
import { AuthError } from "@/lib/auth-errors";
import { auth } from "@/lib/auth";
import { hasPermission, type Permission } from "@/lib/permissions";
import { isAppRole, type AppRole } from "@/lib/roles";
import type { SessionUser } from "@/lib/session-user";

export type { SessionUser };

async function readRequestHeaders(): Promise<Headers> {
  return new Headers(await headers());
}

async function loadUserFromSession(
  requestHeaders: Headers,
): Promise<SessionUser | null> {
  const current = await auth.api.getSession({ headers: requestHeaders });
  if (!current?.user?.id || !current.session?.token) {
    return null;
  }

  const [row] = await db
    .select({
      id: userTable.id,
      name: userTable.name,
      email: userTable.email,
      role: userTable.role,
      banned: userTable.banned,
      twoFactorEnabled: userTable.twoFactorEnabled,
      mustChangePassword: userTable.mustChangePassword,
    })
    .from(userTable)
    .where(eq(userTable.id, current.user.id))
    .limit(1);

  if (!row) {
    await db
      .delete(sessionTable)
      .where(eq(sessionTable.token, current.session.token));
    return null;
  }

  if (row.banned) {
    await db.delete(sessionTable).where(eq(sessionTable.userId, row.id));
    return null;
  }

  if (!isAppRole(row.role)) {
    return null;
  }

  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    twoFactorEnabled: Boolean(row.twoFactorEnabled),
    mustChangePassword: Boolean(row.mustChangePassword),
  };
}

function assertReadyForApp(user: SessionUser): void {
  if (user.mustChangePassword) {
    throw new AuthError(
      "PASSWORD_CHANGE_REQUIRED",
      "Change the temporary password before using the app.",
    );
  }
  if (user.role === "admin" && !user.twoFactorEnabled) {
    throw new AuthError(
      "TWO_FACTOR_SETUP_REQUIRED",
      "Admins must set up an authenticator app before using the app.",
    );
  }
}

/**
 * Signed-in user from the current request, or null.
 * Re-reads the database on every call so a disable takes effect immediately.
 * Returns the user even when a password change or admin two-factor setup is
 * still pending, so those pages can load. App screens should use requireUser().
 */
export async function getCurrentUser(): Promise<SessionUser | null> {
  return loadUserFromSession(await readRequestHeaders());
}

export async function getCurrentUserFromHeaders(
  requestHeaders: Headers,
): Promise<SessionUser | null> {
  return loadUserFromSession(requestHeaders);
}

/**
 * Fully signed-in user who may use the app.
 * Checks the session, disabled access, forced password change, and missing
 * admin two-factor on every call.
 */
export async function requireUser(): Promise<SessionUser> {
  const user = await getCurrentUser();
  if (!user) {
    throw new AuthError("UNAUTHENTICATED", "Sign in to continue.");
  }
  assertReadyForApp(user);
  return user;
}

export async function requireUserFromHeaders(
  requestHeaders: Headers,
): Promise<SessionUser> {
  const user = await getCurrentUserFromHeaders(requestHeaders);
  if (!user) {
    throw new AuthError("UNAUTHENTICATED", "Sign in to continue.");
  }
  assertReadyForApp(user);
  return user;
}

/**
 * Same checks as requireUser(), then requires one of the given roles.
 */
export async function requireRole(...roles: AppRole[]): Promise<SessionUser> {
  const user = await requireUser();
  if (!roles.includes(user.role)) {
    throw new AuthError("FORBIDDEN", "You do not have access to this action.");
  }
  return user;
}

export async function requirePermission(
  permission: Permission,
): Promise<SessionUser> {
  const user = await requireUser();
  if (!hasPermission(user.role, permission)) {
    throw new AuthError("FORBIDDEN", "You do not have access to this action.");
  }
  return user;
}

export function redirectForAuthError(error: unknown): never {
  if (error instanceof AuthError) {
    if (error.code === "PASSWORD_CHANGE_REQUIRED") {
      redirect("/change-password");
    }
    if (error.code === "TWO_FACTOR_SETUP_REQUIRED") {
      redirect("/setup-2fa");
    }
    if (error.code === "FORBIDDEN") {
      redirect("/");
    }
  }
  redirect("/login");
}

/** Page helper: same checks as requireUser(), then redirects instead of throwing. */
export async function requireAppPage(): Promise<SessionUser> {
  try {
    return await requireUser();
  } catch (error) {
    redirectForAuthError(error);
  }
}

export async function requireAdminPage(): Promise<SessionUser> {
  try {
    return await requireRole("admin");
  } catch (error) {
    redirectForAuthError(error);
  }
}
