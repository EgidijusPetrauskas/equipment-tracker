import { LANGUAGE_COOKIE, LANGUAGE_COOKIE_MAX_AGE, type Locale } from "@/i18n/locale";
import { getBetterAuthUrl } from "@/lib/env";

/** Readable by scripts so the last-resort error page knows the language. */
export function languageCookieOptions() {
  return {
    name: LANGUAGE_COOKIE,
    path: "/",
    maxAge: LANGUAGE_COOKIE_MAX_AGE,
    sameSite: "lax",
    secure: getBetterAuthUrl().startsWith("https://"),
  } as const;
}

export function languageCookieHeader(locale: Locale): string {
  const { name, path, maxAge, secure } = languageCookieOptions();
  return `${name}=${locale}; Path=${path}; Max-Age=${maxAge}; SameSite=Lax${secure ? "; Secure" : ""}`;
}
