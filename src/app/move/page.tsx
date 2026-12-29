import { Suspense } from "react";
import { loadMoveCatalog } from "@/app/move/catalog";
import { MoveFlow } from "@/components/move-flow";
import { NoAccess } from "@/components/records/page-states";
import { ScreenSkeleton } from "@/components/screen-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { firstValue, type SearchParams } from "@/lib/paging";
import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";
import { isSubject, RECORDED_TYPES } from "@/lib/subjects";
import { text } from "@/lib/text";

export default function MovePage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<ScreenSkeleton title={text.records.move} />}>
      <MovePageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function MovePageContent({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  const user = await requireAppPage();
  if (!hasPermission(user.role, "movements.record")) {
    return <NoAccess title={text.move.noAccessTitle} />;
  }

  const params = await searchParams;
  const requested = firstValue(params.for);
  const subject = isSubject(requested) ? requested : "equipment";
  const id = firstValue(params.id) || undefined;
  const type = RECORDED_TYPES[subject].find((value) => value === firstValue(params.type));

  let catalog;
  try {
    catalog = await loadMoveCatalog(subject);
  } catch (error) {
    console.error(error);
    return (
      <Alert variant="destructive">
        <AlertTitle>{text.move.loadFailedTitle}</AlertTitle>
        <AlertDescription>{text.move.loadFailedText}</AlertDescription>
      </Alert>
    );
  }

  return (
    <MoveFlow key={`${subject}:${id}:${type}`} catalog={catalog} initialId={id} initialType={type} />
  );
}
