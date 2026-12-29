"use client";

import { createContext, useContext, useEffect, useMemo } from "react";
import { createI18n, type I18n } from "@/i18n";
import type { Locale } from "@/i18n/locale";
import { listenForInvalidFields } from "@/i18n/form-validation";

const I18nContext = createContext<I18n | null>(null);

export function I18nProvider({
  locale,
  timeZone,
  children,
}: {
  locale: Locale;
  timeZone: string;
  children: React.ReactNode;
}) {
  const i18n = useMemo(() => createI18n(locale, timeZone), [locale, timeZone]);
  useEffect(() => listenForInvalidFields(document, i18n.t), [i18n]);
  return <I18nContext.Provider value={i18n}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const i18n = useContext(I18nContext);
  if (!i18n) throw new Error("useI18n needs I18nProvider above it.");
  return i18n;
}
