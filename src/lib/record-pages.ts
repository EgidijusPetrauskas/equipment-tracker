import "server-only";

import type { RowDataPacket } from "mysql2";
import { getPool } from "@/db";
import type { ItemKind, LocationKind, MovementHistoryRow } from "@/lib/balances";
import type { MovementType } from "@/lib/movements";
import {
  clampPage,
  likeNeedle,
  pageCountFor,
  pageOffset,
  RECORD_PAGE_SIZE,
  type PageResult,
} from "@/lib/paging";

type SqlValue = string | number | Date | boolean | null;

export type EquipmentPageFilters = {
  search?: string;
  kind?: ItemKind | "all";
  archived?: boolean;
  page?: number;
};

export type NamedPageFilters = {
  search?: string;
  archived?: boolean;
  page?: number;
};

export type EquipmentPageRow = {
  id: string;
  kind: ItemKind;
  inventoryNumber: string;
  name: string;
  serialNumber: string | null;
  unit: string;
  purchaseValue: string | null;
  archived: boolean;
};

export type SitePageRow = {
  id: string;
  kind: LocationKind;
  name: string;
  address: string | null;
  archived: boolean;
};

export type EmployeePageRow = {
  id: string;
  name: string;
  phone: string | null;
  archived: boolean;
};

async function queryRows<T extends RowDataPacket>(
  sql: string,
  params: SqlValue[],
): Promise<T[]> {
  const [rows] = await getPool().query<T[]>(sql, params);
  return rows;
}

function asBool(value: unknown): boolean {
  return value === true || value === 1 || value === "1";
}

function asNumber(value: unknown): number {
  return Number(value);
}

function asDate(value: unknown): Date {
  if (value instanceof Date) return value;
  return new Date(String(value));
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

function pageResult<T>(
  rows: T[],
  total: number,
  page: number,
  pageSize: number,
): PageResult<T> {
  return {
    rows,
    total,
    page,
    pageSize,
    pageCount: pageCountFor(total, pageSize),
  };
}

export async function pageEquipmentRows(
  filters: EquipmentPageFilters,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<EquipmentPageRow>> {
  const archived = Boolean(filters.archived);
  const params: SqlValue[] = [archived ? 1 : 0];
  const clauses = ["archived = ?"];
  if (filters.kind && filters.kind !== "all") {
    clauses.push("kind = ?");
    params.push(filters.kind);
  }
  const search = filters.search?.trim() ?? "";
  if (search) {
    clauses.push(
      "LOWER(CONCAT(inventory_number, ' ', name, ' ', COALESCE(serial_number, ''))) LIKE ? ESCAPE '\\\\'",
    );
    params.push(likeNeedle(search));
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const countRows = await queryRows<RowDataPacket>(
    `SELECT COUNT(*) AS total FROM items ${where}`,
    params,
  );
  const total = asNumber(countRows[0]?.total ?? 0);
  const page = clampPage(filters.page ?? 1, total, pageSize);
  const rows = await queryRows<RowDataPacket>(
    `SELECT
        id,
        kind,
        inventory_number AS inventoryNumber,
        name,
        serial_number AS serialNumber,
        unit,
        purchase_value AS purchaseValue,
        archived
     FROM items
     ${where}
     ORDER BY inventory_number ASC, id ASC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, pageOffset(page, pageSize)],
  );
  return pageResult(
    rows.map((row) => ({
      id: String(row.id),
      kind: row.kind as ItemKind,
      inventoryNumber: String(row.inventoryNumber),
      name: String(row.name),
      serialNumber: row.serialNumber == null ? null : String(row.serialNumber),
      unit: String(row.unit),
      purchaseValue: row.purchaseValue == null ? null : String(row.purchaseValue),
      archived: asBool(row.archived),
    })),
    total,
    page,
    pageSize,
  );
}

export async function pageSiteRows(
  filters: NamedPageFilters,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<SitePageRow>> {
  const archived = Boolean(filters.archived);
  const params: SqlValue[] = [archived ? 1 : 0];
  const clauses = ["archived = ?"];
  const search = filters.search?.trim() ?? "";
  if (search) {
    clauses.push(
      "LOWER(CONCAT(name, ' ', COALESCE(address, ''), ' ', kind)) LIKE ? ESCAPE '\\\\'",
    );
    params.push(likeNeedle(search));
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const countRows = await queryRows<RowDataPacket>(
    `SELECT COUNT(*) AS total FROM locations ${where}`,
    params,
  );
  const total = asNumber(countRows[0]?.total ?? 0);
  const page = clampPage(filters.page ?? 1, total, pageSize);
  const rows = await queryRows<RowDataPacket>(
    `SELECT id, kind, name, address, archived
     FROM locations
     ${where}
     ORDER BY CASE WHEN kind = 'warehouse' THEN 0 ELSE 1 END, name ASC, id ASC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, pageOffset(page, pageSize)],
  );
  return pageResult(
    rows.map((row) => ({
      id: String(row.id),
      kind: row.kind as LocationKind,
      name: String(row.name),
      address: row.address == null ? null : String(row.address),
      archived: asBool(row.archived),
    })),
    total,
    page,
    pageSize,
  );
}

export async function pageEmployeeRows(
  filters: NamedPageFilters,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<EmployeePageRow>> {
  const archived = Boolean(filters.archived);
  const params: SqlValue[] = [archived ? 1 : 0];
  const clauses = ["archived = ?"];
  const search = filters.search?.trim() ?? "";
  if (search) {
    clauses.push(
      "LOWER(CONCAT(name, ' ', COALESCE(phone, ''))) LIKE ? ESCAPE '\\\\'",
    );
    params.push(likeNeedle(search));
  }
  const where = `WHERE ${clauses.join(" AND ")}`;
  const countRows = await queryRows<RowDataPacket>(
    `SELECT COUNT(*) AS total FROM employees ${where}`,
    params,
  );
  const total = asNumber(countRows[0]?.total ?? 0);
  const page = clampPage(filters.page ?? 1, total, pageSize);
  const rows = await queryRows<RowDataPacket>(
    `SELECT id, name, phone, archived
     FROM employees
     ${where}
     ORDER BY name ASC, id ASC
     LIMIT ? OFFSET ?`,
    [...params, pageSize, pageOffset(page, pageSize)],
  );
  return pageResult(
    rows.map((row) => ({
      id: String(row.id),
      name: String(row.name),
      phone: row.phone == null ? null : String(row.phone),
      archived: asBool(row.archived),
    })),
    total,
    page,
    pageSize,
  );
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
    effectiveAt: asDate(row.effectiveAt),
    recordedAt: asDate(row.recordedAt),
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

async function loadCorrectionChains(
  originalIds: string[],
): Promise<MovementHistoryRow[]> {
  if (originalIds.length === 0) return [];
  const corrections: MovementHistoryRow[] = [];
  let frontier = originalIds;
  const seen = new Set(originalIds);
  while (frontier.length > 0) {
    const rows = await queryRows<RowDataPacket>(
      `${HISTORY_SELECT}
       WHERE m.corrects_movement_id IN (${placeholders(frontier.length)})
       ORDER BY m.recorded_at ASC, m.id ASC`,
      frontier,
    );
    frontier = [];
    for (const row of rows) {
      const mapped = toHistoryRow(row);
      if (seen.has(mapped.id)) continue;
      seen.add(mapped.id);
      corrections.push(mapped);
      frontier.push(mapped.id);
    }
  }
  return corrections;
}

async function pageHistory(
  whereSql: string,
  whereParams: SqlValue[],
  pageInput: number,
  pageSize: number,
): Promise<PageResult<MovementHistoryRow>> {
  const countRows = await queryRows<RowDataPacket>(
    `SELECT COUNT(*) AS total FROM movements m WHERE ${whereSql} AND m.type <> 'correction'`,
    whereParams,
  );
  const total = asNumber(countRows[0]?.total ?? 0);
  const page = clampPage(pageInput, total, pageSize);
  const originals = await queryRows<RowDataPacket>(
    `${HISTORY_SELECT}
     WHERE ${whereSql} AND m.type <> 'correction'
     ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC
     LIMIT ? OFFSET ?`,
    [...whereParams, pageSize, pageOffset(page, pageSize)],
  );
  const originalRows = originals.map(toHistoryRow);
  const corrections = await loadCorrectionChains(originalRows.map((row) => row.id));
  return pageResult([...originalRows, ...corrections], total, page, pageSize);
}

export async function pageItemHistory(
  itemId: string,
  page = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<MovementHistoryRow>> {
  return pageHistory("m.item_id = ?", [itemId], page, pageSize);
}

export async function pageSiteHistory(
  locationId: string,
  page = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<MovementHistoryRow>> {
  return pageHistory(
    "(m.from_location_id = ? OR m.to_location_id = ?)",
    [locationId, locationId],
    page,
    pageSize,
  );
}

export async function pageEmployeeHistory(
  employeeId: string,
  page = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<MovementHistoryRow>> {
  return pageHistory("m.employee_id = ?", [employeeId], page, pageSize);
}

export function pageBalances<T>(
  rows: T[],
  pageInput: number,
  pageSize = RECORD_PAGE_SIZE,
): PageResult<T> {
  const total = rows.length;
  const page = clampPage(pageInput, total, pageSize);
  const offset = pageOffset(page, pageSize);
  return pageResult(rows.slice(offset, offset + pageSize), total, page, pageSize);
}
