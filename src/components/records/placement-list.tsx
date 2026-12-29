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
import type { I18n } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { EMPTY_VALUE } from "@/i18n/text";
import { placeLabel } from "@/lib/format";
import type { PlacedRow } from "@/lib/placements";
import { subjectHref, type Subject } from "@/lib/subjects";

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

function columnsFor(
  { t, dateTime, euro }: I18n,
  subject: Subject,
  { hide, detailed }: PlacementListOptions,
): Column[] {
  const labels = t.records;
  const optional = (value: string | null) => value ?? EMPTY_VALUE;
  const columns: Column[] =
    subject === "equipment" && detailed
      ? [{ label: labels.serialNumber, value: (row) => optional(row.serialNumber) }]
      : [];
  if (subject === "employee") {
    columns.push({ label: labels.phone, value: (row) => optional(row.phone), plain: true });
  }
  if (hide !== "site") columns.push({ label: labels.site, value: (row) => placeLabel(t, row) });
  if (subject === "equipment" && hide !== "holder") {
    columns.push({ label: labels.employee, value: (row) => optional(row.holderName) });
  }
  if (detailed) {
    columns.push({
      label: labels.lastMoved,
      value: (row) => dateTime(row.lastMovedAt),
    });
  }
  if (subject === "equipment") {
    columns.push({
      label: labels.purchaseValue,
      value: (row) => euro(row.purchaseValue),
    });
  }
  return columns;
}

function RowBadges({ row, t }: { row: PlacedRow; t: Dictionary }) {
  return (
    <>
      {row.inRepair ? <Badge variant="secondary">{t.records.inRepair}</Badge> : null}
      {row.archived ? <Badge variant="outline">{t.common.archivedBadge}</Badge> : null}
    </>
  );
}

/** Cards on phones, a table on wider screens. The same columns serve equipment and employees. */
export async function PlacementList({
  subject,
  rows,
  ...options
}: { subject: Subject; rows: PlacedRow[] } & PlacementListOptions) {
  const i18n = await getI18n();
  const { t } = i18n;
  const columns = columnsFor(i18n, subject, options);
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
                <RowBadges row={row} t={t} />
              </span>
              {row.inventoryNumber ? (
                <span className="text-muted-foreground">{row.inventoryNumber}</span>
              ) : null}
              {columns.map((column) => {
                const value = column.value(row);
                if (value === EMPTY_VALUE) return null;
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
              {subject === "equipment" ? <TableHead>{t.records.number}</TableHead> : null}
              <TableHead>{t.records.names[subject]}</TableHead>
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
                    <RowBadges row={row} t={t} />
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
