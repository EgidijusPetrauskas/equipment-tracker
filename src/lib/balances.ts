import "server-only";

import type { RowDataPacket } from "mysql2";
import { getPool } from "@/db";
import type { MovementRecord, MovementType } from "@/lib/movements";
import {
  resolveAsOfInstant,
  resolvePeriodEnd,
  resolvePeriodStart,
} from "@/lib/timezone";

/**
 * Server-only read functions shared by screens and Excel export.
 * A chosen calendar day means the end of that day in APP_TIMEZONE, including daylight saving changes.
 *
 * Location balances are aggregated in SQL. Same effective time is applied in this order:
 * effective time, then recorded time, then id.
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

export type MovementCursor = {
  effectiveAt: Date;
  recordedAt: Date;
  id: string;
};

type SqlValue = string | number | Date | boolean | null;

function asDate(value: unknown): Date | null {
  if (value == null) return null;
  if (value instanceof Date) return value;
  const parsed = new Date(String(value));
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function asNumber(value: unknown): number {
  return Number(value);
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function likeNeedle(search: string): string {
  return `%${search.replace(/[\\%_]/g, "\\$&")}%`;
}

function emptyFilter(values: string[] | undefined): boolean {
  return Array.isArray(values) && values.length === 0;
}

async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: SqlValue[],
): Promise<T[]> {
  const [rows] = await getPool().query<T[]>(sql, params);
  return rows;
}

function itemFilterSql(
  filters: BalanceFilters | undefined,
  params: SqlValue[],
  alias = "i",
): string {
  const clauses: string[] = [];
  if (filters?.itemIds) {
    if (filters.itemIds.length === 0) return " AND 1 = 0";
    clauses.push(`${alias}.id IN (${placeholders(filters.itemIds.length)})`);
    params.push(...filters.itemIds);
  }
  if (filters?.kinds) {
    if (filters.kinds.length === 0) return " AND 1 = 0";
    clauses.push(`${alias}.kind IN (${placeholders(filters.kinds.length)})`);
    params.push(...filters.kinds);
  }
  if (filters?.includeArchivedItems === false) {
    clauses.push(`${alias}.archived = 0`);
  }
  const search = filters?.search?.trim().toLowerCase();
  if (search) {
    clauses.push(
      `LOWER(CONCAT(${alias}.inventory_number, ' ', ${alias}.name, ' ', COALESCE(${alias}.serial_number, ''))) LIKE ? ESCAPE '\\\\'`,
    );
    params.push(likeNeedle(search));
  }
  return clauses.length ? ` AND ${clauses.join(" AND ")}` : "";
}

function needsItemScope(filters: BalanceFilters | undefined): boolean {
  return Boolean(
    filters?.itemIds ||
      filters?.kinds ||
      filters?.includeArchivedItems === false ||
      filters?.search?.trim(),
  );
}

function movementItemScopeSql(
  filters: BalanceFilters | undefined,
  params: SqlValue[],
): string {
  if (!needsItemScope(filters)) return "";
  const itemSql = itemFilterSql(filters, params, "scope_item");
  return ` AND m.item_id IN (SELECT scope_item.id FROM items scope_item WHERE 1 = 1${itemSql})`;
}

function asOfGroupedSelect(
  filters: BalanceFilters | undefined,
  params: SqlValue[],
  asOf: Date,
  locationColumn: "to_location_id" | "from_location_id",
  sign: 1 | -1,
): string {
  params.push(asOf);
  const scope = movementItemScopeSql(filters, params);
  const indexName =
    locationColumn === "to_location_id"
      ? "movements_item_to_asof_idx"
      : "movements_item_from_asof_idx";
  const quantitySql = sign === 1 ? "SUM(m.quantity)" : "-SUM(m.quantity)";
  return `
    SELECT m.item_id AS item_id, m.${locationColumn} AS location_id, ${quantitySql} AS delta
    FROM movements m FORCE INDEX (${indexName})
    WHERE m.${locationColumn} IS NOT NULL
      AND m.effective_at <= ?
      ${scope}
    GROUP BY m.item_id, m.${locationColumn}
  `;
}

async function locationsAt(
  asOf: Date,
  filters?: BalanceFilters,
): Promise<LocationBalance[]> {
  if (
    emptyFilter(filters?.itemIds) ||
    emptyFilter(filters?.kinds) ||
    emptyFilter(filters?.locationIds) ||
    emptyFilter(filters?.employeeIds)
  ) {
    return [];
  }

  const params: SqlValue[] = [];
  const incoming = asOfGroupedSelect(filters, params, asOf, "to_location_id", 1);
  const outgoing = asOfGroupedSelect(filters, params, asOf, "from_location_id", -1);

  const where: string[] = ["bal.quantity > 0"];
  if (filters?.locationIds) {
    where.push(`l.id IN (${placeholders(filters.locationIds.length)})`);
    params.push(...filters.locationIds);
  }
  if (filters?.includeArchivedLocations === false) {
    where.push("l.archived = 0");
  }
  const itemWhere = itemFilterSql(filters, params, "i");

  const sql = `
    SELECT
      i.id AS itemId,
      i.inventory_number AS inventoryNumber,
      i.name AS name,
      i.serial_number AS serialNumber,
      i.kind AS kind,
      i.unit AS unit,
      i.purchase_value AS purchaseValue,
      i.archived AS archived,
      l.id AS locationId,
      l.name AS locationName,
      l.kind AS locationKind,
      l.archived AS locationArchived,
      bal.quantity AS quantity
    FROM (
      SELECT item_id, location_id, SUM(delta) AS quantity
      FROM (
        ${incoming}
        UNION ALL
        ${outgoing}
      ) deltas
      GROUP BY item_id, location_id
      HAVING SUM(delta) > 0
    ) bal
    INNER JOIN items i ON i.id = bal.item_id
    INNER JOIN locations l ON l.id = bal.location_id
    WHERE ${where.join(" AND ")}${itemWhere}
  `;

  const lastParams: SqlValue[] = [asOf];
  const lastScope = movementItemScopeSql(filters, lastParams);
  const lastSql = `
    SELECT ranked.item_id AS itemId, ranked.employee_id AS employeeId, ranked.effective_at AS lastMovedAt, emp.name AS employeeName
    FROM (
      SELECT
        m.item_id,
        m.employee_id,
        m.effective_at,
        ROW_NUMBER() OVER (
          PARTITION BY m.item_id
          ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC
        ) AS rn
      FROM movements m
      WHERE m.effective_at <= ?
        ${lastScope}
    ) ranked
    LEFT JOIN employees emp ON emp.id = ranked.employee_id
    WHERE ranked.rn = 1
  `;

  const [rows, lastRows] = await Promise.all([
    queryRows<RowDataPacket>(sql, params),
    queryRows<RowDataPacket>(lastSql, lastParams),
  ]);

  const lastByItem = new Map(
    lastRows.map((row) => [
      String(row.itemId),
      {
        employeeId: row.employeeId == null ? null : String(row.employeeId),
        employeeName: row.employeeName == null ? null : String(row.employeeName),
        lastMovedAt: asDate(row.lastMovedAt),
      },
    ]),
  );
  const totals = new Map<string, number>();
  for (const row of rows) {
    const itemId = String(row.itemId);
    totals.set(itemId, (totals.get(itemId) ?? 0) + asNumber(row.quantity));
  }

  const balances = rows.flatMap((row) => {
    const itemId = String(row.itemId);
    const kind = row.kind as ItemKind;
    const last = lastByItem.get(itemId);
    const holderId =
      kind === "individual" && totals.get(itemId) === 1 ? (last?.employeeId ?? null) : null;
    if (filters?.employeeIds) {
      if (!holderId || !filters.employeeIds.includes(holderId)) return [];
    }
    return [{
      itemId,
      inventoryNumber: String(row.inventoryNumber),
      name: String(row.name),
      serialNumber: row.serialNumber == null ? null : String(row.serialNumber),
      kind,
      unit: String(row.unit),
      purchaseValue: row.purchaseValue == null ? null : String(row.purchaseValue),
      archived: asBool(row.archived),
      locationId: String(row.locationId),
      locationName: String(row.locationName),
      locationKind: row.locationKind as LocationKind,
      locationArchived: asBool(row.locationArchived),
      quantity: asNumber(row.quantity),
      employeeId: holderId,
      employeeName: holderId ? (last?.employeeName ?? null) : null,
      lastMovedAt: last?.lastMovedAt ?? null,
    }];
  });

  balances.sort((a, b) => {
    const byNumber = a.inventoryNumber.localeCompare(b.inventoryNumber);
    if (byNumber !== 0) return byNumber;
    return a.locationName.localeCompare(b.locationName);
  });
  return balances;
}

function historyWhere(
  filters: HistoryFilters | undefined,
  extra: string[],
  params: SqlValue[],
): string {
  const clauses = [...extra];
  if (filters?.from) {
    clauses.push("m.effective_at >= ?");
    params.push(resolvePeriodStart(filters.from));
  }
  if (filters?.to) {
    clauses.push("m.effective_at <= ?");
    params.push(resolvePeriodEnd(filters.to));
  }
  if (filters?.types) {
    if (filters.types.length === 0) {
      clauses.push("1 = 0");
    } else {
      clauses.push(`m.type IN (${placeholders(filters.types.length)})`);
      params.push(...filters.types);
    }
  }
  if (filters?.itemIds) {
    if (filters.itemIds.length === 0) {
      clauses.push("1 = 0");
    } else {
      clauses.push(`m.item_id IN (${placeholders(filters.itemIds.length)})`);
      params.push(...filters.itemIds);
    }
  }
  if (filters?.employeeIds) {
    if (filters.employeeIds.length === 0) {
      clauses.push("1 = 0");
    } else {
      clauses.push(`m.employee_id IN (${placeholders(filters.employeeIds.length)})`);
      params.push(...filters.employeeIds);
    }
  }
  if (filters?.locationIds) {
    if (filters.locationIds.length === 0) {
      clauses.push("1 = 0");
    } else {
      const list = placeholders(filters.locationIds.length);
      clauses.push(`(m.from_location_id IN (${list}) OR m.to_location_id IN (${list}))`);
      params.push(...filters.locationIds, ...filters.locationIds);
    }
  }
  return clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
}

const HISTORY_SELECT = `
  SELECT
    m.id AS id,
    m.type AS type,
    m.item_id AS itemId,
    m.quantity AS quantity,
    m.from_location_id AS fromLocationId,
    m.to_location_id AS toLocationId,
    m.employee_id AS employeeId,
    m.effective_at AS effectiveAt,
    m.recorded_at AS recordedAt,
    m.recorded_by AS recordedBy,
    m.corrects_movement_id AS correctsMovementId,
    m.note AS note,
    COALESCE(i.inventory_number, '') AS inventoryNumber,
    COALESCE(i.name, '') AS itemName,
    COALESCE(i.kind, 'quantity') AS itemKind,
    COALESCE(i.unit, '') AS unit,
    fl.name AS fromLocationName,
    tl.name AS toLocationName,
    e.name AS employeeName,
    u.name AS recordedByName
  FROM movements m
  LEFT JOIN items i ON i.id = m.item_id
  LEFT JOIN locations fl ON fl.id = m.from_location_id
  LEFT JOIN locations tl ON tl.id = m.to_location_id
  LEFT JOIN employees e ON e.id = m.employee_id
  LEFT JOIN \`user\` u ON u.id = m.recorded_by
`;

function toHistoryRow(row: RowDataPacket): MovementHistoryRow {
  return {
    id: String(row.id),
    type: row.type as MovementType,
    itemId: String(row.itemId),
    quantity: asNumber(row.quantity),
    fromLocationId: row.fromLocationId == null ? null : String(row.fromLocationId),
    toLocationId: row.toLocationId == null ? null : String(row.toLocationId),
    employeeId: row.employeeId == null ? null : String(row.employeeId),
    effectiveAt: asDate(row.effectiveAt) ?? new Date(0),
    recordedAt: asDate(row.recordedAt) ?? new Date(0),
    recordedBy: String(row.recordedBy),
    correctsMovementId:
      row.correctsMovementId == null ? null : String(row.correctsMovementId),
    note: row.note == null ? null : String(row.note),
    inventoryNumber: String(row.inventoryNumber ?? ""),
    itemName: String(row.itemName ?? ""),
    itemKind: (row.itemKind as ItemKind) ?? "quantity",
    unit: String(row.unit ?? ""),
    fromLocationName:
      row.fromLocationName == null ? null : String(row.fromLocationName),
    toLocationName: row.toLocationName == null ? null : String(row.toLocationName),
    employeeName: row.employeeName == null ? null : String(row.employeeName),
    recordedByName: row.recordedByName == null ? null : String(row.recordedByName),
  };
}

async function loadHistoryRows(
  extra: string[],
  extraParams: SqlValue[],
  filters?: HistoryFilters,
  page?: { limit: number; cursor?: MovementCursor },
): Promise<MovementHistoryRow[]> {
  const params = [...extraParams];
  const clauses = [...extra];
  if (page?.cursor) {
    clauses.push(`(
      m.effective_at > ?
      OR (m.effective_at = ? AND m.recorded_at > ?)
      OR (m.effective_at = ? AND m.recorded_at = ? AND m.id > ?)
    )`);
    params.push(
      page.cursor.effectiveAt,
      page.cursor.effectiveAt,
      page.cursor.recordedAt,
      page.cursor.effectiveAt,
      page.cursor.recordedAt,
      page.cursor.id,
    );
  }
  const where = historyWhere(filters, clauses, params);
  const limitSql = page ? " LIMIT ?" : "";
  if (page) params.push(page.limit);
  const rows = await queryRows<RowDataPacket>(
    `${HISTORY_SELECT} ${where}
     ORDER BY m.effective_at ASC, m.recorded_at ASC, m.id ASC${limitSql}`,
    params,
  );
  return rows.map(toHistoryRow);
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

export async function getLocationsOnDatePage(
  date: DateInput,
  filters: BalanceFilters | undefined,
  offset: number,
  limit: number,
): Promise<{ rows: LocationBalance[]; total: number }> {
  const rows = await getLocationsOnDate(date, filters);
  return {
    rows: rows.slice(offset, offset + limit),
    total: rows.length,
  };
}

export async function getItemHistory(
  itemId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(["m.item_id = ?"], [itemId], filters);
}

export async function getSiteHistory(
  locationId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(
    ["(m.from_location_id = ? OR m.to_location_id = ?)"],
    [locationId, locationId],
    filters,
  );
}

export async function getEmployeeHistory(
  employeeId: string,
  filters?: HistoryFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows(["m.employee_id = ?"], [employeeId], filters);
}

export async function getLastMovedAt(
  itemIds?: string[],
): Promise<LastMovedRow[]> {
  if (itemIds && itemIds.length === 0) return [];
  const params: SqlValue[] = [];
  let where = "";
  if (itemIds) {
    where = `WHERE i.id IN (${placeholders(itemIds.length)})`;
    params.push(...itemIds);
  }
  const rows = await queryRows<RowDataPacket>(
    `SELECT i.id AS itemId, MAX(m.effective_at) AS lastMovedAt
     FROM items i
     LEFT JOIN movements m ON m.item_id = i.id
     ${where}
     GROUP BY i.id`,
    params,
  );
  return rows
    .map((row) => ({
      itemId: String(row.itemId),
      lastMovedAt: asDate(row.lastMovedAt),
    }))
    .sort((a, b) => a.itemId.localeCompare(b.itemId));
}

export async function getMovementsInPeriod(
  from: DateInput,
  to: DateInput,
  filters?: PeriodFilters,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows([], [], { ...filters, from, to });
}

export async function getMovementsInPeriodPage(
  from: DateInput,
  to: DateInput,
  filters: PeriodFilters | undefined,
  limit: number,
  cursor?: MovementCursor,
): Promise<MovementHistoryRow[]> {
  return loadHistoryRows([], [], { ...filters, from, to }, { limit, cursor });
}

export async function countMovementsInPeriod(
  from: DateInput,
  to: DateInput,
  filters?: PeriodFilters,
): Promise<number> {
  const params: SqlValue[] = [];
  const where = historyWhere({ ...filters, from, to }, [], params);
  const rows = await queryRows<RowDataPacket>(
    `SELECT COUNT(*) AS total FROM movements m ${where}`,
    params,
  );
  return asNumber(rows[0]?.total ?? 0);
}
