import "server-only";

import { db } from "@/db";
import { employees, items, locations } from "@/db/schema";
import {
  countMovementsInPeriod,
  getLocationsOnDate,
  getLocationsOnDatePage,
  getMovementsInPeriod,
  getMovementsInPeriodPage,
  type LocationBalance,
  type MovementCursor,
  type MovementHistoryRow,
} from "@/lib/balances";
import { REPORT_PAGE_SIZE, type ReportQuery } from "@/app/reports/params";

export type FilterOption = {
  id: string;
  name: string;
  archived: boolean;
};

export type ReportFilterOptions = {
  locations: FilterOption[];
  employees: FilterOption[];
};

export type ReportData = {
  locations: LocationBalance[];
  movements: MovementHistoryRow[];
  options: ReportFilterOptions;
};

export type ReportPageData = {
  locations: LocationBalance[];
  locationTotal: number;
  locationPage: number;
  movements: MovementHistoryRow[];
  movementTotal: number;
  movementPage: number;
  options: ReportFilterOptions;
};

function matchesItemSearch(
  inventoryNumber: string,
  name: string,
  serialNumber: string | null,
  search: string,
): boolean {
  if (!search) return true;
  const needle = search.toLowerCase();
  return [inventoryNumber, name, serialNumber ?? ""]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

export async function loadReportFilterOptions(): Promise<ReportFilterOptions> {
  const [locationRows, employeeRows] = await Promise.all([
    db
      .select({
        id: locations.id,
        name: locations.name,
        archived: locations.archived,
      })
      .from(locations),
    db
      .select({
        id: employees.id,
        name: employees.name,
        archived: employees.archived,
      })
      .from(employees),
  ]);

  const byName = (a: FilterOption, b: FilterOption) => a.name.localeCompare(b.name);
  return {
    locations: locationRows.sort(byName),
    employees: employeeRows.sort(byName),
  };
}

async function matchingItemIds(query: ReportQuery): Promise<string[] | null> {
  if (!query.kind && !query.search) return null;
  const itemRows = await db
    .select({
      id: items.id,
      kind: items.kind,
      inventoryNumber: items.inventoryNumber,
      name: items.name,
      serialNumber: items.serialNumber,
    })
    .from(items);

  return itemRows
    .filter((item) => {
      if (query.kind && item.kind !== query.kind) return false;
      return matchesItemSearch(
        item.inventoryNumber,
        item.name,
        item.serialNumber,
        query.search,
      );
    })
    .map((item) => item.id);
}

function reportBalanceFilters(query: ReportQuery) {
  return {
    locationIds: query.locationId ? [query.locationId] : undefined,
    employeeIds: query.employeeId ? [query.employeeId] : undefined,
    kinds: query.kind ? [query.kind] : undefined,
    search: query.search || undefined,
  };
}

function reportMovementFilters(query: ReportQuery, itemIds: string[] | null) {
  return {
    itemIds: itemIds ?? undefined,
    locationIds: query.locationId ? [query.locationId] : undefined,
    employeeIds: query.employeeId ? [query.employeeId] : undefined,
  };
}

export async function loadReportLocations(
  query: ReportQuery,
): Promise<LocationBalance[]> {
  return getLocationsOnDate(query.date, reportBalanceFilters(query));
}

export async function* iterateReportMovements(
  query: ReportQuery,
  pageSize = 2000,
): AsyncGenerator<MovementHistoryRow[]> {
  const itemIds = await matchingItemIds(query);
  if (itemIds && itemIds.length === 0) return;
  const filters = reportMovementFilters(query, itemIds);
  let cursor: MovementCursor | undefined;
  while (true) {
    const page = await getMovementsInPeriodPage(
      query.from,
      query.to,
      filters,
      pageSize,
      cursor,
    );
    if (page.length === 0) return;
    yield page;
    const last = page[page.length - 1]!;
    cursor = {
      effectiveAt: last.effectiveAt,
      recordedAt: last.recordedAt,
      id: last.id,
    };
    if (page.length < pageSize) return;
  }
}

function pageNumber(value: string | string[] | undefined): number {
  const raw = Array.isArray(value) ? value[0] : value;
  const parsed = Number(raw ?? "1");
  if (!Number.isInteger(parsed) || parsed < 1) return 1;
  return parsed;
}

export function parseReportPages(input: {
  lpage?: string | string[];
  mpage?: string | string[];
}): { locationPage: number; movementPage: number } {
  return {
    locationPage: pageNumber(input.lpage),
    movementPage: pageNumber(input.mpage),
  };
}

export async function loadReportData(query: ReportQuery): Promise<ReportData> {
  const itemIds = await matchingItemIds(query);
  const [locationBalances, periodMovements, options] = await Promise.all([
    loadReportLocations(query),
    itemIds && itemIds.length === 0
      ? Promise.resolve([] as MovementHistoryRow[])
      : getMovementsInPeriod(query.from, query.to, reportMovementFilters(query, itemIds)),
    loadReportFilterOptions(),
  ]);

  return {
    locations: locationBalances,
    movements: periodMovements,
    options,
  };
}

export async function loadReportPage(
  query: ReportQuery,
  pages: { locationPage: number; movementPage: number },
): Promise<ReportPageData> {
  const itemIds = await matchingItemIds(query);
  const movementFilters =
    itemIds && itemIds.length === 0 ? null : reportMovementFilters(query, itemIds);

  const firstLocations = await getLocationsOnDatePage(
    query.date,
    reportBalanceFilters(query),
    0,
    REPORT_PAGE_SIZE,
  );
  const [movementTotal, options] = await Promise.all([
    movementFilters
      ? countMovementsInPeriod(query.from, query.to, movementFilters)
      : Promise.resolve(0),
    loadReportFilterOptions(),
  ]);

  const locationPageCount = Math.max(1, Math.ceil(firstLocations.total / REPORT_PAGE_SIZE));
  const movementPageCount = Math.max(1, Math.ceil(movementTotal / REPORT_PAGE_SIZE));
  const locationPage = Math.min(pages.locationPage, locationPageCount);
  const movementPage = Math.min(pages.movementPage, movementPageCount);
  const locationStart = (locationPage - 1) * REPORT_PAGE_SIZE;
  const locationPageRows =
    locationPage === 1
      ? firstLocations
      : await getLocationsOnDatePage(
          query.date,
          reportBalanceFilters(query),
          locationStart,
          REPORT_PAGE_SIZE,
        );

  let movements: MovementHistoryRow[] = [];
  if (movementFilters && movementTotal > 0) {
    const skip = (movementPage - 1) * REPORT_PAGE_SIZE;
    let cursor: MovementCursor | undefined;
    let remaining = skip;
    while (remaining > 0) {
      const batchSize = Math.min(1000, remaining);
      const batch = await getMovementsInPeriodPage(
        query.from,
        query.to,
        movementFilters,
        batchSize,
        cursor,
      );
      if (batch.length === 0) break;
      remaining -= batch.length;
      const last = batch[batch.length - 1]!;
      cursor = {
        effectiveAt: last.effectiveAt,
        recordedAt: last.recordedAt,
        id: last.id,
      };
    }
    movements = await getMovementsInPeriodPage(
      query.from,
      query.to,
      movementFilters,
      REPORT_PAGE_SIZE,
      cursor,
    );
  }

  return {
    locations: locationPageRows.rows,
    locationTotal: locationPageRows.total,
    locationPage,
    movements,
    movementTotal,
    movementPage,
    options,
  };
}
