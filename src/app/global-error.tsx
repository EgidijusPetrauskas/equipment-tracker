"use client";

import { useSyncExternalStore } from "react";
import { AppError } from "@/components/app-error";
import { dictionaries } from "@/i18n/dictionaries";
import { DEFAULT_LOCALE, localeFromCookieHeader } from "@/i18n/locale";
import "./globals.css";

const neverChanges = () => () => {};

/** Replaces the root layout, so it has no provider and reads the cookie itself. */
export default function GlobalError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const locale = useSyncExternalStore(
    neverChanges,
    () => localeFromCookieHeader(document.cookie),
    () => DEFAULT_LOCALE,
  );
  const t = dictionaries[locale];
  return (
    <html lang={locale}>
      <body className="p-4 font-sans">
        <title>{t.app.name}</title>
        <AppError t={t} error={error} retry={retry} />
      </body>
    </html>
  );
}
