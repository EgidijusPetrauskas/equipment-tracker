import { Suspense } from "react";
import {
  loadReportFilterOptions,
  loadReportPage,
  parseReportPages,
} from "@/app/reports/data";
import { parseReportQuery } from "@/app/reports/params";
import { NoAccess, PageHeading } from "@/components/records/page-states";
import { ReportsFilters } from "@/components/reports/reports-filters";
import { ReportsLoading } from "@/components/reports/reports-loading";
import { ReportsResults } from "@/components/reports/reports-results";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { errorText } from "@/i18n/errors";
import { getI18n } from "@/i18n/server";
import { isAuthError } from "@/lib/auth-errors";
import type { SearchParams } from "@/lib/paging";
import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";

function ReportProblem({ title, message }: { title: string; message: string }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

async function ReportsContent({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const user = await requireAppPage();
  const i18n = await getI18n();
  const words = i18n.t.reports;
  if (!hasPermission(user.role, "reports.export")) {
    return <NoAccess title={words.unavailable} />;
  }

  const raw = await searchParams;
  let query;
  try {
    query = parseReportQuery(raw);
  } catch (error) {
    const options = await loadReportFilterOptions();
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <ReportsFilters query={parseReportQuery({})} options={options} />
        <ReportProblem
          title={words.checkFilters}
          message={errorText(i18n, error, "reportFiltersUnreadable")}
        />
      </div>
    );
  }

  let data;
  try {
    data = await loadReportPage(query, parseReportPages(raw));
  } catch (error) {
    if (isAuthError(error)) throw error;
    console.error(error);
    return (
      <div className="flex min-w-0 flex-col gap-4">
        <ReportsFilters query={query} options={{ locations: [] }} />
        <ReportProblem title={words.failedTitle} message={words.failedText} />
      </div>
    );
  }

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <ReportsFilters query={query} options={data.options} />
      <ReportsResults query={query} data={data} />
    </div>
  );
}

export default async function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const words = (await getI18n()).t.reports;
  return (
    <div className="mx-auto flex w-full max-w-7xl min-w-0 flex-col gap-4 overflow-x-hidden">
      <PageHeading title={words.title} intro={words.intro} />
      <Suspense fallback={<ReportsLoading />}>
        <ReportsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
