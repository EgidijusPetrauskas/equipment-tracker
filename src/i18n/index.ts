import { dictionaries, type Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/locale";
import { EMPTY_VALUE, pluralText, type MessageParams, type PluralMessage } from "@/i18n/text";

const INTL_LOCALES: Record<Locale, { dates: string; money: string }> = {
  lt: { dates: "lt-LT", money: "lt-LT" },
  en: { dates: "en-GB", money: "en-IE" },
};

type DateValue = Date | string | null | undefined;

export type I18n = {
  locale: Locale;
  timeZone: string;
  t: Dictionary;
  plural: (message: PluralMessage, count: number, params?: MessageParams) => string;
  date: (value: DateValue) => string;
  dateTime: (value: DateValue) => string;
  number: (value: number) => string;
  euro: (value: string | number | null | undefined) => string;
};

function toDate(value: DateValue): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function createI18n(locale: Locale, timeZone: string): I18n {
  const t = dictionaries[locale];
  const intl = INTL_LOCALES[locale];
  const day: Intl.DateTimeFormatOptions =
    locale === "lt"
      ? { year: "numeric", month: "2-digit", day: "2-digit" }
      : { year: "numeric", month: "short", day: "numeric" };
  const time: Intl.DateTimeFormatOptions = {
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  };

  function formatDate(value: DateValue, options: Intl.DateTimeFormatOptions) {
    const date = toDate(value);
    if (!date) return EMPTY_VALUE;
    return new Intl.DateTimeFormat(intl.dates, { timeZone, ...options }).format(date);
  }

  return {
    locale,
    timeZone,
    t,
    plural: (message, count, params) => pluralText(locale, message, count, params),
    date: (value) => formatDate(value, day),
    dateTime: (value) => formatDate(value, { ...day, ...time }),
    number: (value) => new Intl.NumberFormat(intl.money).format(value),
    euro: (value) => {
      if (value == null || value === "") return EMPTY_VALUE;
      const amount = Number(value);
      if (!Number.isFinite(amount)) return EMPTY_VALUE;
      return new Intl.NumberFormat(intl.money, { style: "currency", currency: "EUR" }).format(
        amount,
      );
    },
  };
}
