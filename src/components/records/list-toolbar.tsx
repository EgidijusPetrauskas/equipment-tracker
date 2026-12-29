import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { recordsHref } from "@/lib/paging";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";

export function ListToolbar({
  search,
  archived,
  basePath,
  addHref,
  addLabel,
  extra,
  kind,
}: {
  search: string;
  archived: boolean;
  basePath: string;
  addHref?: string;
  addLabel?: string;
  extra?: React.ReactNode;
  kind?: string;
}) {
  const activeHref = recordsHref(basePath, { q: search, kind });
  const archivedHref = recordsHref(basePath, {
    q: search,
    kind,
    view: "archived",
  });

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap gap-2">
        <Link
          href={activeHref}
          className={cn(
            buttonVariants({ variant: archived ? "outline" : "default" }),
            "h-11 px-4",
          )}
        >
          Active
        </Link>
        <Link
          href={archivedHref}
          className={cn(
            buttonVariants({ variant: archived ? "default" : "outline" }),
            "h-11 px-4",
          )}
        >
          Archived
        </Link>
        {addHref && addLabel ? (
          <Link href={addHref} className={cn(buttonVariants(), "ml-auto h-11 px-4")}>
            {addLabel}
          </Link>
        ) : null}
      </div>
      <form className="flex flex-col gap-2 sm:flex-row" method="get">
        {archived ? <input type="hidden" name="view" value="archived" /> : null}
        <Input
          name="q"
          defaultValue={search}
          placeholder="Search"
          aria-label="Search"
          className="h-11"
        />
        {extra}
        <Button type="submit" className="h-11 px-4">
          Search
        </Button>
      </form>
    </div>
  );
}
