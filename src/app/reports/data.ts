import "server-only";

import { db } from "@/db";
import { employees, items, locations } from "@/db/schema";
import {
  getLocationsOnDate,
  getMovementsInPeriod,
  type LocationBalance,
  type MovementHistoryRow,
} from "@/lib/balances";
import type { ReportQuery } from "@/app/reports/params";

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

export async function loadReportData(query: ReportQuery): Promise<ReportData> {
  const itemRows = await db
    .select({
      id: items.id,
      kind: items.kind,
      inventoryNumber: items.inventoryNumber,
      name: items.name,
      serialNumber: items.serialNumber,
    })
    .from(items);

  const matchingItemIds = itemRows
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

  const balanceFilters = {
    locationIds: query.locationId ? [query.locationId] : undefined,
    employeeIds: query.employeeId ? [query.employeeId] : undefined,
    kinds: query.kind ? [query.kind] : undefined,
    search: query.search || undefined,
  };

  const [locationBalances, periodMovements, options] = await Promise.all([
    getLocationsOnDate(query.date, balanceFilters),
    matchingItemIds.length === 0
      ? Promise.resolve([] as MovementHistoryRow[])
      : getMovementsInPeriod(query.from, query.to, {
          itemIds: matchingItemIds,
          locationIds: query.locationId ? [query.locationId] : undefined,
          employeeIds: query.employeeId ? [query.employeeId] : undefined,
        }),
    loadReportFilterOptions(),
  ]);

  return {
    locations: locationBalances,
    movements: periodMovements,
    options,
  };
}
