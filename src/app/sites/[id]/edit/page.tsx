import { notFound } from "next/navigation";
import { Suspense } from "react";
import { SiteForm } from "@/components/records/site-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { getSiteRecord } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function EditSite({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const viewer = await loadRecordsViewer();
  if (!viewer.user) {
    return <RecordsSignIn message={viewer.error ?? "Sign in to continue."} />;
  }
  if (!viewer.canWriteSites) {
    return (
      <RecordsSignIn
        title="You cannot change sites"
        message="You do not have access to this action."
      />
    );
  }
  const { id } = await params;
  const detail = await getSiteRecord(id);
  if (!detail) notFound();

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Edit site
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Change the name or address.
        </p>
      </div>
      <SiteForm
        mode="edit"
        locationId={detail.location.id}
        initial={{
          name: detail.location.name,
          address: detail.location.address,
        }}
      />
    </div>
  );
}

export default function EditSitePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <EditSite params={params} />
    </Suspense>
  );
}
