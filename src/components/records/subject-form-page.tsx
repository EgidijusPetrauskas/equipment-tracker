import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NoAccess, PageHeading, RecordsLoading } from "@/components/records/page-states";
import { SubjectForm } from "@/components/records/subject-form";
import { getI18n } from "@/i18n/server";
import { getPlacement, listPlacements } from "@/lib/placements";
import { listPlaceOptions, toDateTimeLocalValue } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import type { Subject } from "@/lib/subjects";

/** Without `params` this adds a record. With them it edits one. */
type Props = { subject: Subject; params?: Promise<{ id: string }> };

async function loadFirstPlacement(subject: Subject) {
  const [places, people] = await Promise.all([
    listPlaceOptions(),
    subject === "equipment" ? listPlacements("employee", { archived: false }) : [],
  ]);
  return {
    places,
    holders: people.map((person) => ({
      id: person.id,
      name: person.name,
      place: person.locationId
        ? { id: person.locationId, name: person.locationName ?? "" }
        : null,
    })),
    defaultDateTime: toDateTimeLocalValue(),
  };
}

async function SubjectFormContent({ subject, params }: Props) {
  const viewer = await loadRecordsViewer();
  const { t } = await getI18n();
  const words = t.subjects[subject];
  if (!viewer.canWrite[subject]) return <NoAccess title={words.noWriteTitle} />;

  if (!params) {
    return (
      <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
        <PageHeading title={words.add} intro={words.addIntro} />
        <SubjectForm subject={subject} placement={await loadFirstPlacement(subject)} />
      </div>
    );
  }

  const { id } = await params;
  const record = await getPlacement(subject, id);
  if (!record) notFound();
  return (
    <div className="mx-auto flex w-full max-w-xl flex-col gap-5">
      <PageHeading title={words.edit} intro={words.editIntro} />
      <SubjectForm subject={subject} record={record} />
    </div>
  );
}

export function SubjectFormPage(props: Props) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SubjectFormContent {...props} />
    </Suspense>
  );
}
