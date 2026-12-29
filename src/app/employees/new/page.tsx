import { Suspense } from "react";
import { EmployeeForm } from "@/components/records/employee-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { loadRecordsViewer } from "@/lib/records-view";

async function NewEmployee() {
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
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Add employee
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Employees can be named on a movement. They do not sign in.
        </p>
      </div>
      <EmployeeForm mode="create" />
    </div>
  );
}

export default function NewEmployeePage() {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <NewEmployee />
    </Suspense>
  );
}
