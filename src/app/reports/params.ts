import { getAppTimezone } from "@/lib/env";
import { isCalendarDay } from "@/lib/timezone";

export const REPORT_PAGE_SIZE = 25;

export const ITEM_KINDS = ["individual", "quantity"] as const;
export type ReportItemKind = (typeof ITEM_KINDS)[number];

export type ReportQuery = {
  date: string;
  from: string;
  to: string;
  locationId: string | null;
  employeeId: string | null;
  kind: ReportItemKind | null;
  search: string;
};

export type ReportQueryInput = {
  date?: string | string[];
  from?: string | string[];
  to?: string | string[];
  location?: string | string[];
  employee?: string | string[];
  kind?: string | string[];
  q?: string | string[];
};

export class ReportQueryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ReportQueryError";
  }
}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,36}$/;
const SEARCH_MAX = 100;

function firstValue(value: string | string[] | undefined): string {
  if (Array.isArray(value)) return value[0] ?? "";
  return value ?? "";
}

/** Today's calendar day in APP_TIMEZONE, as YYYY-MM-DD. */
export function todayInAppTimezone(now = new Date(), timeZone = getAppTimezone()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parseDay(value: string, label: string, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!isCalendarDay(trimmed)) {
    throw new ReportQueryError(`Choose a valid ${label} in YYYY-MM-DD form.`);
  }
  return trimmed;
}

function parseId(value: string, label: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!ID_PATTERN.test(trimmed)) {
    throw new ReportQueryError(`Choose a valid ${label}.`);
  }
  return trimmed;
}

function parseKind(value: string): ReportItemKind | null {
  const trimmed = value.trim();
  if (!trimmed || trimmed === "all") return null;
  if (trimmed === "individual" || trimmed === "quantity") return trimmed;
  throw new ReportQueryError("Choose individual items, quantity items, or all items.");
}

function parseSearch(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length > SEARCH_MAX) {
    throw new ReportQueryError(`Search can be at most ${SEARCH_MAX} characters.`);
  }
  return trimmed;
}

export function parseReportQuery(
  input: ReportQueryInput,
  now = new Date(),
): ReportQuery {
  const today = todayInAppTimezone(now);
  const date = parseDay(firstValue(input.date), "date", today);
  const from = parseDay(firstValue(input.from), "period start", date);
  const to = parseDay(firstValue(input.to), "period end", date);
  if (from > to) {
    throw new ReportQueryError("The period start must be on or before the period end.");
  }

  return {
    date,
    from,
    to,
    locationId: parseId(firstValue(input.location), "location"),
    employeeId: parseId(firstValue(input.employee), "employee"),
    kind: parseKind(firstValue(input.kind)),
    search: parseSearch(firstValue(input.q)),
  };
}

export function reportQueryFromSearchParams(
  searchParams: URLSearchParams,
): ReportQueryInput {
  return {
    date: searchParams.get("date") ?? undefined,
    from: searchParams.get("from") ?? undefined,
    to: searchParams.get("to") ?? undefined,
    location: searchParams.get("location") ?? undefined,
    employee: searchParams.get("employee") ?? undefined,
    kind: searchParams.get("kind") ?? undefined,
    q: searchParams.get("q") ?? undefined,
  };
}

export function reportSearchParams(query: ReportQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set("date", query.date);
  params.set("from", query.from);
  params.set("to", query.to);
  if (query.locationId) params.set("location", query.locationId);
  if (query.employeeId) params.set("employee", query.employeeId);
  if (query.kind) params.set("kind", query.kind);
  if (query.search) params.set("q", query.search);
  return params;
}

export function reportsPageHref(
  query: ReportQuery,
  pages?: { locationPage?: number; movementPage?: number },
): string {
  const params = reportSearchParams(query);
  if (pages?.locationPage && pages.locationPage > 1) {
    params.set("lpage", String(pages.locationPage));
  }
  if (pages?.movementPage && pages.movementPage > 1) {
    params.set("mpage", String(pages.movementPage));
  }
  return `/reports?${params.toString()}`;
}

export function reportsExportHref(query: ReportQuery): string {
  return `/reports/export?${reportSearchParams(query).toString()}`;
}

export function exportFileName(query: ReportQuery): string {
  return `equipment-locations-${query.date}-movements-${query.from}-to-${query.to}.xlsx`;
}
