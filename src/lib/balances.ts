import "server-only";

import { db } from "@/db";
import { employees, items, locations, movements, user } from "@/db/schema";
import { replayLedger } from "@/lib/ledger";
import type { MovementRecord, MovementType } from "@/lib/movements";
import {
  resolveAsOfInstant,
  resolvePeriodEnd,
  resolvePeriodStart,
} from "@/lib/timezone";

/**
 * Server-only read functions shared by screens and Excel export.
 * A chosen calendar day means the end of that day in APP_TIMEZONE, including daylight saving changes.
 */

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

type ItemRow = typeof items.$inferSelect;
type LocationRow = typeof locations.$inferSelect;
type EmployeeRow = typeof employees.$inferSelect;
type MovementRow = typeof movements.$inferSelect;
type UserRow = typeof user.$inferSelect;

function matchesSearch(item: ItemRow, search: string | undefined): boolean {
  if (!search) return true;
  const needle = search.trim().toLowerCase();
  if (!needle) return true;
  return [item.inventoryNumber, item.name, item.serialNumber ?? ""]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function filterItems(itemRows: ItemRow[], filters?: BalanceFilters): ItemRow[] {
  return itemRows.filter((item) => {
    if (filters?.itemIds && !filters.itemIds.includes(item.id)) return false;
    if (filters?.kinds && !filters.kinds.includes(item.kind)) return false;
    if (filters?.includeArchivedItems === false && item.archived) return false;
    return matchesSearch(item, filters?.search);
  });
}

function toHistoryRow(
  movement: MovementRow,
  itemMap: Map<string, ItemRow>,
  locationMap: Map<string, LocationRow>,
  employeeMap: Map<string, EmployeeRow>,
  userMap: Map<string, UserRow>,
): MovementHistoryRow {
  const item = itemMap.get(movement.itemId);
  return {
    id: movement.id,
    type: movement.type,
    itemId: movement.itemId,
    quantity: movement.quantity,
    fromLocationId: movement.fromLocationId,
    toLocationId: movement.toLocationId,
    employeeId: movement.employeeId,
    effectiveAt: movement.effectiveAt,
    recordedAt: movement.recordedAt,
    recordedBy: movement.recordedBy,
    correctsMovementId: movement.correctsMovementId,
    note: movement.note,
    inventoryNumber: item?.inventoryNumber ?? "",
    itemName: item?.name ?? "",
    itemKind: item?.kind ?? "quantity",
    unit: item?.unit ?? "",
    fromLocationName: movement.fromLocationId
      ? (locationMap.get(movement.fromLocationId)?.name ?? null)
      : null,
    toLocationName: movement.toLocationId
      ? (locationMap.get(movement.toLocationId)?.name ?? null)
      : null,
    employeeName: movement.employeeId
      ? (employeeMap.get(movement.employeeId)?.name ?? null)
      : null,
    recordedByName: userMap.get(movement.recordedBy)?.name ?? null,
  };
}

function inHistoryWindow(
  movement: MovementRow,
  filters: HistoryFilters | undefined,
): boolean {
  if (filters?.from) {
    const from = resolvePeriodStart(filters.from);
    if (movement.effectiveAt.getTime() < from.getTime()) return false;
  }
  if (filters?.to) {
    const to = resolvePeriodEnd(filters.to);
    if (movement.effectiveAt.getTime() > to.getTime()) return false;
  }
  if (filters?.types && !filters.types.includes(movement.type)) return false;
  if (filters?.itemIds && !filters.itemIds.includes(movement.itemId)) return false;
  if (filters?.employeeIds) {
    if (!movement.employeeId || !filters.employeeIds.includes(movement.employeeId)) {
      return false;
    }
  }
  if (filters?.locationIds) {
    const hitsFrom =
      movement.fromLocationId &&
      filters.locationIds.includes(movement.fromLocationId);
    const hitsTo =
      movement.toLocationId && filters.locationIds.includes(movement.toLocationId);
    if (!hitsFrom && !hitsTo) return false;
  }
  return true;
}

async function loadHistoryRows(
  predicate: (movement: MovementRow) => boolean,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  const [movementRows, itemRows, locationRows, employeeRows, userRows] =
    await Promise.all([
      db.select().from(movements),
      db.select().from(items),
      db.select().from(locations),
      db.select().from(employees),
      db.select().from(user),
    ]);

  const itemMap = new Map(itemRows.map((row) => [row.id, row]));
  const locationMap = new Map(locationRows.map((row) => [row.id, row]));
  const employeeMap = new Map(employeeRows.map((row) => [row.id, row]));
  const userMap = new Map(userRows.map((row) => [row.id, row]));

  return movementRows
    .filter((movement) => predicate(movement) && inHistoryWindow(movement, filters))
    .sort((a, b) => {
      const byEffective = a.effectiveAt.getTime() - b.effectiveAt.getTime();
      if (byEffective !== 0) return byEffective;
      const byRecorded = a.recordedAt.getTime() - b.recordedAt.getTime();
      if (byRecorded !== 0) return byRecorded;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    })
    .map((movement) =>
      toHistoryRow(movement, itemMap, locationMap, employeeMap, userMap),
    );
}

async function locationsAt(
  asOf: Date,
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  const [itemRows, locationRows, employeeRows, movementRows] = await Promise.all([
    db.select().from(items),
    db.select().from(locations),
    db.select().from(employees),
    db.select().from(movements),
  ]);

  const selectedItems = filterItems(itemRows, filters);
  const selectedIds = new Set(selectedItems.map((item) => item.id));
  const locationMap = new Map(locationRows.map((row) => [row.id, row]));
  const employeeMap = new Map(employeeRows.map((row) => [row.id, row]));

  const eventsByItem = new Map<string, MovementRow[]>();
  for (const movement of movementRows) {
    if (!selectedIds.has(movement.itemId)) continue;
    if (movement.effectiveAt.getTime() > asOf.getTime()) continue;
    const list = eventsByItem.get(movement.itemId) ?? [];
    list.push(movement);
    eventsByItem.set(movement.itemId, list);
  }

  const rows: LocationBalance[] = [];
  for (const item of selectedItems) {
    const { snapshot } = replayLedger(
      (eventsByItem.get(item.id) ?? []).map((movement) => ({
        id: movement.id,
        quantity: movement.quantity,
        fromLocationId: movement.fromLocationId,
        toLocationId: movement.toLocationId,
        employeeId: movement.employeeId,
        effectiveAt: movement.effectiveAt,
        recordedAt: movement.recordedAt,
      })),
      item.kind,
      { stopOnFailure: false },
    );

    for (const [locationId, quantity] of snapshot.balances) {
      if (quantity <= 0) continue;
      const location = locationMap.get(locationId);
      if (!location) continue;
      if (filters?.locationIds && !filters.locationIds.includes(locationId)) {
        continue;
      }
      if (
        filters?.includeArchivedLocations === false &&
        location.archived
      ) {
        continue;
      }

      const employeeId =
        item.kind === "individual" ? snapshot.holderEmployeeId : null;
      if (filters?.employeeIds) {
        if (!employeeId || !filters.employeeIds.includes(employeeId)) continue;
      }

      rows.push({
        itemId: item.id,
        inventoryNumber: item.inventoryNumber,
        name: item.name,
        serialNumber: item.serialNumber,
        kind: item.kind,
        unit: item.unit,
        purchaseValue: item.purchaseValue,
        archived: item.archived,
        locationId,
        locationName: location.name,
        locationKind: location.kind,
        locationArchived: location.archived,
        quantity,
        employeeId,
        employeeName: employeeId
          ? (employeeMap.get(employeeId)?.name ?? null)
          : null,
        lastMovedAt: snapshot.lastMovedAt,
      });
    }
  }

  rows.sort((a, b) => {
    const byNumber = a.inventoryNumber.localeCompare(b.inventoryNumber);
    if (byNumber !== 0) return byNumber;
    return a.locationName.localeCompare(b.locationName);
  });
  return rows;
}

export async function getCurrentLocations(
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  return locationsAt(new Date(), filters);
}

export async function getLocationsOnDate(
  date: DateInput,
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  return locationsAt(resolveAsOfInstant(date), filters);
}

export async function getItemHistory(
  itemId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows((movement) => movement.itemId === itemId, filters);
}

export async function getSiteHistory(
  locationId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(
    (movement) =>
      movement.fromLocationId === locationId ||
      movement.toLocationId === locationId,
    filters,
  );
}

export async function getEmployeeHistory(
  employeeId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(
    (movement) => movement.employeeId === employeeId,
    filters,
  );
}

export async function getLastMovedAt(
  itemIds?: string[],
): Promise<LastMovedRow[]> {
  const [itemRows, movementRows] = await Promise.all([
    db.select().from(items),
    db.select().from(movements),
  ]);
  const selected = itemIds
    ? itemRows.filter((item) => itemIds.includes(item.id))
    : itemRows;
  const lastByItem = new Map<string, Date>();
  for (const movement of movementRows) {
    const current = lastByItem.get(movement.itemId);
    if (!current || movement.effectiveAt.getTime() > current.getTime()) {
      lastByItem.set(movement.itemId, movement.effectiveAt);
    }
  }
  return selected
    .map((item) => ({
      itemId: item.id,
      lastMovedAt: lastByItem.get(item.id) ?? null,
    }))
    .sort((a, b) => a.itemId.localeCompare(b.itemId));
}

export async function getMovementsInPeriod(
  from: DateInput,
  to: DateInput,
  filters?: PeriodFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(() => true, { ...filters, from, to });
}
