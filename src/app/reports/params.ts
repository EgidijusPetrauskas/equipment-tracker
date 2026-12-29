import type { Dictionary } from "@/i18n/dictionaries";
import { LocalizedError } from "@/i18n/errors";
import { fill } from "@/i18n/text";
import { firstValue, recordsHref } from "@/lib/paging";
import { isMonth, thisMonth } from "@/lib/month-report";

export const REPORT_COLUMN_PAGE_SIZE = 12;
export const REPORT_ROW_PAGE_SIZE = 25;

export const REPORT_VIEWS = ["equipment", "repairs", "employees"] as const;
export type ReportView = (typeof REPORT_VIEWS)[number];

export type ReportQuery = {
  month: string;
  locationId: string | null;
  equipment: string;
  view: ReportView;
};

export type ReportQueryInput = {
  month?: string | string[];
  location?: string | string[];
  equipment?: string | string[];
  view?: string | string[];
};

export class ReportQueryError extends LocalizedError {}

const SEARCH_MAX = 100;

function parseId(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (!/^[A-Za-z0-9_-]{1,36}$/.test(trimmed)) {
    throw new ReportQueryError("reportChoiceInvalid", { field: "reportSite" });
  }
  return trimmed;
}

function parseView(value: string): ReportView {
  const trimmed = value.trim();
  if (!trimmed) return "equipment";
  if ((REPORT_VIEWS as readonly string[]).includes(trimmed)) return trimmed as ReportView;
  throw new ReportQueryError("reportChoiceInvalid", { field: "reportView" });
}

export function parseReportQuery(input: ReportQueryInput, now = new Date()): ReportQuery {
  const month = firstValue(input.month).trim() || thisMonth(now);
  if (!isMonth(month)) throw new ReportQueryError("reportMonthInvalid");
  const equipment = firstValue(input.equipment).trim();
  if (equipment.length > SEARCH_MAX) {
    throw new ReportQueryError("reportEquipmentSearchTooLong", { max: SEARCH_MAX });
  }
  return {
    month,
    locationId: parseId(firstValue(input.location)),
    equipment,
    view: parseView(firstValue(input.view)),
  };
}

export function reportQueryFromSearchParams(searchParams: URLSearchParams): ReportQueryInput {
  return {
    month: searchParams.get("month") ?? undefined,
    location: searchParams.get("location") ?? undefined,
    equipment: searchParams.get("equipment") ?? undefined,
    view: searchParams.get("view") ?? undefined,
  };
}

export function reportSearchParams(query: ReportQuery): URLSearchParams {
  const params = new URLSearchParams();
  params.set("month", query.month);
  if (query.locationId) params.set("location", query.locationId);
  if (query.equipment) params.set("equipment", query.equipment);
  if (query.view !== "equipment") params.set("view", query.view);
  return params;
}

export type ReportPages = {
  columnsPage: number;
  rowsPage: number;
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
  return fill(t.excel.fileName[query.view], { month: query.month });
}
