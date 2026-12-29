import type { Locale } from "@/i18n/locale";
import en from "@/i18n/messages/en.json";
import lt from "@/i18n/messages/lt.json";

export type Dictionary = typeof en;

/** Needing both shapes fails the typecheck when a message is missing from either file. */
export const dictionaries = { lt, en } satisfies Record<Locale, typeof lt & typeof en>;
