import { Suspense } from "react";
import { SiteForm } from "@/components/records/site-form";
import {
  RecordsLoading,
  RecordsSignIn,
} from "@/components/records/page-states";
import { loadRecordsViewer } from "@/lib/records-view";

async function NewSite() {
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
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Add site
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Add a job site. The warehouse is already set up.
        </p>
      </div>
      <SiteForm mode="create" />
    </div>
  );
}

export default function NewSitePage() {
  return (
    <Suspense fallback={<RecordsLoading label="the form" />}>
      <NewSite />
    </Suspense>
  );
}
