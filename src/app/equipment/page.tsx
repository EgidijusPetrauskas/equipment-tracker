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
import { formatEuro, formatQuantity } from "@/lib/format";
import { parsePage, recordsHref } from "@/lib/paging";
import { listEquipment } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

function locationSummary(
  locations: Array<{ locationName: string; quantity: number; unit: string }>,
  unit: string,
  totalQuantity: number,
) {
  if (locations.length === 0) {
    return totalQuantity > 0 ? formatQuantity(totalQuantity, unit) : "Not in stock";
  }
  return locations
    .map((row) => `${row.locationName}: ${formatQuantity(row.quantity, row.unit)}`)
    .join(" · ");
}

async function EquipmentList({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; kind?: string; page?: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }

  const params = await searchParams;
  const search = params.q?.trim() ?? "";
  const archived = params.view === "archived";
  const kind =
    params.kind === "individual" || params.kind === "quantity"
      ? params.kind
      : "all";
  const result = await listEquipment({
    search,
    archived,
    kind,
    page: parsePage(params.page),
  });
  const rows = result.rows;
  const listParams = {
    q: search,
    view: archived ? "archived" : undefined,
    kind,
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Equipment
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Individual tools and quantity stock, with where they are now.
        </p>
      </div>
      <ListToolbar
        search={search}
        archived={archived}
        basePath="/equipment"
        addHref={viewer.canWriteEquipment && !archived ? "/equipment/new" : undefined}
        addLabel="Add equipment"
        kind={kind}
        extra={
          <select
            name="kind"
            defaultValue={kind}
            aria-label="Filter by type"
            className="h-11 rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm"
          >
            <option value="all">All types</option>
            <option value="individual">Individual items</option>
            <option value="quantity">Quantity stock</option>
          </select>
        }
      />
      {rows.length === 0 ? (
        <RecordsEmpty
          title={archived ? "No archived equipment" : "No equipment found"}
          description={
            archived
              ? "Archived items will appear here."
              : "Add equipment, or try a different search."
          }
          actionHref={
            viewer.canWriteEquipment && !archived ? "/equipment/new" : undefined
          }
          actionLabel={
            viewer.canWriteEquipment && !archived ? "Add equipment" : undefined
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((row) => (
              <Link key={row.id} href={`/equipment/${row.id}`}>
                <Card>
                  <CardHeader>
                    <CardTitle>{row.name}</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {row.inventoryNumber}
                    </p>
                  </CardHeader>
                  <CardContent className="flex flex-col gap-2">
                    <div className="flex flex-wrap gap-2">
                      <Badge variant="secondary">
                        {row.kind === "individual" ? "Individual" : "Quantity"}
                      </Badge>
                      {row.archived ? <Badge variant="outline">Archived</Badge> : null}
                    </div>
                    <p>{locationSummary(row.locations, row.unit, row.totalQuantity)}</p>
                    <p className="text-muted-foreground">
                      {formatEuro(row.purchaseValue)}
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
                  <TableHead>Number</TableHead>
                  <TableHead>Name</TableHead>
                  <TableHead>Type</TableHead>
                  <TableHead>Where it is</TableHead>
                  <TableHead>Purchase value</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link className="font-medium underline-offset-4 hover:underline" href={`/equipment/${row.id}`}>
                        {row.inventoryNumber}
                      </Link>
                    </TableCell>
                    <TableCell>{row.name}</TableCell>
                    <TableCell>
                      {row.kind === "individual" ? "Individual" : "Quantity"}
                    </TableCell>
                    <TableCell className="whitespace-normal">
                      {locationSummary(row.locations, row.unit, row.totalQuantity)}
                    </TableCell>
                    <TableCell>{formatEuro(row.purchaseValue)}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ListPager
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            noun="items"
            previousHref={recordsHref("/equipment", {
              ...listParams,
              page: result.page - 1,
            })}
            nextHref={recordsHref("/equipment", {
              ...listParams,
              page: result.page + 1,
            })}
          />
        </>
      )}
    </div>
  );
}

export default function EquipmentPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; kind?: string; page?: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="equipment" />}>
      <EquipmentList searchParams={searchParams} />
    </Suspense>
  );
}
