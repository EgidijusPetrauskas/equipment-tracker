import { Suspense } from "react";
import { EquipmentForm } from "@/components/records/equipment-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import {
  listActiveEmployees,
  listActiveLocations,
  toDateTimeLocalValue,
} from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function NewEquipment() {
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
  const [locations, employees] = await Promise.all([
    listActiveLocations(),
    listActiveEmployees(),
  ]);

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Add equipment
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record a new tool or a quantity of stock, and receive it into a
          warehouse or site.
        </p>
      </div>
      <EquipmentForm
        mode="create"
        locations={locations}
        employees={employees}
        defaultDateTime={toDateTimeLocalValue()}
      />
    </div>
  );
}

export default function NewEquipmentPage() {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <NewEquipment />
    </Suspense>
  );
}
