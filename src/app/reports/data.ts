import "server-only";

import { asc } from "drizzle-orm";
import { REPORT_PAGE_SIZE, type ReportPages, type ReportQuery } from "@/app/reports/params";
import { db } from "@/db";
import { inLithuanianOrder } from "@/db/collation";
import { employees, locations } from "@/db/schema";
import {
  clampPage,
  pageCountFor,
  pageOffset,
  parsePage,
  type PageResult,
  type SearchParams,
} from "@/lib/paging";
import {
  countMovements,
  listMovements,
  listPlacements,
  pagePlacements,
  type MovementCursor,
  type MovementFilters,
  type MovementRow,
  type PlacedRow,
  type PlacementFilters,
} from "@/lib/placements";
import type { Subject } from "@/lib/subjects";

export type FilterOption = {
  id: string;
  name: string;
  archived: boolean;
};

export type ReportFilterOptions = {
  locations: FilterOption[];
  employees: FilterOption[];
};

export type ReportPageData = {
  equipment: PageResult<PlacedRow>;
  employees: PageResult<PlacedRow>;
  movements: PageResult<MovementRow>;
  options: ReportFilterOptions;
};

export async function loadReportFilterOptions(): Promise<ReportFilterOptions> {
  const [locationRows, employeeRows] = await Promise.all([
    db
      .select({ id: locations.id, name: locations.name, archived: locations.archived })
      .from(locations)
      .orderBy(asc(inLithuanianOrder(locations.name))),
    db
      .select({ id: employees.id, name: employees.name, archived: employees.archived })
      .from(employees)
      .orderBy(asc(inLithuanianOrder(employees.name))),
  ]);
  return { locations: locationRows, employees: employeeRows };
}

/** Choosing an employee shows the equipment they had and where they were. */
function placementFilters(subject: Subject, query: ReportQuery): PlacementFilters {
  const employeeId = query.employeeId ?? undefined;
  return {
    asOf: query.date,
    placedOnly: true,
    place: query.locationId ?? undefined,
    search: query.search,
    ...(subject === "equipment"
      ? { holderId: employeeId }
      : { ids: employeeId ? [employeeId] : undefined }),
  };
}

function movementFilters(query: ReportQuery): MovementFilters {
  return {
    from: query.from,
    to: query.to,
    search: query.search,
    locationId: query.locationId ?? undefined,
    employeeId: query.employeeId ?? undefined,
  };
}

export function parseReportPages(input: SearchParams): ReportPages {
  return {
    equipmentPage: parsePage(input.equipmentPage),
    employeesPage: parsePage(input.employeesPage),
    movementsPage: parsePage(input.movementsPage),
  };
}

async function pageMovements(
  query: ReportQuery,
  requestedPage: number,
): Promise<PageResult<MovementRow>> {
  const filters = movementFilters(query);
  const total = await countMovements(filters);
  const page = clampPage(requestedPage, total, REPORT_PAGE_SIZE);
  const rows = await listMovements(filters, {
    limit: REPORT_PAGE_SIZE,
    offset: pageOffset(page, REPORT_PAGE_SIZE),
  });
  return {
    rows,
    total,
    page,
    pageSize: REPORT_PAGE_SIZE,
    pageCount: pageCountFor(total, REPORT_PAGE_SIZE),
  };
}

export async function loadReportPage(
  query: ReportQuery,
  pages: ReportPages,
): Promise<ReportPageData> {
  const [equipment, people, movements, options] = await Promise.all([
    pagePlacements(
      "equipment",
      placementFilters("equipment", query),
      pages.equipmentPage,
      REPORT_PAGE_SIZE,
    ),
    pagePlacements(
      "employee",
      placementFilters("employee", query),
      pages.employeesPage,
      REPORT_PAGE_SIZE,
    ),
    pageMovements(query, pages.movementsPage),
    loadReportFilterOptions(),
  ]);
  return { equipment, employees: people, movements, options };
}

export function loadReportPlacements(
  subject: Subject,
  query: ReportQuery,
): Promise<PlacedRow[]> {
  return listPlacements(subject, placementFilters(subject, query));
}

/** Reads in batches, so a long period does not have to fit in memory. */
export async function* iterateReportMovements(
  query: ReportQuery,
  batchSize = 500,
): AsyncGenerator<MovementRow[]> {
  const filters = movementFilters(query);
  let cursor: MovementCursor | undefined;
  while (true) {
    const rows = await listMovements(filters, { limit: batchSize, cursor });
    if (rows.length > 0) yield rows;
    if (rows.length < batchSize) return;
    cursor = rows.at(-1);
  }
}
