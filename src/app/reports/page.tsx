import { Suspense } from "react";
import { ReportsFilters } from "@/components/reports/reports-filters";
import { ReportsLoading } from "@/components/reports/reports-loading";
import { ReportsResults } from "@/components/reports/reports-results";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  loadReportFilterOptions,
  loadReportPage,
  parseReportPages,
} from "@/app/reports/data";
import {
  parseReportQuery,
  ReportQueryError,
  type ReportQueryInput,
} from "@/app/reports/params";
import { isAuthError } from "@/lib/auth-errors";
import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";

async function ReportsContent({
  searchParams,
}: {
  searchParams: Promise<
    ReportQueryInput & { lpage?: string | string[]; mpage?: string | string[] }
  >;
}) {
  const user = await requireAppPage();
  if (!hasPermission(user.role, "reports.export")) {
    return (
      <Alert variant="destructive">
        <AlertTitle>Reports unavailable</AlertTitle>
        <AlertDescription>You do not have access to this action.</AlertDescription>
      </Alert>
    );
  }

  const raw = await searchParams;
  let query;
  try {
    query = parseReportQuery(raw);
  } catch (error) {
    const options = await loadReportFilterOptions();
    const message =
      error instanceof ReportQueryError
        ? error.message
        : "The report filters could not be read.";
    return (
      <div className="flex flex-col gap-4">
        <ReportsFilters
          query={parseReportQuery({})}
          locations={options.locations}
          employees={options.employees}
        />
        <Alert variant="destructive">
          <AlertTitle>Check the report filters</AlertTitle>
          <AlertDescription>{message}</AlertDescription>
        </Alert>
      </div>
    );
  }

  let data;
  try {
    data = await loadReportPage(query, parseReportPages(raw));
  } catch (error) {
    if (isAuthError(error)) {
      throw error;
    }
    console.error(error);
    return (
      <div className="flex flex-col gap-4">
        <ReportsFilters query={query} locations={[]} employees={[]} />
        <Alert variant="destructive">
          <AlertTitle>The report could not be loaded</AlertTitle>
          <AlertDescription>
            Try again in a moment. If this keeps happening, ask an admin to check the
            database connection.
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <ReportsFilters
        query={query}
        locations={data.options.locations}
        employees={data.options.employees}
      />
      <ReportsResults
        query={query}
        date={query.date}
        from={query.from}
        to={query.to}
        locations={data.locations}
        locationTotal={data.locationTotal}
        locationPage={data.locationPage}
        movements={data.movements}
        movementTotal={data.movementTotal}
        movementPage={data.movementPage}
      />
    </div>
  );
}

export default function ReportsPage({
  searchParams,
}: {
  searchParams: Promise<
    ReportQueryInput & { lpage?: string | string[]; mpage?: string | string[] }
  >;
}) {
  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">Reports</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Pick a date to see where everything was, then download the same view as Excel.
        </p>
      </div>
      <Suspense fallback={<ReportsLoading />}>
        <ReportsContent searchParams={searchParams} />
      </Suspense>
    </div>
  );
}
