import Link from "next/link";
import { Suspense } from "react";
import { ListPager } from "@/components/records/list-pager";
import { ListToolbar } from "@/components/records/list-toolbar";
import {
  RecordsEmpty,
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { parsePage, recordsHref } from "@/lib/paging";
import { listSites } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function SitesList({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  const params = await searchParams;
  const search = params.q?.trim() ?? "";
  const archived = params.view === "archived";
  const result = await listSites({
    search,
    archived,
    page: parsePage(params.page),
  });
  const rows = result.rows;
  const listParams = {
    q: search,
    view: archived ? "archived" : undefined,
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Sites</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          The warehouse and job sites, with the equipment currently there.
        </p>
      </div>
      <ListToolbar
        search={search}
        archived={archived}
        basePath="/sites"
        addHref={viewer.canWriteSites && !archived ? "/sites/new" : undefined}
        addLabel="Add site"
      />
      {rows.length === 0 ? (
        <RecordsEmpty
          title={archived ? "No archived sites" : "No sites found"}
          description={
            archived
              ? "Archived sites will appear here."
              : "Add a job site, or try a different search."
          }
          actionHref={viewer.canWriteSites && !archived ? "/sites/new" : undefined}
          actionLabel={viewer.canWriteSites && !archived ? "Add site" : undefined}
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((row) => (
              <Link key={row.id} href={`/sites/${row.id}`}>
                <Card>
                  <CardHeader>
                    <CardTitle>{row.name}</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {row.address || "No address"}
                    </p>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <Badge variant="secondary">
                      {row.kind === "warehouse" ? "Warehouse" : "Job site"}
                    </Badge>
                    <p>
                      {row.itemCount === 0
                        ? "No equipment here now"
                        : `${row.itemCount} equipment ${row.itemCount === 1 ? "line" : "lines"}`}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Address</TableHead>
                  <TableHead>Equipment here</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link
                        className="font-medium underline-offset-4 hover:underline"
                        href={`/sites/${row.id}`}
                      >
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell>
                      {row.kind === "warehouse" ? "Warehouse" : "Job site"}
                    </TableCell>
                    <TableCell>{row.address || "—"}</TableCell>
                    <TableCell>
                      {row.itemCount === 0 ? "None" : `${row.itemCount}`}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ListPager
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            noun="sites"
            previousHref={recordsHref("/sites", {
              ...listParams,
              page: result.page - 1,
            })}
            nextHref={recordsHref("/sites", {
              ...listParams,
              page: result.page + 1,
            })}
          />
        </>
      )}
    </div>
  );
}

export default function SitesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="sites" />}>
      <SitesList searchParams={searchParams} />
    </Suspense>
  );
}
