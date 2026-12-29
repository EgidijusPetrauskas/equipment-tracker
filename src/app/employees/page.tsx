import Link from "next/link";
import { Suspense } from "react";
import { ListPager } from "@/components/records/list-pager";
import { ListToolbar } from "@/components/records/list-toolbar";
import {
  RecordsEmpty,
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { parsePage, recordsHref } from "@/lib/paging";
import { listEmployees } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function EmployeesList({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  const params = await searchParams;
  const search = params.q?.trim() ?? "";
  const archived = params.view === "archived";
  const result = await listEmployees({
    search,
    archived,
    page: parsePage(params.page),
  });
  const rows = result.rows;
  const listParams = {
    q: search,
    view: archived ? "archived" : undefined,
  };

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Employees
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          People who receive equipment on site. They do not sign in.
        </p>
      </div>
      <ListToolbar
        search={search}
        archived={archived}
        basePath="/employees"
        addHref={
          viewer.canWriteEmployees && !archived ? "/employees/new" : undefined
        }
        addLabel="Add employee"
      />
      {rows.length === 0 ? (
        <RecordsEmpty
          title={archived ? "No archived employees" : "No employees found"}
          description={
            archived
              ? "Archived employees will appear here."
              : "Add an employee, or try a different search."
          }
          actionHref={
            viewer.canWriteEmployees && !archived ? "/employees/new" : undefined
          }
          actionLabel={
            viewer.canWriteEmployees && !archived ? "Add employee" : undefined
          }
        />
      ) : (
        <>
          <div className="flex flex-col gap-3 md:hidden">
            {rows.map((row) => (
              <Link key={row.id} href={`/employees/${row.id}`}>
                <Card>
                  <CardHeader>
                    <CardTitle>{row.name}</CardTitle>
                    <p className="text-sm text-muted-foreground">
                      {row.phone || "No phone"}
                    </p>
                  </CardHeader>
                  <CardContent>
                    {row.heldItemCount === 0
                      ? "No individual items held now"
                      : `${row.heldItemCount} individual ${row.heldItemCount === 1 ? "item" : "items"} held`}
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Name</TableHead>
                  <TableHead>Phone</TableHead>
                  <TableHead>Items held now</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell>
                      <Link
                        className="font-medium underline-offset-4 hover:underline"
                        href={`/employees/${row.id}`}
                      >
                        {row.name}
                      </Link>
                    </TableCell>
                    <TableCell>{row.phone || "—"}</TableCell>
                    <TableCell>{row.heldItemCount}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
          <ListPager
            page={result.page}
            pageCount={result.pageCount}
            total={result.total}
            noun="employees"
            previousHref={recordsHref("/employees", {
              ...listParams,
              page: result.page - 1,
            })}
            nextHref={recordsHref("/employees", {
              ...listParams,
              page: result.page + 1,
            })}
          />
        </>
      )}
    </div>
  );
}

export default function EmployeesPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string; view?: string; page?: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="employees" />}>
      <EmployeesList searchParams={searchParams} />
    </Suspense>
  );
}
