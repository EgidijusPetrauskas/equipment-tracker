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
import type { I18n } from "@/i18n";
import { getI18n } from "@/i18n/server";
import { EMPTY_VALUE, fill } from "@/i18n/text";
import { movementTypeLabel, routeLabel } from "@/lib/format";
import type { PageResult } from "@/lib/paging";
import type { MovementRow } from "@/lib/placements";
import { subjectHref } from "@/lib/subjects";

function ReportSection({
  title,
  intro,
  emptyTitle,
  emptyText,
  result,
  hrefFor,
  children,
}: {
  title: string;
  intro: string;
  emptyTitle: string;
  emptyText: string;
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
        <RecordsEmpty title={emptyTitle} description={emptyText} />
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

function MovementTable({
  i18n: { t, dateTime },
  rows,
}: {
  i18n: I18n;
  rows: MovementRow[];
}) {
  const words = t.reports;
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
                {movementTypeLabel(t, row.subject, row.type)}: {routeLabel(t, row)}
              </span>
              {row.employeeName ? (
                <span>
                  <span className="text-muted-foreground">{words.handedTo}: </span>
                  {row.employeeName}
                </span>
              ) : null}
              <span className="text-muted-foreground">
                {words.happened}: {dateTime(row.effectiveAt)}
              </span>
              <span className="text-muted-foreground">
                {words.entered}: {dateTime(row.recordedAt)}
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
              <TableHead>{words.handedTo}</TableHead>
              <TableHead>{words.happened}</TableHead>
              <TableHead>{words.entered}</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={row.id}>
                <TableCell>{movementTypeLabel(t, row.subject, row.type)}</TableCell>
                <TableCell className="whitespace-normal">
                  <Link
                    href={subjectHref(row.subject, row.subjectId)}
                    className="font-medium underline-offset-4 hover:underline"
                  >
                    {movedName(row)}
                  </Link>
                </TableCell>
                <TableCell className="whitespace-normal">{routeLabel(t, row)}</TableCell>
                <TableCell className="whitespace-normal">
                  {row.employeeName ?? EMPTY_VALUE}
                </TableCell>
                <TableCell>{dateTime(row.effectiveAt)}</TableCell>
                <TableCell>{dateTime(row.recordedAt)}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </>
  );
}

export async function ReportsResults({
  query,
  data,
}: {
  query: ReportQuery;
  data: ReportPageData;
}) {
  const i18n = await getI18n();
  const words = i18n.t.reports;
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
        title={fill(words.equipmentOn, { date: query.date })}
        intro={words.equipmentText}
        emptyTitle={words.noEquipmentTitle}
        emptyText={words.emptyText}
        result={equipment}
        hrefFor={hrefWith("equipmentPage")}
      >
        <PlacementList subject="equipment" rows={equipment.rows} detailed />
      </ReportSection>
      <ReportSection
        title={fill(words.employeesOn, { date: query.date })}
        intro={words.employeesText}
        emptyTitle={words.noEmployeesTitle}
        emptyText={words.emptyText}
        result={employees}
        hrefFor={hrefWith("employeesPage")}
      >
        <PlacementList subject="employee" rows={employees.rows} detailed />
      </ReportSection>
      <ReportSection
        title={fill(words.movementsBetween, { from: query.from, to: query.to })}
        intro={words.movementsText}
        emptyTitle={words.noMovementsTitle}
        emptyText={words.emptyText}
        result={movements}
        hrefFor={hrefWith("movementsPage")}
      >
        <MovementTable i18n={i18n} rows={movements.rows} />
      </ReportSection>
    </div>
  );
}
