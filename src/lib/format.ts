import type { Dictionary } from "@/i18n/dictionaries";
import { EMPTY_VALUE, fill } from "@/i18n/text";
import { isRepairType, type MovementType, type PlacementStatus, type Subject } from "@/lib/subjects";

export function movementTypeLabel(
  t: Dictionary,
  subject: Subject,
  type: MovementType,
): string {
  return t.movementTypes[subject][type];
}

/** "A → B". A correction can end nowhere, so pass the type of the movement it belongs to. */
export function routeLabel(
  t: Dictionary,
  row: {
    subject: Subject;
    type: MovementType;
    fromLocationName: string | null;
    toLocationName: string | null;
  },
  originalType = row.type,
): string {
  if (isRepairType(originalType) && row.toLocationName) return row.toLocationName;
  const { ended, unset } = t.status[row.subject];
  const nowhere =
    originalType === "use" ? ended : originalType === "correction" ? EMPTY_VALUE : unset;
  const to = row.toLocationName ?? nowhere;
  return row.fromLocationName
    ? fill(t.history.routeFrom, { from: row.fromLocationName, to })
    : fill(t.history.routeTo, { to });
}

/** The site name, or why there is none. */
export function placeLabel(
  t: Dictionary,
  row: {
    subject: Subject;
    status: PlacementStatus;
    locationName: string | null;
  },
): string {
  if (row.status === "placed") return row.locationName ?? EMPTY_VALUE;
  return t.status[row.subject][row.status];
}
