import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { LocationBalance, MovementHistoryRow } from "@/lib/balances";
import {
  formatDateTime,
  formatEuro,
  formatQuantity,
  movementTypeLabel,
} from "@/lib/format";
import {
  REPORT_PAGE_SIZE,
  reportsPageHref,
  type ReportQuery,
} from "@/app/reports/params";

function purchaseLabel(row: LocationBalance): string {
  const amount = formatEuro(row.purchaseValue);
  if (amount === "—") return amount;
  if (row.kind === "quantity") {
    return `${amount} per ${row.unit || "unit"}`;
  }
  return amount;
}

function ReportPager({
  query,
  locationPage,
  movementPage,
  page,
  pageCount,
  total,
  label,
  kind,
}: {
  query: ReportQuery;
  locationPage: number;
  movementPage: number;
  page: number;
  pageCount: number;
  total: number;
  label: string;
  kind: "locations" | "movements";
}) {
  if (total <= REPORT_PAGE_SIZE) return null;
  const previous =
    kind === "locations"
      ? reportsPageHref(query, { locationPage: page - 1, movementPage })
      : reportsPageHref(query, { locationPage, movementPage: page - 1 });
  const next =
    kind === "locations"
      ? reportsPageHref(query, { locationPage: page + 1, movementPage })
      : reportsPageHref(query, { locationPage, movementPage: page + 1 });
  return (
    <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
      <p className="text-sm text-muted-foreground">
        {label}: page {page} of {pageCount}. {total} rows in total. The Excel file
        includes every matching row.
      </p>
      <div className="flex gap-2">
        {page > 1 ? (
          <Link
            href={previous}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Previous
          </Link>
        ) : null}
        {page < pageCount ? (
          <Link
            href={next}
            className={cn(buttonVariants({ variant: "outline", size: "sm" }))}
          >
            Next
          </Link>
        ) : null}
      </div>
    </div>
  );
}

export function ReportsResults({
  query,
  date,
  from,
  to,
  locations,
  locationTotal,
  locationPage,
  movements,
  movementTotal,
  movementPage,
}: {
  query: ReportQuery;
  date: string;
  from: string;
  to: string;
  locations: LocationBalance[];
  locationTotal: number;
  locationPage: number;
  movements: MovementHistoryRow[];
  movementTotal: number;
  movementPage: number;
}) {
  const locationPageCount = Math.max(1, Math.ceil(locationTotal / REPORT_PAGE_SIZE));
  const movementPageCount = Math.max(1, Math.ceil(movementTotal / REPORT_PAGE_SIZE));
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">Locations on {date}</h2>
          <p className="text-sm text-muted-foreground">
            Individual items have one row each. Quantity items have one row per location.
            Purchase value for quantity items is the price per unit, not the total at that
            location.
          </p>
        </div>
        <ReportPager
          query={query}
          locationPage={locationPage}
          movementPage={movementPage}
          page={locationPage}
          pageCount={locationPageCount}
          total={locationTotal}
          label="Locations"
          kind="locations"
        />
        {locations.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>Nothing at a location on this date</EmptyTitle>
              <EmptyDescription>
                No stock matches this date and these filters. Try another day, or clear the
                location, employee, kind, or search filters.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-normal">Inventory number</TableHead>
                    <TableHead className="whitespace-normal">Name</TableHead>
                    <TableHead className="whitespace-normal">Serial number</TableHead>
                    <TableHead className="whitespace-normal">Location</TableHead>
                    <TableHead className="whitespace-normal">Employee</TableHead>
                    <TableHead className="whitespace-normal">Quantity</TableHead>
                    <TableHead className="whitespace-normal">Unit</TableHead>
                    <TableHead className="whitespace-normal">Last moved</TableHead>
                    <TableHead className="whitespace-normal">Purchase value</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {locations.map((row) => (
                    <TableRow key={`${row.itemId}-${row.locationId}`}>
                      <TableCell className="whitespace-normal">{row.inventoryNumber}</TableCell>
                      <TableCell className="whitespace-normal">{row.name}</TableCell>
                      <TableCell className="whitespace-normal">{row.serialNumber ?? "—"}</TableCell>
                      <TableCell className="whitespace-normal">{row.locationName}</TableCell>
                      <TableCell className="whitespace-normal">{row.employeeName ?? "—"}</TableCell>
                      <TableCell>{row.quantity}</TableCell>
                      <TableCell>{row.unit}</TableCell>
                      <TableCell className="whitespace-normal">{formatDateTime(row.lastMovedAt)}</TableCell>
                      <TableCell className="whitespace-normal">{purchaseLabel(row)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="grid gap-3 md:hidden">
              {locations.map((row) => (
                <Card key={`${row.itemId}-${row.locationId}`} size="sm">
                  <CardHeader>
                    <CardTitle>{row.name}</CardTitle>
                    <CardDescription>
                      {row.inventoryNumber}
                      {row.serialNumber ? ` · ${row.serialNumber}` : ""}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-1 text-sm">
                    <p>
                      <span className="text-muted-foreground">Location: </span>
                      {row.locationName}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Employee: </span>
                      {row.employeeName ?? "—"}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Quantity: </span>
                      {formatQuantity(row.quantity, row.unit)}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Last moved: </span>
                      {formatDateTime(row.lastMovedAt)}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Purchase value: </span>
                      {purchaseLabel(row)}
                    </p>
                    {row.kind === "quantity" ? (
                      <Badge variant="secondary">Price per unit</Badge>
                    ) : (
                      <Badge variant="outline">Individual item</Badge>
                    )}
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">
            Movements from {from} to {to}
          </h2>
          <p className="text-sm text-muted-foreground">
            The Excel file includes these movements, with corrections and the date each
            movement was entered. Employees for quantity items appear here.
          </p>
        </div>
        <ReportPager
          query={query}
          locationPage={locationPage}
          movementPage={movementPage}
          page={movementPage}
          pageCount={movementPageCount}
          total={movementTotal}
          label="Movements"
          kind="movements"
        />
        {movements.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No movements in this period</EmptyTitle>
              <EmptyDescription>
                Nothing was received, moved, returned, used, or corrected in this period
                with the current filters.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <>
            <div className="hidden md:block">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="whitespace-normal">Type</TableHead>
                    <TableHead className="whitespace-normal">Item</TableHead>
                    <TableHead className="whitespace-normal">Quantity</TableHead>
                    <TableHead className="whitespace-normal">From</TableHead>
                    <TableHead className="whitespace-normal">To</TableHead>
                    <TableHead className="whitespace-normal">Employee</TableHead>
                    <TableHead className="whitespace-normal">Happened</TableHead>
                    <TableHead className="whitespace-normal">Entered</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {movements.map((row) => (
                    <TableRow key={row.id}>
                      <TableCell className="whitespace-normal">{movementTypeLabel(row.type)}</TableCell>
                      <TableCell className="whitespace-normal">
                        {row.inventoryNumber} · {row.itemName}
                      </TableCell>
                      <TableCell>{formatQuantity(row.quantity, row.unit)}</TableCell>
                      <TableCell className="whitespace-normal">{row.fromLocationName ?? "—"}</TableCell>
                      <TableCell className="whitespace-normal">{row.toLocationName ?? "—"}</TableCell>
                      <TableCell className="whitespace-normal">{row.employeeName ?? "—"}</TableCell>
                      <TableCell className="whitespace-normal">{formatDateTime(row.effectiveAt)}</TableCell>
                      <TableCell className="whitespace-normal">{formatDateTime(row.recordedAt)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
            <div className="grid gap-3 md:hidden">
              {movements.map((row) => (
                <Card key={row.id} size="sm">
                  <CardHeader>
                    <CardTitle>{movementTypeLabel(row.type)}</CardTitle>
                    <CardDescription>
                      {row.inventoryNumber} · {row.itemName}
                    </CardDescription>
                  </CardHeader>
                  <CardContent className="grid gap-1 text-sm">
                    <p>{formatQuantity(row.quantity, row.unit)}</p>
                    <p>
                      {row.fromLocationName ?? "Received"} → {row.toLocationName ?? "Used"}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Employee: </span>
                      {row.employeeName ?? "—"}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Happened: </span>
                      {formatDateTime(row.effectiveAt)}
                    </p>
                    <p>
                      <span className="text-muted-foreground">Entered: </span>
                      {formatDateTime(row.recordedAt)}
                    </p>
                    {row.note ? <p>{row.note}</p> : null}
                  </CardContent>
                </Card>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
