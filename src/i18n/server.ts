import "server-only";

import { cookies, headers } from "next/headers";
import { cache } from "react";
import { createI18n, type I18n } from "@/i18n";
import { DEFAULT_LOCALE, isLocale, LANGUAGE_COOKIE, type Locale } from "@/i18n/locale";
import { getAppTimezone } from "@/lib/env";
import { getCurrentUserFromHeaders } from "@/lib/session";

/**
 * The signed-in user's saved language, then the language cookie, then Lithuanian.
 */
export const getLocale = cache(async (): Promise<Locale> => {
  // `cookies()` includes a language chosen in this request. The cookie header does not.
  const chosen = (await cookies()).get(LANGUAGE_COOKIE)?.value;
  const fromCookie = isLocale(chosen) ? chosen : DEFAULT_LOCALE;
  try {
    const user = await getCurrentUserFromHeaders(new Headers(await headers()));
    return user?.language ?? fromCookie;
  } catch {
    // Error text must still have a language when the database is down.
    return fromCookie;
  }
});

export async function getI18n(): Promise<I18n> {
  return createI18n(await getLocale(), getAppTimezone());
}
