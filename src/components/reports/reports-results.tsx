import Link from "next/link";
import type { ReportPageData } from "@/app/reports/data";
import { reportsPageHref, type ReportPages, type ReportQuery } from "@/app/reports/params";
import { ListPager } from "@/components/records/list-pager";
import { RecordsEmpty } from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { formatDateTime, movementTypeLabel, routeLabel } from "@/lib/format";
import type { PageResult } from "@/lib/paging";
import type { MovementRow } from "@/lib/placements";
import { subjectHref } from "@/lib/subjects";
import { text } from "@/lib/text";

const words = text.reports;

function ReportSection({
  title,
  intro,
  emptyTitle,
  result,
  hrefFor,
  children,
}: {
  title: string;
  intro: string;
  emptyTitle: string;
  result: PageResult<unknown>;
  hrefFor: (page: number) => string;
  children: React.ReactNode;
}) {
  return (
    <section className="flex flex-col gap-3">
      <div>
        <h2 className="font-heading text-lg font-semibold">{title}</h2>
        <p className="text-sm text-muted-foreground">{intro}</p>
      </div>
      {result.total === 0 ? (
        <RecordsEmpty title={emptyTitle} description={words.emptyText} />
      ) : (
        children
      )}
      <ListPager result={result} hrefFor={hrefFor} />
    </section>
  );
}

function movedName(row: MovementRow): string {
  return row.inventoryNumber ? `${row.inventoryNumber} ${row.subjectName}` : row.subjectName;
}

function MovementTable({ rows }: { rows: MovementRow[] }) {
  return (
    <>
      <ul className="flex flex-col gap-2 md:hidden">
        {rows.map((row) => (
          <li key={row.id}>
            <Link
              href={subjectHref(row.subject, row.subjectId)}
              className="flex flex-col gap-1 rounded-xl border bg-card px-4 py-3 text-sm hover:bg-muted"
            >
              <span className="text-base font-medium break-words">{movedName(row)}</span>
              <span className="break-words">
                {movementTypeLabel(row.subject, row.type)}: {routeLabel(row)}
              </span>
              {row.employeeName ? (
                <span>
                  <span className="text-muted-foreground">{words.employee}: </span>
                  {row.employeeName}
                </span>
              ) : null}
              <span className="text-muted-foreground">
                {words.happened}: {formatDateTime(row.effectiveAt)}
              </span>
              <span className="text-muted-foreground">
                {words.entered}: {formatDateTime(row.recordedAt)}
              </span>
              {row.note ? <span className="break-words">{row.note}</span> : null}
            </Link>
          </li>
        ))}
      </ul>
      <div className="hidden md:block">
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>{words.type}</TableHead>
              <TableHead>{words.what}</TableHead>
              <TableHead>{words.route}</TableHead>
              <TableHead>{words.employee}</TableHead>
              <TableHead>{words.happened}</TableHead>
              <TableHead>{words.entered}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{movementTypeLabel(row.subject, row.type)}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link
                    href={subjectHref(row.subject, row.subjectId)}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {movedName(row)}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-normal">{routeLabel(row)}</TableCell>
                <TableCell className="whitespace-normal">
                  {row.employeeName ?? text.common.none}
                </TableCell>
                <TableCell>{formatDateTime(row.effectiveAt)}</TableCell>
                <TableCell>{formatDateTime(row.recordedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export function ReportsResults({
  query,
  data,
}: {
  query: ReportQuery;
  data: ReportPageData;
}) {
  const { equipment, employees, movements } = data;
  const hrefWith = (key: keyof ReportPages) => (page: number) =>
    reportsPageHref(query, {
      equipmentPage: equipment.page,
      employeesPage: employees.page,
      movementsPage: movements.page,
      [key]: page,
    });

  return (
    <div className="flex flex-col gap-8">
      <ReportSection
        title={words.equipmentOn(query.date)}
        intro={words.equipmentText}
        emptyTitle={words.noEquipmentTitle}
        result={equipment}
        hrefFor={hrefWith("equipmentPage")}
      >
        <PlacementList subject="equipment" rows={equipment.rows} detailed />
      </ReportSection>
      <ReportSection
        title={words.employeesOn(query.date)}
        intro={words.employeesText}
        emptyTitle={words.noEmployeesTitle}
        result={employees}
        hrefFor={hrefWith("employeesPage")}
      >
        <PlacementList subject="employee" rows={employees.rows} detailed />
      </ReportSection>
      <ReportSection
        title={words.movementsBetween(query.from, query.to)}
        intro={words.movementsText}
        emptyTitle={words.noMovementsTitle}
        result={movements}
        hrefFor={hrefWith("movementsPage")}
      >
        <MovementTable rows={movements.rows} />
      </ReportSection>
    </div>
  );
}
