"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { AuthError, isAuthError } from "@/lib/auth-errors";
import { isForbiddenCrossSiteRequest } from "@/lib/csrf";
import { requireRole } from "@/lib/session";
import { isAppRole, type AppRole } from "@/lib/roles";
import {
  changeUserRole,
  createUserWithTemporaryPassword,
  disableUser,
  enableUser,
  resetUserAuthenticator,
  resetUserPassword,
} from "@/lib/users";

export type AdminActionResult =
  | { ok: true; temporaryPassword?: string; userName?: string }
  | { ok: false; error: string };

async function guardAdminAction() {
  const requestHeaders = await headers();
  if (
    isForbiddenCrossSiteRequest(
      new Request("http://local/admin", { method: "POST", headers: requestHeaders }),
    )
  ) {
    throw new AuthError("FORBIDDEN", "This request was refused.");
  }
  await requireRole("admin");
}

function fail(error: unknown): AdminActionResult {
  if (isAuthError(error)) {
    return { ok: false, error: error.message };
  }
  return { ok: false, error: "The change could not be saved. Try again." };
}

function refreshAdmin() {
  revalidatePath("/admin");
  revalidatePath("/admin/users");
  revalidatePath("/admin/activity");
}

export async function createUserAction(input: {
  name: string;
  email: string;
  role: string;
}): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    if (!isAppRole(input.role)) {
      return { ok: false, error: "Choose a role." };
    }
    const created = await createUserWithTemporaryPassword({
      name: input.name,
      email: input.email,
      role: input.role,
    });
    refreshAdmin();
    return {
      ok: true,
      temporaryPassword: created.temporaryPassword,
      userName: created.name,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function changeRoleAction(input: {
  userId: string;
  role: string;
}): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    if (!isAppRole(input.role)) {
      return { ok: false, error: "Choose a role." };
    }
    await changeUserRole({ userId: input.userId, role: input.role as AppRole });
    refreshAdmin();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function disableUserAction(userId: string): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    await disableUser({ userId });
    refreshAdmin();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function enableUserAction(userId: string): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    await enableUser({ userId });
    refreshAdmin();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}

export async function resetPasswordAction(userId: string): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    const result = await resetUserPassword({ userId });
    refreshAdmin();
    return {
      ok: true,
      temporaryPassword: result.temporaryPassword,
      userName: result.name,
    };
  } catch (error) {
    return fail(error);
  }
}

export async function resetAuthenticatorAction(
  userId: string,
): Promise<AdminActionResult> {
  try {
    await guardAdminAction();
    await resetUserAuthenticator({ userId });
    refreshAdmin();
    return { ok: true };
  } catch (error) {
    return fail(error);
  }
}
