import "server-only";

import { revalidatePath } from "next/cache";
import { isAuthError } from "@/lib/auth-errors";
import type { ActionResult } from "@/lib/action-result";
import { publicErrorMessage } from "@/lib/records";
import { assertSameSiteRequest } from "@/lib/request-guard";
import { requirePermission } from "@/lib/session";
import type { Permission } from "@/lib/permissions";

export function readString(formData: FormData, key: string): string {
  const value = formData.get(key);
  return typeof value === "string" ? value : "";
}

export function readOptionalString(formData: FormData, key: string): string | null {
  const value = readString(formData, key).trim();
  return value ? value : null;
}

export function readCheckbox(formData: FormData, key: string): boolean {
  const value = formData.get(key);
  return value === "on" || value === "true" || value === "1";
}

export async function runRecordAction(
  permission: Permission,
  work: (actorUserId: string) => Promise<string | void>,
  paths: string[],
): Promise<ActionResult> {
  try {
    await assertSameSiteRequest();
    const user = await requirePermission(permission);
    const id = await work(user.id);
    for (const path of paths) {
      revalidatePath(path);
    }
    revalidatePath("/equipment");
    revalidatePath("/sites");
    revalidatePath("/employees");
    return id ? { ok: true, id } : { ok: true };
  } catch (error) {
    if (isAuthError(error)) {
      return { ok: false, error: error.message };
    }
    return { ok: false, error: publicErrorMessage(error) };
  }
}
