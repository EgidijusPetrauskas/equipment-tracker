import { Suspense } from "react";
import { loadMoveCatalog } from "@/app/move/catalog";
import { MoveFlow } from "@/components/move-flow";
import { ScreenSkeleton } from "@/components/screen-skeleton";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";

const HANDOVER_TYPES = ["move", "return", "use"] as const;

function firstValue(value: string | string[] | undefined) {
  return Array.isArray(value) ? value[0] : value;
}

export default function MovePage({
  searchParams,
}: {
  searchParams: Promise<{
    item?: string | string[];
    type?: string | string[];
  }>;
}) {
  return (
    <Suspense fallback={<ScreenSkeleton title="Move item" />}>
      <MovePageContent searchParams={searchParams} />
    </Suspense>
  );
}

async function MovePageContent({
  searchParams,
}: {
  searchParams: Promise<{
    item?: string | string[];
    type?: string | string[];
  }>;
}) {
  const user = await requireAppPage();

  if (!hasPermission(user.role, "movements.record")) {
    return (
      <Alert variant="destructive">
        <AlertTitle>You cannot record a move</AlertTitle>
        <AlertDescription>
          Accountants can look up equipment, but they cannot record handovers.
        </AlertDescription>
      </Alert>
    );
  }

  const params = await searchParams;
  const item = firstValue(params.item);
  const typeValue = firstValue(params.type);
  const type = HANDOVER_TYPES.includes(
    typeValue as (typeof HANDOVER_TYPES)[number],
  )
    ? (typeValue as (typeof HANDOVER_TYPES)[number])
    : undefined;

  let catalog;
  try {
    catalog = await loadMoveCatalog();
  } catch {
    return (
      <Alert variant="destructive">
        <AlertTitle>The move screen could not be loaded</AlertTitle>
        <AlertDescription>
          Refresh the page. If this keeps happening, check the database connection.
        </AlertDescription>
      </Alert>
    );
  }

  return <MoveFlow catalog={catalog} initialItemId={item} initialType={type} />;
}
