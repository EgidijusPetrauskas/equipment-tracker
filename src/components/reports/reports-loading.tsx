import { Skeleton } from "@/components/ui/skeleton";
import { text } from "@/lib/text";

export function ReportsLoading() {
  return (
    <div
      className="mx-auto flex w-full max-w-7xl flex-col gap-4"
      aria-busy="true"
      aria-live="polite"
    >
      <Skeleton className="h-40 w-full" />
      <Skeleton className="h-64 w-full" />
      <p className="text-sm text-muted-foreground">{text.reports.loading}</p>
    </div>
  );
}
