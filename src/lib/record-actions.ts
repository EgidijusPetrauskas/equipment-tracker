import "server-only";

import { revalidatePath } from "next/cache";
import { errorText } from "@/i18n/errors";
import { getI18n } from "@/i18n/server";
import type { ActionResult } from "@/lib/action-result";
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
    for (const path of ["/", "/move", "/equipment", "/employees", "/sites"]) {
      revalidatePath(path);
    }
    return id ? { ok: true, id } : { ok: true };
  } catch (error) {
    return { ok: false, error: errorText(await getI18n(), error) };
  }
}
