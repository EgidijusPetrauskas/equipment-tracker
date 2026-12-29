import "server-only";

import { asc } from "drizzle-orm";
import type { RowDataPacket } from "mysql2";
import {
  REPORT_COLUMN_PAGE_SIZE,
  REPORT_ROW_PAGE_SIZE,
  type ReportPages,
  type ReportQuery,
} from "@/app/reports/params";
import { inLithuanianOrder } from "@/db/collation";
import { db, getPool } from "@/db";
import { locations } from "@/db/schema";
import {
  buildMonthReport,
  daysOfMonth,
  type MonthReport,
  type MonthSite,
  type MonthSubject,
} from "@/lib/month-report";
import {
  clampPage,
  likeNeedle,
  pageCountFor,
  pageOffset,
  parsePage,
  type PageResult,
  type SearchParams,
} from "@/lib/paging";
import type { RepairEvent } from "@/lib/repairs";
import { endOfDayInAppTimezone } from "@/lib/timezone";

export type FilterOption = {
  id: string;
  name: string;
  archived: boolean;
};

export type ReportFilterOptions = {
  locations: FilterOption[];
};

export type ReportPageData = {
  report: MonthReport;
  columns: PageResult<{ id: string; label: string }>;
  rows: PageResult<{ id: string; label: string }>;
  options: ReportFilterOptions;
};

export async function loadReportFilterOptions(): Promise<ReportFilterOptions> {
  const locationRows = await db
    .select({ id: locations.id, name: locations.name, archived: locations.archived })
    .from(locations)
    .orderBy(asc(inLithuanianOrder(locations.name)));
  return { locations: locationRows };
}

export function parseReportPages(input: SearchParams): ReportPages {
  return {
    columnsPage: parsePage(input.columnsPage),
    rowsPage: parsePage(input.rowsPage),
  };
}

function asDate(value: unknown): Date {
  if (value instanceof Date) return value;
  return new Date(`${String(value).replace(" ", "T")}Z`);
}

function asText(value: unknown): string | null {
  return value == null ? null : String(value);
}

async function loadSites(): Promise<MonthSite[]> {
  const [rows] = await getPool().query<RowDataPacket[]>(
    "SELECT id, name, kind FROM locations ORDER BY kind = 'warehouse' DESC, name COLLATE utf8mb4_lithuanian_ci ASC, id ASC",
  );
  return rows.map((row) => ({ id: String(row.id), name: String(row.name) }));
}

async function loadSubjects(query: ReportQuery, until: Date): Promise<MonthSubject[]> {
  const equipment = query.view !== "employees";
  const table = equipment ? "items" : "employees";
  const column = equipment ? "item_id" : "moved_employee_id";
  const archiveAction = equipment ? "equipment" : "employee";
  const params: unknown[] = [];
  let where = "";
  if (equipment && query.equipment) {
    where =
      "WHERE LOWER(CONCAT(s.inventory_number, ' ', s.name, ' ', COALESCE(s.serial_number, ''))) LIKE ? ESCAPE '\\\\'";
    params.push(likeNeedle(query.equipment));
  }
  const [subjectRows] = await getPool().query<RowDataPacket[]>(
    equipment
      ? `SELECT s.id, s.name, s.inventory_number AS inventoryNumber, s.archived, s.updated_at AS updatedAt
         FROM ${table} s ${where}
         ORDER BY s.inventory_number ASC, s.id ASC`
      : `SELECT s.id, s.name, NULL AS inventoryNumber, s.archived, s.updated_at AS updatedAt
         FROM ${table} s
         ORDER BY s.name COLLATE utf8mb4_lithuanian_ci ASC, s.id ASC`,
    params,
  );

  const [eventRows] = await getPool().query<RowDataPacket[]>(
    `SELECT id, ${column} AS subjectId, type, corrects_movement_id AS correctsMovementId,
       from_location_id AS fromLocationId, to_location_id AS toLocationId,
       employee_id AS employeeId, effective_at AS effectiveAt, recorded_at AS recordedAt
     FROM movements
     WHERE ${column} IS NOT NULL AND effective_at <= ?
     ORDER BY ${column}, effective_at, recorded_at, id`,
    [until],
  );
  const [archiveRows] = await getPool().query<RowDataPacket[]>(
    `SELECT entity_id AS subjectId, action, created_at AS createdAt
     FROM activity_log
     WHERE action IN (?, ?) AND created_at <= ?
     ORDER BY created_at, id`,
    [`${archiveAction}.archive`, `${archiveAction}.restore`, until],
  );

  const events = new Map<string, RepairEvent[]>();
  for (const row of eventRows) {
    const id = String(row.subjectId);
    const list = events.get(id) ?? [];
    list.push({
      id: String(row.id),
      type: String(row.type),
      correctsMovementId: asText(row.correctsMovementId),
      fromLocationId: asText(row.fromLocationId),
      toLocationId: asText(row.toLocationId),
      employeeId: asText(row.employeeId),
      effectiveAt: asDate(row.effectiveAt),
      recordedAt: asDate(row.recordedAt),
    });
    events.set(id, list);
  }
  const archives = new Map<string, { at: Date; archived: boolean }[]>();
  for (const row of archiveRows) {
    if (!row.subjectId) continue;
    const id = String(row.subjectId);
    const list = archives.get(id) ?? [];
    list.push({
      at: asDate(row.createdAt),
      archived: String(row.action).endsWith(".archive"),
    });
    archives.set(id, list);
  }

  return subjectRows.map((row) => {
    const name = String(row.name);
    const number = asText(row.inventoryNumber);
    return {
      id: String(row.id),
      label: number ? `${number} ${name}` : name,
      archived: Boolean(row.archived),
      updatedAt: asDate(row.updatedAt),
      events: events.get(String(row.id)) ?? [],
      archiveChanges: archives.get(String(row.id)) ?? [],
    };
  });
}

export async function loadMonthReport(query: ReportQuery, now = new Date()): Promise<MonthReport> {
  const days = daysOfMonth(query.month);
  const until = endOfDayInAppTimezone(days.at(-1)!);
  const [sites, subjects] = await Promise.all([loadSites(), loadSubjects(query, until)]);
  return buildMonthReport({
    month: query.month,
    subjects,
    sites,
    now,
    withRepair: query.view !== "employees",
    siteId: query.locationId,
    repairsOnly: query.view === "repairs",
  });
}

function pageOf<T>(items: T[], requested: number, pageSize: number): PageResult<T> {
  const page = clampPage(requested, items.length, pageSize);
  const start = pageOffset(page, pageSize);
  return {
    rows: items.slice(start, start + pageSize),
    total: items.length,
    page,
    pageSize,
    pageCount: pageCountFor(items.length, pageSize),
  };
}

export async function loadReportPage(
  query: ReportQuery,
  pages: ReportPages,
): Promise<ReportPageData> {
  const [report, options] = await Promise.all([loadMonthReport(query), loadReportFilterOptions()]);
  return {
    report,
    columns: pageOf(report.subjects, pages.columnsPage, REPORT_COLUMN_PAGE_SIZE),
    rows: pageOf(report.subjects, pages.rowsPage, REPORT_ROW_PAGE_SIZE),
    options,
  };
}
