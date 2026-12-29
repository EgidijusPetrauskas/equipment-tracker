import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  archiveEmployeeAction,
  deleteEmployeeAction,
  restoreEmployeeAction,
} from "@/app/employees/actions";
import { ConfirmAction } from "@/components/records/confirm-action";
import { HistoryList } from "@/components/records/history-list";
import { ListPager } from "@/components/records/list-pager";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatQuantity } from "@/lib/format";
import { parsePage, recordsHref } from "@/lib/paging";
import { getEmployeeDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { cn } from "@/lib/utils";

async function EmployeeDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ historyPage?: string; holdingsPage?: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  const { id } = await params;
  const query = await searchParams;
  const detail = await getEmployeeDetail(id, {
    historyPage: parsePage(query.historyPage),
    holdingsPage: parsePage(query.holdingsPage),
  });
  if (!detail) notFound();
  const { employee, holdings, history, hasHistory } = detail;
  const detailParams = {
    holdingsPage: holdings.page,
    historyPage: history.page,
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {employee.name}
          </h1>
          {employee.archived ? <Badge variant="outline">Archived</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {employee.phone || "No phone recorded"}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {viewer.canWriteEmployees && !employee.archived ? (
          <Link
            href={`/employees/${employee.id}/edit`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
          >
            Edit
          </Link>
        ) : null}
        {viewer.canWriteEmployees && !employee.archived ? (
          <ConfirmAction
            label="Archive"
            title="Archive this employee?"
            description="Archived employees stay in history, but they cannot be named on a new movement until restored."
            confirmLabel="Archive"
            action={archiveEmployeeAction.bind(null, employee.id)}
          />
        ) : null}
        {viewer.canWriteEmployees && employee.archived ? (
          <ConfirmAction
            label="Restore"
            title="Restore this employee?"
            description="The employee will appear in the active list again."
            confirmLabel="Restore"
            action={restoreEmployeeAction.bind(null, employee.id)}
          />
        ) : null}
        {viewer.canWriteEmployees && !hasHistory ? (
          <ConfirmAction
            label="Delete"
            title="Delete this employee?"
            description="This employee has no movement history, so they can be removed."
            confirmLabel="Delete"
            variant="destructive"
            redirectTo="/employees"
            action={deleteEmployeeAction.bind(null, employee.id)}
          />
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">Held now</h2>
        {holdings.total === 0 ? (
          <p className="text-sm text-muted-foreground">
            This employee is not holding any individual items now.
          </p>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2">
              {holdings.rows.map((row) => (
                <Card key={`${row.itemId}-${row.locationId}`}>
                  <CardHeader>
                    <CardTitle>
                      <Link href={`/equipment/${row.itemId}`} className="hover:underline">
                        {row.name}
                      </Link>
                    </CardTitle>
                    <p className="text-sm text-muted-foreground">{row.inventoryNumber}</p>
                  </CardHeader>
                  <CardContent className="text-sm">
                    <p>
                      {formatQuantity(row.quantity, row.unit)} at {row.locationName}
                    </p>
                  </CardContent>
                </Card>
              ))}
            </div>
            <ListPager
              page={holdings.page}
              pageCount={holdings.pageCount}
              total={holdings.total}
              noun="held items"
              previousHref={recordsHref(`/employees/${employee.id}`, {
                ...detailParams,
                holdingsPage: holdings.page - 1,
              })}
              nextHref={recordsHref(`/employees/${employee.id}`, {
                ...detailParams,
                holdingsPage: holdings.page + 1,
              })}
            />
          </>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">History</h2>
        <HistoryList
          rows={history.rows}
          canCorrect={viewer.canCorrectMovements}
          showItem
          employeeId={employee.id}
        />
        {history.total > 0 ? (
          <ListPager
            page={history.page}
            pageCount={history.pageCount}
            total={history.total}
            noun="movements"
            previousHref={recordsHref(`/employees/${employee.id}`, {
              ...detailParams,
              historyPage: history.page - 1,
            })}
            nextHref={recordsHref(`/employees/${employee.id}`, {
              ...detailParams,
              historyPage: history.page + 1,
            })}
          />
        ) : null}
      </section>
    </div>
  );
}

export default function EmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ historyPage?: string; holdingsPage?: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the employee" />}>
      <EmployeeDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
