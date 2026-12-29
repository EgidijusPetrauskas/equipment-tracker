import Link from "next/link";
import { Badge } from "@/components/ui/badge";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime, formatEuro, placeLabel } from "@/lib/format";
import type { PlacedRow } from "@/lib/placements";
import { subjectHref, type Subject } from "@/lib/subjects";
import { text } from "@/lib/text";

export type PlacementListOptions = {
  /** Leave out a column that is the same for every row. */
  hide?: "site" | "holder";
  /** Reports also show the serial number and the last move. */
  detailed?: boolean;
};

type Column = {
  label: string;
  value: (row: PlacedRow) => string;
  /** Shown on phones without its label. */
  plain?: boolean;
};

const labels = text.records;

function columnsFor(subject: Subject, { hide, detailed }: PlacementListOptions): Column[] {
  const optional = (value: string | null) => value ?? text.common.none;
  const columns: Column[] =
    subject === "equipment" && detailed
      ? [{ label: labels.serialNumber, value: (row) => optional(row.serialNumber) }]
      : [];
  if (subject === "employee") {
    columns.push({ label: labels.phone, value: (row) => optional(row.phone), plain: true });
  }
  if (hide !== "site") columns.push({ label: labels.site, value: placeLabel });
  if (subject === "equipment" && hide !== "holder") {
    columns.push({ label: labels.employee, value: (row) => optional(row.holderName) });
  }
  if (detailed) {
    columns.push({
      label: labels.lastMoved,
      value: (row) => formatDateTime(row.lastMovedAt),
    });
  }
  if (subject === "equipment") {
    columns.push({
      label: labels.purchaseValue,
      value: (row) => formatEuro(row.purchaseValue),
    });
  }
  return columns;
}

function RowBadges({ row }: { row: PlacedRow }) {
  return (
    <>
      {row.inRepair ? <Badge variant="secondary">{text.records.inRepair}</Badge> : null}
      {row.archived ? <Badge variant="outline">{text.common.archived}</Badge> : null}
    </>
  );
}

/** Cards on phones, a table on wider screens. The same columns serve equipment and employees. */
export function PlacementList({
  subject,
  rows,
  ...options
}: { subject: Subject; rows: PlacedRow[] } & PlacementListOptions) {
  const columns = columnsFor(subject, options);
  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={subjectHref(subject, row.id)}
              className="flex min-h-14 min-w-0 flex-col gap-1 rounded-xl border bg-card px-4 py-3 text-sm hover:bg-muted"
            >
              <span className="flex flex-wrap items-center gap-2 text-base font-medium break-words">
                {row.name}
                <RowBadges row={row} />
              </span>
              {row.inventoryNumber ? (
                <span className="text-muted-foreground">{row.inventoryNumber}</span>
              ) : null}
              {columns.map((column) => {
                const value = column.value(row);
                if (value === text.common.none) return null;
                return (
                  <span key={column.label} className="break-words">
                    {column.plain ? null : (
                      <span className="text-muted-foreground">{column.label}: </span>
                    )}
                    {value}
                  </span>
                );
              })}
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              {subject === "equipment" ? <TableHead>{labels.number}</TableHead> : null}
              <TableHead>{labels.name}</TableHead>
              {columns.map((column) => (
                <TableHead key={column.label}>{column.label}</TableHead>
              ))}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                {row.inventoryNumber ? <TableCell>{row.inventoryNumber}</TableCell> : null}
                <TableCell className="whitespace-normal">
                  <span className="flex flex-wrap items-center gap-2">
                    <Link
                      className="font-medium underline-offset-4 hover:underline"
                      href={subjectHref(subject, row.id)}
                    >
                      {row.name}
                    </Link>
                    <RowBadges row={row} />
                  </span>
                </TableCell>
                {columns.map((column) => (
                  <TableCell key={column.label} className="whitespace-normal">
                    {column.value(row)}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}
