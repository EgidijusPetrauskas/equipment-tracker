"use client";

import { Skeleton } from "@/components/ui/skeleton";
import { useI18n } from "@/i18n/client";

export function ScreenSkeleton({ screen }: { screen: "home" | "move" }) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          {screen === "home" ? t.home.title : t.records.move}
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">{t.common.loading}</p>
      </div>
      <Skeleton className="h-14 w-full" />
      <Skeleton className="h-12 w-full" />
      <Skeleton className="h-24 w-full" />
      <Skeleton className="h-24 w-full" />
    </div>
  );
}
