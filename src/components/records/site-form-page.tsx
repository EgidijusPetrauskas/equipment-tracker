import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess, PageHeading, RecordsLoading } from "@/components/records/page-states";
import { SiteForm } from "@/components/records/site-form";
import { getI18n } from "@/i18n/server";
import { getSite } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

/** Without `params` this adds a site. With them it edits one. */
type Props = { params?: Promise<{ id: string }> };

async function SiteFormContent({ params }: Props) {
  const viewer = await loadRecordsViewer();
  const { t } = await getI18n();
  const words = t.sites;
  if (!viewer.canWrite.site) return <NoAccess title={words.noWriteTitle} />;

  const site = params ? await getSite((await params).id) : undefined;
  if (site === null) notFound();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <PageHeading
        title={site ? words.edit : words.add}
        intro={site ? words.editIntro : words.addIntro}
      />
      <SiteForm site={site} />
    </div>
  );
}

export function SiteFormPage(props: Props) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SiteFormContent {...props} />
    </Suspense>
  );
}
