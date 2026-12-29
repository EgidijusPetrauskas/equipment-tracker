import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";

export function ListPager({
  page,
  pageCount,
  total,
  noun,
  previousHref,
  nextHref,
}: {
  page: number;
  pageCount: number;
  total: number;
  noun: string;
  previousHref: string;
  nextHref: string;
}) {
  const label = total === 1 ? noun.replace(/s$/, "") : noun;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {total} {label} in total. Page {page} of {pageCount}.
      </p>
      {pageCount > 1 ? (
        <div className="grid grid-cols-2 gap-2">
          {page > 1 ? (
            <Link
              href={previousHref}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-11 px-4",
              )}
            >
              Previous
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: "outline" }),
                "pointer-events-none h-11 px-4 opacity-50",
              )}
            >
              Previous
            </span>
          )}
          {page < pageCount ? (
            <Link
              href={nextHref}
              className={cn(
                buttonVariants({ variant: "outline" }),
                "h-11 px-4",
              )}
            >
              Next
            </Link>
          ) : (
            <span
              className={cn(
                buttonVariants({ variant: "outline" }),
                "pointer-events-none h-11 px-4 opacity-50",
              )}
            >
              Next
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}
