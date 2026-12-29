import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ReceiveForm } from "@/components/records/receive-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import {
  getEquipmentRecord,
  listActiveEmployees,
  listActiveLocations,
  toDateTimeLocalValue,
} from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function ReceiveStock({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  if (!viewer.canRecordMovements) {
    return (
      <RecordsSignIn
        title="You cannot receive stock"
        message="You do not have access to this action."
      />
    );
  }
  const { id } = await params;
  const detail = await getEquipmentRecord(id);
  if (!detail) notFound();
  if (detail.item.kind !== "quantity") {
    return (
      <RecordsSignIn
        title="This item cannot receive more stock"
        message="Only quantity stock can be received again."
      />
    );
  }

  const [locations, employees] = await Promise.all([
    listActiveLocations(),
    listActiveEmployees(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Receive more stock
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add more {detail.item.name} ({detail.item.inventoryNumber}) to a
          warehouse or site.
        </p>
      </div>
      <ReceiveForm
        itemId={detail.item.id}
        unit={detail.item.unit}
        locations={locations}
        employees={employees}
        defaultDateTime={toDateTimeLocalValue()}
      />
    </div>
  );
}

export default function ReceiveStockPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <ReceiveStock params={params} />
    </Suspense>
  );
}
