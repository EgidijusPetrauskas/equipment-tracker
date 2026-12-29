import { notFound } from "next/navigation";
import { Suspense } from "react";
import { EmployeeForm } from "@/components/records/employee-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { getEmployeeRecord } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function EditEmployee({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  if (!viewer.canWriteEmployees) {
    return (
      <RecordsSignIn
        title="You cannot change employees"
        message="You do not have access to this action."
      />
    );
  }
  const { id } = await params;
  const detail = await getEmployeeRecord(id);
  if (!detail) notFound();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Edit employee
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Change the name or phone number.
        </p>
      </div>
      <EmployeeForm
        mode="edit"
        employeeId={detail.employee.id}
        initial={{
          name: detail.employee.name,
          phone: detail.employee.phone,
        }}
      />
    </div>
  );
}

export default function EditEmployeePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <EditEmployee params={params} />
    </Suspense>
  );
}
