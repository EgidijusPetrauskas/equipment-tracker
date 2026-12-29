import Link from "next/link";
import type { ReportPageData } from "@/app/reports/data";
import { reportsPageHref, type ReportQuery } from "@/app/reports/params";
import { RecordsEmpty } from "@/components/records/page-states";
import { buttonVariants } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import { formatMonth, cellLabel, type MonthReport } from "@/lib/month-report";
import type { PageResult } from "@/lib/paging";
import { cn } from "@/lib/utils";

function Pager({
  result,
  hrefFor,
  label,
  t,
}: {
  result: PageResult<unknown>;
  hrefFor: (page: number) => string;
  label: string;
  t: Dictionary;
}) {
  if (result.pageCount <= 1) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <p className="text-muted-foreground">
        {label}
      </p>
      {result.page > 1 ? (
        <Link href={hrefFor(result.page - 1)} className={cn(buttonVariants({ variant: "outline" }), "h-10")}>
          {t.common.back}
        </Link>
      ) : null}
      {result.page < result.pageCount ? (
        <Link href={hrefFor(result.page + 1)} className={cn(buttonVariants({ variant: "outline" }), "h-10")}>
          {t.common.next}
        </Link>
      ) : null}
    </div>
  );
}

function ScrollTable({ children }: { children: React.ReactNode }) {
  return (
    <div className="max-w-full overflow-x-auto rounded-xl border">
      <table className="w-max min-w-full border-separate border-spacing-0 text-sm">{children}</table>
    </div>
  );
}

const sticky = "sticky left-0 z-10 border-r bg-background";

function DaysTable({
  report,
  columns,
  t,
}: {
  report: MonthReport;
  columns: { id: string; label: string }[];
  t: Dictionary;
}) {
  const words = t.reports;
  const indexOf = new Map(report.subjects.map((subject, index) => [subject.id, index]));
  return (
    <ScrollTable>
      <thead>
        <tr className="border-b">
          <th className={cn(sticky, "px-3 py-2 text-left font-medium")}>{words.day}</th>
          {columns.map((column) => (
            <th key={column.id} className="px-3 py-2 text-left font-medium whitespace-nowrap">
              {column.label}
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {report.days.map((day, dayIndex) => (
          <tr key={day} className="border-b last:border-0">
            <th className={cn(sticky, "px-3 py-2 text-left font-medium whitespace-nowrap")}>
              {day}
            </th>
            {columns.map((column) => {
              const cell = report.cells[dayIndex]?.[indexOf.get(column.id) ?? -1] ?? null;
              return (
                <td key={column.id} className="px-3 py-2 whitespace-nowrap">
                  {cellLabel(t, cell)}
                </td>
              );
            })}
          </tr>
        ))}
      </tbody>
    </ScrollTable>
  );
}

function CountsTable({
  report,
  rows,
  withRepair,
  t,
}: {
  report: MonthReport;
  rows: { id: string; label: string }[];
  withRepair: boolean;
  t: Dictionary;
}) {
  const words = t.reports;
  const indexOf = new Map(report.subjects.map((subject, index) => [subject.id, index]));
  return (
    <ScrollTable>
      <thead>
        <tr className="border-b">
          <th className={cn(sticky, "px-3 py-2 text-left font-medium")}>
            {t.excel.equipmentColumn}
          </th>
          {report.sites.map((site) => (
            <th key={site.id} className="px-3 py-2 text-left font-medium whitespace-nowrap">
              {site.name}
            </th>
          ))}
          {withRepair ? (
            <th className="px-3 py-2 text-left font-medium whitespace-nowrap">{words.repairDays}</th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {rows.map((row) => {
          const index = indexOf.get(row.id) ?? -1;
          return (
            <tr key={row.id} className="border-b last:border-0">
              <th className={cn(sticky, "px-3 py-2 text-left font-medium whitespace-nowrap")}>
                {row.label}
              </th>
              {report.sites.map((site, siteIndex) => (
                <td key={site.id} className="px-3 py-2">
                  {report.siteDays[index]?.[siteIndex] ?? 0}
                </td>
              ))}
              {withRepair ? (
                <td className="px-3 py-2">{report.repairDays[index] ?? 0}</td>
              ) : null}
            </tr>
          );
        })}
      </tbody>
    </ScrollTable>
  );
}

export async function ReportsResults({
  query,
  data,
}: {
  query: ReportQuery;
  data: ReportPageData;
}) {
  const { report, columns, rows } = data;
  const { t, locale } = await getI18n();
  const words = t.reports;
  const month = formatMonth(query.month, locale === "lt" ? "lt-LT" : "en-GB");
  const employees = query.view === "employees";
  const emptyTitle =
    query.view === "repairs"
      ? words.noRepairsTitle
      : employees
        ? words.noEmployeesTitle
        : words.noEquipmentTitle;
  const href = (patch: { columnsPage?: number; rowsPage?: number }) =>
    reportsPageHref(query, {
      columnsPage: columns.page,
      rowsPage: rows.page,
      ...patch,
    });

  if (report.subjects.length === 0) {
    return <RecordsEmpty title={emptyTitle} description={words.emptyText} />;
  }

  return (
    <div className="flex min-w-0 flex-col gap-8">
      <section className="flex min-w-0 flex-col gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">
            {employees ? fill(words.daysEmployeeTitle, { month }) : fill(words.daysTitle, { month })}
          </h2>
          <p className="text-sm text-muted-foreground">
            {employees ? words.daysEmployeeText : words.daysText}
          </p>
        </div>
        <DaysTable report={report} columns={columns.rows} t={t} />
        <Pager
          result={columns}
          hrefFor={(page) => href({ columnsPage: page })}
          label={fill(words.columnsPager, {
            page: columns.page,
            pages: columns.pageCount,
            total: columns.total,
          })}
          t={t}
        />
      </section>

      {employees ? null : (
        <section className="flex min-w-0 flex-col gap-3">
          <div>
            <h2 className="font-heading text-lg font-semibold">{fill(words.countsTitle, { month })}</h2>
            <p className="text-sm text-muted-foreground">{words.countsText}</p>
          </div>
          <CountsTable report={report} rows={rows.rows} withRepair t={t} />
          <Pager
            result={rows}
            hrefFor={(page) => href({ rowsPage: page })}
            label={fill(words.rowsPager, {
            page: rows.page,
            pages: rows.pageCount,
            total: rows.total,
          })}
          t={t}
          />
        </section>
      )}
    </div>
  );
}
