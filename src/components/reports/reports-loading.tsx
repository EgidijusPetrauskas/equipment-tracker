"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";

export function ReportsLoading() {
  const { t } = useI18n();
  return (
    <div
      className="mx-auto flex w-full max-w-7xl flex-col gap-4"
      aria-busy="true"
      aria-live="polite"
    >
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
      <p className="text-sm text-muted-foreground">{t.reports.loading}</p>
    </div>
  );
}
