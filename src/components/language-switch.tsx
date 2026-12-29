"use client";

import { useState, useTransition } from "react";
import { cn } from "cn";
import { setLanguageAction } from "@/i18n/actions";
import { useI18n } from "@/i18n/client";
import { LOCALE_NAMES, LOCALES, type Locale } from "@/i18n/locale";

export function LanguageSwitch() {
  const { locale, t } = useI18n();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  function choose(language: Locale) {
    if (language === locale) return;
    setError(null);
    startTransition(async () => {
      const result = await setLanguageAction(language);
      if (!result.ok) setError(result.error);
    });
  }

  return (
    <div>
      <div
        role="group"
        aria-label={t.language.label}
        className="inline-flex rounded-lg border p-0.5"
      >
        {LOCALES.map((language) => (
          <button
            key={language}
            type="button"
            lang={language}
            aria-pressed={language === locale}
            disabled={pending}
            onClick={() => choose(language)}
            className={cn(
              "h-11 rounded-md px-3 text-sm outline-none focus-visible:ring-3 focus-visible:ring-ring/50 disabled:opacity-60",
              language === locale
                ? "bg-primary font-medium text-primary-foreground"
                : "text-muted-foreground hover:bg-muted",
            )}
          >
            {LOCALE_NAMES[language]}
          </button>
        ))}
      </div>
      {error ? (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}
