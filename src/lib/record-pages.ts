import "server-only";

import type { RowDataPacket } from "mysql2";
import { getPool } from "@/db";
import type {
  ItemKind,
  LocationBalance,
  LocationKind,
  MovementHistoryRow,
} from "@/lib/balances";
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
  const idRows = await queryRows<RowDataPacket>(
    `SELECT m.id AS id
     FROM movements m
     WHERE ${whereSql} AND m.type <> 'correction'
     ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC
     LIMIT ? OFFSET ?`,
    [...whereParams, pageSize, pageOffset(page, pageSize)],
  );
  const pageIds = idRows.map((row) => String(row.id));
  const originals =
    pageIds.length === 0
      ? []
      : await queryRows<RowDataPacket>(
          `${HISTORY_SELECT}
           WHERE m.id IN (${placeholders(pageIds.length)})
           ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC`,
          pageIds,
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

const LOCATION_BALANCE_SQL = `
  SELECT
    bal.item_id AS itemId,
    bal.location_id AS locationId,
    bal.quantity AS quantity
  FROM (
    SELECT item_id, location_id, SUM(delta) AS quantity
    FROM (
      SELECT item_id, to_location_id AS location_id, SUM(quantity) AS delta
      FROM movements
      WHERE to_location_id IN (%LOCATIONS%)
        AND effective_at <= ?
      GROUP BY item_id, to_location_id
      UNION ALL
      SELECT item_id, from_location_id AS location_id, -SUM(quantity) AS delta
      FROM movements
      WHERE from_location_id IN (%LOCATIONS%)
        AND effective_at <= ?
      GROUP BY item_id, from_location_id
    ) deltas
    GROUP BY item_id, location_id
    HAVING SUM(delta) > 0
  ) bal
`;

function locationBalanceSql(locationCount: number): string {
  return LOCATION_BALANCE_SQL.replaceAll("%LOCATIONS%", placeholders(locationCount));
}

export async function countContentsByLocation(
  locationIds: string[],
): Promise<Map<string, { itemCount: number; totalQuantity: number }>> {
  const counts = new Map<string, { itemCount: number; totalQuantity: number }>();
  if (locationIds.length === 0) return counts;
  const asOf = new Date();
  const rows = await queryRows<RowDataPacket>(
    `SELECT locationId, COUNT(*) AS itemCount, SUM(quantity) AS totalQuantity
     FROM (${locationBalanceSql(locationIds.length)}) contents
     GROUP BY locationId`,
    [...locationIds, asOf, ...locationIds, asOf],
  );
  for (const row of rows) {
    counts.set(String(row.locationId), {
      itemCount: asNumber(row.itemCount),
      totalQuantity: asNumber(row.totalQuantity),
    });
  }
  return counts;
}

function toLocationBalance(
  row: RowDataPacket,
  holder?: { employeeId: string | null; employeeName: string | null; lastMovedAt: Date | null },
): LocationBalance {
  return {
    itemId: String(row.itemId),
    inventoryNumber: String(row.inventoryNumber),
    name: String(row.name),
    serialNumber: row.serialNumber == null ? null : String(row.serialNumber),
    kind: row.kind as ItemKind,
    unit: String(row.unit),
    purchaseValue: row.purchaseValue == null ? null : String(row.purchaseValue),
    archived: asBool(row.archived),
    locationId: String(row.locationId),
    locationName: String(row.locationName),
    locationKind: row.locationKind as LocationKind,
    locationArchived: asBool(row.locationArchived),
    quantity: asNumber(row.quantity),
    employeeId: holder?.employeeId ?? null,
    employeeName: holder?.employeeName ?? null,
    lastMovedAt: holder?.lastMovedAt ?? null,
  };
}

async function holdersForItems(
  itemIds: string[],
): Promise<Map<string, { employeeId: string | null; employeeName: string | null; lastMovedAt: Date | null }>> {
  const holders = new Map<
    string,
    { employeeId: string | null; employeeName: string | null; lastMovedAt: Date | null }
  >();
  if (itemIds.length === 0) return holders;
  const rows = await queryRows<RowDataPacket>(
    `SELECT ranked.item_id AS itemId, ranked.employee_id AS employeeId, ranked.effective_at AS lastMovedAt, emp.name AS employeeName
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
       WHERE m.item_id IN (${placeholders(itemIds.length)})
         AND m.effective_at <= ?
     ) ranked
     LEFT JOIN employees emp ON emp.id = ranked.employee_id
     WHERE ranked.rn = 1`,
    [...itemIds, new Date()],
  );
  for (const row of rows) {
    holders.set(String(row.itemId), {
      employeeId: row.employeeId == null ? null : String(row.employeeId),
      employeeName: row.employeeName == null ? null : String(row.employeeName),
      lastMovedAt: row.lastMovedAt == null ? null : asDate(row.lastMovedAt),
    });
  }
  return holders;
}

export async function pageLocationContents(
  locationId: string,
  pageInput = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<LocationBalance>> {
  const asOf = new Date();
  const rows = await queryRows<RowDataPacket>(
    `SELECT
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
        contents.quantity AS quantity
     FROM (${locationBalanceSql(1)}) contents
     INNER JOIN items i ON i.id = contents.itemId
     INNER JOIN locations l ON l.id = contents.locationId
     ORDER BY i.inventory_number ASC, i.id ASC`,
    [locationId, asOf, locationId, asOf],
  );
  const total = rows.length;
  const page = clampPage(pageInput, total, pageSize);
  const pageRows = rows.slice(pageOffset(page, pageSize), pageOffset(page, pageSize) + pageSize);
  const individualIds = pageRows
    .filter((row) => row.kind === "individual")
    .map((row) => String(row.itemId));
  const holders = await holdersForItems(individualIds);
  return pageResult(
    pageRows.map((row) => {
      const holder = holders.get(String(row.itemId));
      const held =
        row.kind === "individual" && asNumber(row.quantity) === 1 ? holder : undefined;
      return toLocationBalance(row, held);
    }),
    total,
    page,
    pageSize,
  );
}

async function heldItemIdsForEmployees(employeeIds: string[]): Promise<
  Array<{ itemId: string; employeeId: string }>
> {
  if (employeeIds.length === 0) return [];
  const rows = await queryRows<RowDataPacket>(
    `SELECT ranked.item_id AS itemId, ranked.employee_id AS employeeId
     FROM (
       SELECT
         m.item_id,
         m.employee_id,
         ROW_NUMBER() OVER (
           PARTITION BY m.item_id
           ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC
         ) AS rn
       FROM movements m
       INNER JOIN items i ON i.id = m.item_id AND i.kind = 'individual'
       WHERE m.effective_at <= ?
     ) ranked
     WHERE ranked.rn = 1
       AND ranked.employee_id IN (${placeholders(employeeIds.length)})`,
    [new Date(), ...employeeIds],
  );
  return rows.map((row) => ({
    itemId: String(row.itemId),
    employeeId: String(row.employeeId),
  }));
}

export async function countHeldByEmployees(
  employeeIds: string[],
): Promise<Map<string, number>> {
  const counts = new Map<string, number>();
  const held = await heldItemIdsForEmployees(employeeIds);
  if (held.length === 0) return counts;
  const itemIds = held.map((row) => row.itemId);
  const asOf = new Date();
  const stocked = await queryRows<RowDataPacket>(
    `SELECT item_id AS itemId, SUM(delta) AS quantity
     FROM (
       SELECT item_id, SUM(quantity) AS delta
       FROM movements
       WHERE item_id IN (${placeholders(itemIds.length)})
         AND to_location_id IS NOT NULL
         AND effective_at <= ?
       GROUP BY item_id
       UNION ALL
       SELECT item_id, -SUM(quantity) AS delta
       FROM movements
       WHERE item_id IN (${placeholders(itemIds.length)})
         AND from_location_id IS NOT NULL
         AND effective_at <= ?
       GROUP BY item_id
     ) deltas
     GROUP BY item_id
     HAVING SUM(delta) = 1`,
    [...itemIds, asOf, ...itemIds, asOf],
  );
  const inStock = new Set(stocked.map((row) => String(row.itemId)));
  for (const row of held) {
    if (!inStock.has(row.itemId)) continue;
    counts.set(row.employeeId, (counts.get(row.employeeId) ?? 0) + 1);
  }
  return counts;
}

export async function pageEmployeeHoldings(
  employeeId: string,
  pageInput = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<LocationBalance>> {
  const held = await heldItemIdsForEmployees([employeeId]);
  const itemIds = held.map((row) => row.itemId);
  if (itemIds.length === 0) {
    return pageResult([], 0, 1, pageSize);
  }
  const asOf = new Date();
  const stocked = await queryRows<RowDataPacket>(
    `SELECT itemId, locationId, quantity
     FROM (${locationBalanceSqlForItems(itemIds.length)}) contents
     WHERE quantity = 1`,
    [...itemIds, asOf, ...itemIds, asOf],
  );
  const byItem = new Map(
    stocked.map((row) => [String(row.itemId), row] as const),
  );
  const presentIds = itemIds.filter((id) => byItem.has(id));
  if (presentIds.length > 0) {
    const numbers = await queryRows<RowDataPacket>(
      `SELECT id, inventory_number AS inventoryNumber
       FROM items
       WHERE id IN (${placeholders(presentIds.length)})
       ORDER BY inventory_number ASC, id ASC`,
      presentIds,
    );
    presentIds.splice(
      0,
      presentIds.length,
      ...numbers.map((row) => String(row.id)),
    );
  }
  const total = presentIds.length;
  const page = clampPage(pageInput, total, pageSize);
  const pageIds = presentIds.slice(pageOffset(page, pageSize), pageOffset(page, pageSize) + pageSize);
  if (pageIds.length === 0) {
    return pageResult([], total, page, pageSize);
  }
  const locationIds = [
    ...new Set(pageIds.map((id) => String(byItem.get(id)?.locationId))),
  ];
  const detailed = await queryRows<RowDataPacket>(
    `SELECT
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
        l.archived AS locationArchived
     FROM items i
     INNER JOIN locations l ON l.id IN (${placeholders(locationIds.length)})
     WHERE i.id IN (${placeholders(pageIds.length)})`,
    [...locationIds, ...pageIds],
  );
  const holders = await holdersForItems(pageIds);
  const byId = new Map(detailed.map((row) => [`${row.itemId}:${row.locationId}`, row]));
  const pageRows = pageIds.flatMap((itemId) => {
    const stock = byItem.get(itemId);
    if (!stock) return [];
    const row = byId.get(`${itemId}:${stock.locationId}`);
    if (!row) return [];
    return [
      toLocationBalance(
        { ...row, quantity: stock.quantity } as RowDataPacket,
        holders.get(itemId),
      ),
    ];
  });
  pageRows.sort((a, b) => a.inventoryNumber.localeCompare(b.inventoryNumber));
  return pageResult(pageRows, total, page, pageSize);
}

function locationBalanceSqlForItems(itemCount: number): string {
  return `
    SELECT item_id AS itemId, location_id AS locationId, SUM(delta) AS quantity
    FROM (
      SELECT item_id, to_location_id AS location_id, SUM(quantity) AS delta
      FROM movements
      WHERE item_id IN (${placeholders(itemCount)})
        AND to_location_id IS NOT NULL
        AND effective_at <= ?
      GROUP BY item_id, to_location_id
      UNION ALL
      SELECT item_id, from_location_id AS location_id, -SUM(quantity) AS delta
      FROM movements
      WHERE item_id IN (${placeholders(itemCount)})
        AND from_location_id IS NOT NULL
        AND effective_at <= ?
      GROUP BY item_id, from_location_id
    ) deltas
    GROUP BY item_id, location_id
    HAVING SUM(delta) > 0
  `;
}
