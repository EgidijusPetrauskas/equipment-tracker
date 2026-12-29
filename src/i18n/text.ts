import type { Locale } from "@/i18n/locale";

export type MessageParams = Record<string, string | number>;

/** Shown where there is no value. */
export const EMPTY_VALUE = "—";

export type PluralMessage = { one: string; few: string; other: string };

/** Replaces {name} placeholders in a message. */
export function fill(template: string, params: MessageParams = {}): string {
  return template.replace(/\{(\w+)\}/g, (placeholder, key: string) => {
    if (key in params) return String(params[key]);
    if (process.env.NODE_ENV !== "production") {
      throw new Error(`Missing value for ${placeholder} in "${template}"`);
    }
    return placeholder;
  });
}

const pluralRules: Record<Locale, Intl.PluralRules> = {
  lt: new Intl.PluralRules("lt"),
  en: new Intl.PluralRules("en"),
};

/** Lithuanian needs three forms: 1 or 21, then 2 to 9, then 0 or 10 to 20. */
export function pluralText(
  locale: Locale,
  message: PluralMessage,
  count: number,
  params: MessageParams = {},
): string {
  const category = pluralRules[locale].select(count);
  const template =
    category === "one" || category === "few" ? message[category] : message.other;
  return fill(template, { ...params, count });
}

const nameCollator = new Intl.Collator("lt", { sensitivity: "base", numeric: true });

/** Lithuanian alphabetical order, in both languages, because the names are Lithuanian. */
export function compareNames(a: string, b: string): number {
  return nameCollator.compare(a, b);
}

/** Lower case without diacritics, so "zalias" finds "žalias" and the other way round. */
export function foldForSearch(value: string): string {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
}
