/**
 * Server-only read functions shared by screens and Excel export.
 * A chosen calendar day means the end of that day in APP_TIMEZONE, including daylight saving changes.
 */

import type { MovementRecord, MovementType } from "./movements";

export type ItemKind = "individual" | "quantity";
export type LocationKind = "warehouse" | "site";

/** Calendar day `YYYY-MM-DD` in APP_TIMEZONE, or an exact instant. */
export type DateInput = Date | string;

export type BalanceFilters = {
  itemIds?: string[];
  locationIds?: string[];
  employeeIds?: string[];
  kinds?: ItemKind[];
  includeArchivedItems?: boolean;
  includeArchivedLocations?: boolean;
  search?: string;
};

export type HistoryFilters = {
  from?: DateInput;
  to?: DateInput;
  types?: MovementType[];
  itemIds?: string[];
  locationIds?: string[];
  employeeIds?: string[];
};

export type PeriodFilters = HistoryFilters;

export type LocationBalance = {
  itemId: string;
  inventoryNumber: string;
  name: string;
  serialNumber: string | null;
  kind: ItemKind;
  unit: string;
  purchaseValue: string | null;
  archived: boolean;
  locationId: string;
  locationName: string;
  locationKind: LocationKind;
  locationArchived: boolean;
  quantity: number;
  employeeId: string | null;
  employeeName: string | null;
  lastMovedAt: Date | null;
};

export type MovementHistoryRow = MovementRecord & {
  inventoryNumber: string;
  itemName: string;
  itemKind: ItemKind;
  unit: string;
  fromLocationName: string | null;
  toLocationName: string | null;
  employeeName: string | null;
  recordedByName: string | null;
};

export type LastMovedRow = {
  itemId: string;
  lastMovedAt: Date | null;
};

export async function getCurrentLocations(
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  void filters;
  throw new Error("Current locations are not available yet.");
}

export async function getLocationsOnDate(
  date: DateInput,
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  void date;
  void filters;
  throw new Error("Locations on a date are not available yet.");
}

export async function getItemHistory(
  itemId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  void itemId;
  void filters;
  throw new Error("Item history is not available yet.");
}

export async function getSiteHistory(
  locationId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  void locationId;
  void filters;
  throw new Error("Site history is not available yet.");
}

export async function getEmployeeHistory(
  employeeId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  void employeeId;
  void filters;
  throw new Error("Employee history is not available yet.");
}

export async function getLastMovedAt(
  itemIds?: string[],
): Promise<LastMovedRow[]> {
  void itemIds;
  throw new Error("Last-moved dates are not available yet.");
}

export async function getMovementsInPeriod(
  from: DateInput,
  to: DateInput,
  filters?: PeriodFilters,
): Promise<MovementHistoryRow[]> {
  void from;
  void to;
  void filters;
  throw new Error("Movements in a period are not available yet.");
}
