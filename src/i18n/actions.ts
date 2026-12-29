"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { cookies } from "next/headers";
import { db } from "@/db";
import { user as userTable } from "@/db/schema";
import { errorText, LocalizedError } from "@/i18n/errors";
import { isLocale } from "@/i18n/locale";
import { languageCookieOptions } from "@/i18n/language-cookie";
import { getI18n } from "@/i18n/server";
import type { ActionResult } from "@/lib/action-result";
import { assertSameSiteRequest } from "@/lib/request-guard";
import { getCurrentUser } from "@/lib/session";

export async function setLanguageAction(language: string): Promise<ActionResult> {
  try {
    await assertSameSiteRequest();
    if (!isLocale(language)) {
      throw new LocalizedError("languageUnknown");
    }
    const user = await getCurrentUser();
    if (user) {
      await db.update(userTable).set({ language }).where(eq(userTable.id, user.id));
    }
    (await cookies()).set({ value: language, ...languageCookieOptions() });
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (error) {
    return { ok: false, error: errorText(await getI18n(), error, "changeNotSaved") };
  }
}
