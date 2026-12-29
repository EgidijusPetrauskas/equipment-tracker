import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import {
  archiveSiteAction,
  deleteSiteAction,
  restoreSiteAction,
} from "@/app/sites/actions";
import { ConfirmAction } from "@/components/records/confirm-action";
import { HistoryList } from "@/components/records/history-list";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatQuantity } from "@/lib/format";
import { getSiteDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { cn } from "@/lib/utils";

async function SiteDetail({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  const { id } = await params;
  const detail = await getSiteDetail(id);
  if (!detail) notFound();
  const { location, contents, history, hasHistory } = detail;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">
            {location.name}
          </h1>
          <Badge variant="secondary">
            {location.kind === "warehouse" ? "Warehouse" : "Job site"}
          </Badge>
          {location.archived ? <Badge variant="outline">Archived</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">
          {location.address || "No address recorded"}
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {viewer.canWriteSites && !location.archived ? (
          <Link
            href={`/sites/${location.id}/edit`}
            className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
          >
            Edit
          </Link>
        ) : null}
        {viewer.canWriteSites && !location.archived ? (
          <ConfirmAction
            label="Archive"
            title="Archive this site?"
            description="Archived sites stay in history, but equipment cannot be moved there until the site is restored."
            confirmLabel="Archive"
            action={archiveSiteAction.bind(null, location.id)}
          />
        ) : null}
        {viewer.canWriteSites && location.archived ? (
          <ConfirmAction
            label="Restore"
            title="Restore this site?"
            description="The site will appear in the active list again."
            confirmLabel="Restore"
            action={restoreSiteAction.bind(null, location.id)}
          />
        ) : null}
        {viewer.canWriteSites && !hasHistory && location.kind !== "warehouse" ? (
          <ConfirmAction
            label="Delete"
            title="Delete this site?"
            description="This site has no movement history, so it can be removed."
            confirmLabel="Delete"
            variant="destructive"
            redirectTo="/sites"
            action={deleteSiteAction.bind(null, location.id)}
          />
        ) : null}
      </div>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">Equipment here now</h2>
        {contents.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            No equipment is at this location now.
          </p>
        ) : (
          <div className="grid gap-3 md:grid-cols-2">
            {contents.map((row) => (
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
                  <p>{formatQuantity(row.quantity, row.unit)}</p>
                  {row.employeeName ? <p>Held by {row.employeeName}</p> : null}
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">History</h2>
        <HistoryList
          rows={history}
          canCorrect={viewer.canCorrectMovements}
          showItem
          locationId={location.id}
        />
      </section>
    </div>
  );
}

export default function SiteDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the site" />}>
      <SiteDetail params={params} />
    </Suspense>
  );
}
