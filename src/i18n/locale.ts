export const LOCALES = ["lt", "en"] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "lt";

export const LOCALE_NAMES: Record<Locale, string> = {
  lt: "Lietuvių",
  en: "English",
};

export const LANGUAGE_COOKIE = "language";
export const LANGUAGE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

export function isLocale(value: unknown): value is Locale {
  return (LOCALES as readonly unknown[]).includes(value);
}

export function localeFromCookieHeader(cookieHeader: string | null | undefined): Locale {
  for (const part of (cookieHeader ?? "").split(";")) {
    const [name, value] = part.trim().split("=");
    if (name === LANGUAGE_COOKIE && isLocale(value)) return value;
  }
  return DEFAULT_LOCALE;
}
