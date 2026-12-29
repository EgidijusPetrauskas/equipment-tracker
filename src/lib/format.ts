import { getAppTimezone } from "@/lib/env";

export const MOVEMENT_TYPE_LABELS = {
  receive: "Received",
  move: "Moved",
  return: "Returned to warehouse",
  use: "Used or installed",
  correction: "Correction",
} as const;

export type FormatMovementType = keyof typeof MOVEMENT_TYPE_LABELS;

const EMPTY = "—";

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

/** Quantity with its unit, for example 15 pcs or 10 m. */
export function formatQuantity(
  quantity: number | null | undefined,
  unit: string | null | undefined,
): string {
  if (quantity == null || !Number.isFinite(quantity)) return EMPTY;
  const trimmed = unit?.trim() || "pcs";
  return `${quantity} ${trimmed}`;
}

export function movementTypeLabel(
  type: string | null | undefined,
): string {
  if (!type) return EMPTY;
  if (type in MOVEMENT_TYPE_LABELS) {
    return MOVEMENT_TYPE_LABELS[type as FormatMovementType];
  }
  return type;
}
