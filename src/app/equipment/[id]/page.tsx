import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  archiveEquipmentAction,
  deleteEquipmentAction,
  restoreEquipmentAction,
} from "@/app/equipment/actions";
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
import { formatEuro, formatQuantity } from "@/lib/format";
import { parsePage, recordsHref } from "@/lib/paging";
import { getEquipmentDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { cn } from "@/lib/utils";

async function EquipmentDetail({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ historyPage?: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  const { id } = await params;
  const query = await searchParams;
  const detail = await getEquipmentDetail(id, {
    historyPage: parsePage(query.historyPage),
  });
  if (!detail) notFound();

  const { item, locations, history, hasHistory } = detail;
  const inStock = locations.reduce((sum, row) => sum + row.quantity, 0) > 0;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{item.inventoryNumber}</p>
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {item.name}
          </h1>
          <Badge variant="secondary">
            {item.kind === "individual" ? "Individual" : "Quantity"}
          </Badge>
          {item.archived ? <Badge variant="outline">Archived</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {item.serialNumber ? `Serial ${item.serialNumber} · ` : ""}
          {formatEuro(item.purchaseValue)}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {viewer.canWriteEquipment && !item.archived ? (
          <Link
            href={`/equipment/${item.id}/edit`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
          >
            Edit
          </Link>
        ) : null}
        {viewer.canRecordMovements &&
        !item.archived &&
        item.kind === "quantity" ? (
          <Link
            href={`/equipment/${item.id}/receive`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
          >
            Receive more stock
          </Link>
        ) : null}
        {viewer.canRecordMovements && !item.archived && inStock ? (
          <>
            <Link
              href={`/move?item=${item.id}&type=move`}
              className={cn(buttonVariants(), "h-11 px-4")}
            >
              Move
            </Link>
            <Link
              href={`/move?item=${item.id}&type=return`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
            >
              Return
            </Link>
            <Link
              href={`/move?item=${item.id}&type=use`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
            >
              Use
            </Link>
          </>
        ) : null}
        {viewer.canWriteEquipment && !item.archived ? (
          <ConfirmAction
            label="Archive"
            title="Archive this equipment?"
            description="Archived equipment stays in history and reports, but it cannot be moved until it is restored."
            confirmLabel="Archive"
            action={archiveEquipmentAction.bind(null, item.id)}
          />
        ) : null}
        {viewer.canWriteEquipment && item.archived ? (
          <ConfirmAction
            label="Restore"
            title="Restore this equipment?"
            description="The item will appear in the active list again."
            confirmLabel="Restore"
            action={restoreEquipmentAction.bind(null, item.id)}
          />
        ) : null}
        {viewer.canWriteEquipment && !hasHistory ? (
          <ConfirmAction
            label="Delete"
            title="Delete this equipment?"
            description="This item has no movement history, so it can be removed."
            confirmLabel="Delete"
            variant="destructive"
            redirectTo="/equipment"
            action={deleteEquipmentAction.bind(null, item.id)}
          />
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">Where it is now</h2>
        {locations.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            This item is not in stock at any warehouse or site.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {locations.map((row) => (
              <Card key={`${row.itemId}-${row.locationId}`}>
                <CardHeader>
                  <CardTitle>
                    <Link href={`/sites/${row.locationId}`} className="hover:underline">
                      {row.locationName}
                    </Link>
                  </CardTitle>
                </CardHeader>
                <CardContent className="flex flex-col gap-1 text-sm">
                  <p>{formatQuantity(row.quantity, row.unit)}</p>
                  {row.employeeName ? (
                    <p>
                      Held by{" "}
                      <Link
                        href={`/employees/${row.employeeId}`}
                        className="hover:underline"
                      >
                        {row.employeeName}
                      </Link>
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">History</h2>
        <HistoryList
          rows={history.rows}
          canCorrect={viewer.canCorrectMovements && !item.archived}
          itemId={item.id}
        />
        {history.total > 0 ? (
          <ListPager
            page={history.page}
            pageCount={history.pageCount}
            total={history.total}
            noun="movements"
            previousHref={recordsHref(`/equipment/${item.id}`, {
              historyPage: history.page - 1,
            })}
            nextHref={recordsHref(`/equipment/${item.id}`, {
              historyPage: history.page + 1,
            })}
          />
        ) : null}
      </section>
    </div>
  );
}

export default function EquipmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ historyPage?: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="equipment" />}>
      <EquipmentDetail params={params} searchParams={searchParams} />
    </Suspense>
  );
}
