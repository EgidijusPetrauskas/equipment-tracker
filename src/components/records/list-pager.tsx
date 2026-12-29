import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import type { PageResult } from "@/lib/paging";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

function PagerLink({ href, label }: { href: string | null; label: string }) {
  const className = cn(buttonVariants({ variant: "outline" }), "h-11 px-4");
  if (!href) {
    return (
      <span aria-disabled="true" className={cn(className, "pointer-events-none opacity-50")}>
        {label}
      </span>
    );
  }
  return (
    <Link href={href} className={className}>
      {label}
    </Link>
  );
}

export function ListPager({
  result,
  hrefFor,
}: {
  result: Pick<PageResult<unknown>, "page" | "pageCount" | "total">;
  hrefFor: (page: number) => string;
}) {
  const { page, pageCount, total } = result;
  if (total === 0) return null;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-sm text-muted-foreground">
        {text.common.pager(total, page, pageCount)}
      </p>
      {pageCount > 1 ? (
        <div className="grid grid-cols-2 gap-2 sm:max-w-sm">
          <PagerLink
            href={page > 1 ? hrefFor(page - 1) : null}
            label={text.common.previous}
          />
          <PagerLink
            href={page < pageCount ? hrefFor(page + 1) : null}
            label={text.common.next}
          />
        </div>
      ) : null}
    </div>
  );
}
