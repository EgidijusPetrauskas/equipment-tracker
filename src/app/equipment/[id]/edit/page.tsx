import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EquipmentForm } from "@/components/records/equipment-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { getEquipmentDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function EditEquipment({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  if (!viewer.canWriteEquipment) {
    return (
      <RecordsSignIn
        title="You cannot change equipment"
        message="You do not have access to this action."
      />
    );
  }
  const { id } = await params;
  const detail = await getEquipmentDetail(id);
  if (!detail) notFound();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Edit equipment
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Change the name, inventory number, or purchase value. The type stays
          the same.
        </p>
      </div>
      <EquipmentForm
        mode="edit"
        itemId={detail.item.id}
        locations={[]}
        employees={[]}
        defaultDateTime=""
        initial={{
          kind: detail.item.kind,
          inventoryNumber: detail.item.inventoryNumber,
          name: detail.item.name,
          serialNumber: detail.item.serialNumber,
          unit: detail.item.unit,
          purchaseValue: detail.item.purchaseValue,
        }}
      />
    </div>
  );
}

export default function EditEquipmentPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <EditEquipment params={params} />
    </Suspense>
  );
}
