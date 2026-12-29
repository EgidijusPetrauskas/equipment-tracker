import { getAppTimezone } from "@/lib/env";
import { isRepairType, type MovementType, type PlacementStatus, type Subject } from "@/lib/subjects";
import { text } from "@/lib/text";

const EMPTY = text.common.none;

function asDate(value: Date | string | null | undefined): Date | null {
  if (value == null || value === "") return null;
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return date;
}

function formatInTimezone(
  value: Date | string | null | undefined,
  options: Intl.DateTimeFormatOptions,
  timeZone = getAppTimezone(),
): string {
  const date = asDate(value);
  if (!date) return EMPTY;
  return new Intl.DateTimeFormat("en-GB", { timeZone, ...options }).format(date);
}

/** Calendar date in APP_TIMEZONE, for example 12 Feb 2026. */
export function formatDate(
  value: Date | string | null | undefined,
  timeZone = getAppTimezone(),
): string {
  return formatInTimezone(
    value,
    { day: "numeric", month: "short", year: "numeric" },
    timeZone,
  );
}

/** Date and time in APP_TIMEZONE, for example 12 Feb 2026, 13:10. */
export function formatDateTime(
  value: Date | string | null | undefined,
  timeZone = getAppTimezone(),
): string {
  return formatInTimezone(
    value,
    {
      day: "numeric",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
      hourCycle: "h23",
    },
    timeZone,
  );
}

/** Optional euro amount. Empty or invalid values show as an em dash. */
export function formatEuro(
  value: string | number | null | undefined,
): string {
  if (value == null || value === "") return EMPTY;
  const amount = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(amount)) return EMPTY;
  return new Intl.NumberFormat("en-IE", {
    style: "currency",
    currency: "EUR",
  }).format(amount);
}

export function movementTypeLabel(subject: Subject, type: MovementType): string {
  return text.movementTypes[subject][type];
}

/** "A → B". A correction can end nowhere, so pass the type of the movement it belongs to. */
export function routeLabel(
  row: {
    subject: Subject;
    type: MovementType;
    fromLocationName: string | null;
    toLocationName: string | null;
  },
  originalType = row.type,
): string {
  if (isRepairType(originalType) && row.toLocationName) return row.toLocationName;
  const { ended, unset } = text.status[row.subject];
  const nowhere =
    originalType === "use" ? ended : originalType === "correction" ? EMPTY : unset;
  return text.history.route(row.fromLocationName, row.toLocationName ?? nowhere);
}

/** The site name, or why there is none. */
export function placeLabel(row: {
  subject: Subject;
  status: PlacementStatus;
  locationName: string | null;
}): string {
  if (row.status === "placed") return row.locationName ?? EMPTY;
  return text.status[row.subject][row.status];
}
