import { Skeleton } from "@/components/ui/skeleton";

export function ReportsLoading() {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4" aria-busy="true" aria-live="polite">
      <div className="space-y-2">
        <Skeleton className="h-8 w-40" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
      <p className="text-sm text-muted-foreground">Loading locations for the chosen date…</p>
    </div>
  );
}
