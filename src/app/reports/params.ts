import type { Dictionary } from "@/i18n/dictionaries";
import { LocalizedError, type FieldName } from "@/i18n/errors";
import { fill } from "@/i18n/text";
import { getAppTimezone } from "@/lib/env";
import { firstValue, recordsHref } from "@/lib/paging";
import { isCalendarDay } from "@/lib/timezone";

export const REPORT_PAGE_SIZE = 25;

export type ReportQuery = {
  date: string;
  from: string;
  to: string;
  locationId: string | null;
  employeeId: string | null;
  search: string;
};

export type ReportQueryInput = {
  date?: string | string[];
  from?: string | string[];
  to?: string | string[];
  location?: string | string[];
  employee?: string | string[];
  q?: string | string[];
};

export class ReportQueryError extends LocalizedError {}

const ID_PATTERN = /^[A-Za-z0-9_-]{1,36}$/;
const SEARCH_MAX = 100;

/** Today's calendar day in APP_TIMEZONE, as YYYY-MM-DD. */
export function todayInAppTimezone(now = new Date(), timeZone = getAppTimezone()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(now);
}

function parseDay(value: string, field: FieldName, fallback: string): string {
  const trimmed = value.trim();
  if (!trimmed) return fallback;
  if (!isCalendarDay(trimmed)) {
    throw new ReportQueryError("reportDateInvalid", { field });
  }
  return trimmed;
}

function parseId(value: string, field: FieldName): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!ID_PATTERN.test(trimmed)) {
    throw new ReportQueryError("reportChoiceInvalid", { field });
  }
  return trimmed;
}

function parseSearch(value: string): string {
  const trimmed = value.trim();
  if (trimmed.length > SEARCH_MAX) {
    throw new ReportQueryError("reportSearchTooLong", { max: SEARCH_MAX });
  }
  return trimmed;
}

export function parseReportQuery(
  input: ReportQueryInput,
  now = new Date(),
): ReportQuery {
  const today = todayInAppTimezone(now);
  const date = parseDay(firstValue(input.date), "reportDate", today);
  const from = parseDay(firstValue(input.from), "periodStart", date);
  const to = parseDay(firstValue(input.to), "periodEnd", date);
  if (from > to) {
    throw new ReportQueryError("reportPeriodOrder");
  }

  return {
    date,
    from,
    to,
    locationId: parseId(firstValue(input.location), "reportSite"),
    employeeId: parseId(firstValue(input.employee), "reportEmployee"),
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
  if (query.search) params.set("q", query.search);
  return params;
}

/** Each section of the report has its own page. */
export type ReportPages = {
  equipmentPage: number;
  employeesPage: number;
  movementsPage: number;
};

export function reportsPageHref(query: ReportQuery, pages?: Partial<ReportPages>): string {
  return recordsHref("/reports", {
    ...Object.fromEntries(reportSearchParams(query)),
    ...pages,
  });
}

export function reportsExportHref(query: ReportQuery): string {
  return `/reports/export?${reportSearchParams(query).toString()}`;
}

export function exportFileName(t: Dictionary, query: ReportQuery): string {
  return fill(t.excel.fileName, { date: query.date, from: query.from, to: query.to });
}
