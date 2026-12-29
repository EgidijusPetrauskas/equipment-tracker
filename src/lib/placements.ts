import "server-only";

import { sql } from "drizzle-orm";
import type { RowDataPacket } from "mysql2";
import { getPool } from "@/db";
import { LITHUANIAN_COLLATION } from "@/db/collation";
import type { Transaction } from "@/db/lock";
import {
  clampPage,
  likeNeedle,
  pageCountFor,
  pageOffset,
  RECORD_PAGE_SIZE,
  type PageResult,
} from "@/lib/paging";
import { replayRepairs, type RepairEvent } from "@/lib/repairs";
import type { MovementType, PlacementStatus, Subject } from "@/lib/subjects";
import {
  resolveAsOfInstant,
  resolvePeriodEnd,
  resolvePeriodStart,
} from "@/lib/timezone";

/**
 * Server-only reads shared by the lists, detail pages, move flow, reports and Excel.
 *
 * A subject is where its last movement took it. "Last" means effective time, then recorded
 * time, then id, up to the chosen moment. A chosen day means the end of that day in APP_TIMEZONE.
 */

export type LocationKind = "warehouse" | "site";

/** Calendar day `YYYY-MM-DD` in APP_TIMEZONE, or an exact instant. */
export type DateInput = Date | string;

export type PlacedRow = {
  subject: Subject;
  id: string;
  name: string;
  /** Equipment only. */
  inventoryNumber: string | null;
  serialNumber: string | null;
  purchaseValue: string | null;
  /** Employees only. */
  phone: string | null;
  archived: boolean;
  status: PlacementStatus;
  locationId: string | null;
  locationName: string | null;
  locationKind: LocationKind | null;
  /** Who has the equipment. Always empty for employees and for anything in the warehouse. */
  holderId: string | null;
  holderName: string | null;
  /** The last movement that changed where it is. Repair records do not count. */
  lastMovedAt: Date | null;
  /** Equipment only. */
  inRepair: boolean;
  repairSince: Date | null;
};

export type PlacementFilters = {
  ids?: string[];
  search?: string;
  archived?: boolean;
  /** A location id, or "none" for everything that is not at a location. */
  place?: string;
  placedOnly?: boolean;
  holderId?: string;
  asOf?: DateInput;
};

export type MovementRow = {
  id: string;
  type: MovementType;
  subject: Subject;
  subjectId: string;
  subjectName: string;
  inventoryNumber: string | null;
  fromLocationId: string | null;
  fromLocationName: string | null;
  toLocationId: string | null;
  toLocationName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  recordedByName: string | null;
  correctsMovementId: string | null;
  note: string | null;
};

export type MovementFilters = {
  from?: DateInput;
  to?: DateInput;
  search?: string;
  locationId?: string;
  /** The employee moved, or received the equipment. */
  employeeId?: string;
};

export type MovementCursor = {
  effectiveAt: Date;
  recordedAt: Date;
  id: string;
};

export type PastHolding = {
  itemId: string;
  inventoryNumber: string;
  name: string;
  from: Date;
  until: Date;
};

type SqlValue = string | number | Date | null;

type SubjectSource = {
  table: string;
  movementColumn: string;
  columns: string;
  search: string;
  order: string;
};

const SOURCES: Record<Subject, SubjectSource> = {
  equipment: {
    table: "items",
    movementColumn: "item_id",
    columns: `s.inventory_number AS inventoryNumber, s.serial_number AS serialNumber,
      s.purchase_value AS purchaseValue, NULL AS phone`,
    search: "CONCAT(s.inventory_number, ' ', s.name, ' ', COALESCE(s.serial_number, ''))",
    order: "s.inventory_number ASC, s.id ASC",
  },
  employee: {
    table: "employees",
    movementColumn: "moved_employee_id",
    columns: `NULL AS inventoryNumber, NULL AS serialNumber, NULL AS purchaseValue,
      s.phone AS phone`,
    search: "CONCAT(s.name, ' ', COALESCE(s.phone, ''))",
    order: `s.name COLLATE ${LITHUANIAN_COLLATION} ASC, s.id ASC`,
  },
};

/** Runs a read. Pass one from `readInside` to read within a transaction. */
export type Reader = (sql: string, params: SqlValue[]) => Promise<RowDataPacket[]>;

const queryRows: Reader = async (sql, params) => {
  const [rows] = await getPool().query<RowDataPacket[]>(sql, params);
  return rows;
};

export function readInside(tx: Transaction): Reader {
  return async (query, params) => {
    const chunks = query
      .split("?")
      .flatMap((part, index) =>
        index < params.length ? [sql.raw(part), sql`${params[index]}`] : [sql.raw(part)],
      );
    const result = (await tx.execute(sql.join(chunks))) as unknown as [RowDataPacket[]];
    return result[0];
  };
}

function placeholders(count: number): string {
  return Array.from({ length: count }, () => "?").join(", ");
}

/** Reads inside a transaction return UTC times as text. */
function asDate(value: unknown): Date | null {
  if (value == null || value instanceof Date) return value ?? null;
  return new Date(`${String(value).replace(" ", "T")}Z`);
}

function asText(value: unknown): string | null {
  return value == null ? null : String(value);
}

function pageResult<T>(
  rows: T[],
  total: number,
  page: number,
  pageSize: number,
): PageResult<T> {
  return { rows, total, page, pageSize, pageCount: pageCountFor(total, pageSize) };
}

/** `original` is set when a correction was itself corrected, so a restored write-off reads as written off. */
function placementFrom(subject: Subject, asOf: Date, params: SqlValue[]): string {
  const { table, movementColumn } = SOURCES[subject];
  params.push(asOf);
  return `
    FROM ${table} s
    LEFT JOIN movements m ON m.id = (
      SELECT latest.id FROM movements latest
      WHERE latest.${movementColumn} = s.id AND latest.effective_at <= ?
      ORDER BY latest.effective_at DESC, latest.recorded_at DESC, latest.id DESC
      LIMIT 1
    )
    LEFT JOIN locations l ON l.id = m.to_location_id
    LEFT JOIN employees h ON h.id = m.employee_id AND l.kind = 'site'
    LEFT JOIN movements correction ON correction.id = m.corrects_movement_id
    LEFT JOIN movements original ON original.id = correction.corrects_movement_id
  `;
}

function placementWhere(
  subject: Subject,
  filters: PlacementFilters,
  params: SqlValue[],
): string {
  const clauses: string[] = [];
  if (filters.ids) {
    if (filters.ids.length === 0) return "WHERE 1 = 0";
    clauses.push(`s.id IN (${placeholders(filters.ids.length)})`);
    params.push(...filters.ids);
  }
  if (filters.archived !== undefined) {
    clauses.push("s.archived = ?");
    params.push(filters.archived ? 1 : 0);
  }
  const search = filters.search?.trim();
  if (search) {
    clauses.push(`LOWER(${SOURCES[subject].search}) LIKE ? ESCAPE '\\\\'`);
    params.push(likeNeedle(search));
  }
  if (filters.place === "none") {
    clauses.push("m.to_location_id IS NULL");
  } else if (filters.place) {
    clauses.push("m.to_location_id = ?");
    params.push(filters.place);
  }
  if (filters.placedOnly) clauses.push("m.to_location_id IS NOT NULL");
  if (filters.holderId) {
    clauses.push("h.id = ? AND s.id IN (SELECT item_id FROM movements WHERE employee_id = ?)");
    params.push(filters.holderId, filters.holderId);
  }
  return clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
}

function toPlacedRow(subject: Subject, row: RowDataPacket): PlacedRow {
  const status: PlacementStatus = row.locationId
    ? "placed"
    : row.lastType === "use" || row.originalType === "use"
      ? "ended"
      : "unset";
  return {
    subject,
    id: String(row.id),
    name: String(row.name),
    inventoryNumber: asText(row.inventoryNumber),
    serialNumber: asText(row.serialNumber),
    purchaseValue: asText(row.purchaseValue),
    phone: asText(row.phone),
    archived: Boolean(row.archived),
    status,
    locationId: asText(row.locationId),
    locationName: asText(row.locationName),
    locationKind: (row.locationKind as LocationKind | null) ?? null,
    holderId: asText(row.holderId),
    holderName: asText(row.holderName),
    lastMovedAt: asDate(row.lastMovedAt),
    inRepair: false,
    repairSince: null,
  };
}

export async function listPlacements(
  subject: Subject,
  filters: PlacementFilters = {},
  window?: { limit: number; offset: number },
  read: Reader = queryRows,
): Promise<PlacedRow[]> {
  const asOf = filters.asOf ? resolveAsOfInstant(filters.asOf) : new Date();
  const params: SqlValue[] = [];
  const from = placementFrom(subject, asOf, params);
  const where = placementWhere(subject, filters, params);
  if (window) params.push(window.limit, window.offset);
  const rows = await read(
    `SELECT s.id AS id, s.name AS name, s.archived AS archived, ${SOURCES[subject].columns},
       m.type AS lastType, original.type AS originalType,
       m.effective_at AS lastMovedAt,
       l.id AS locationId, l.name AS locationName, l.kind AS locationKind,
       h.id AS holderId, h.name AS holderName
     ${from} ${where}
     ORDER BY ${SOURCES[subject].order}
     ${window ? "LIMIT ? OFFSET ?" : ""}`,
    params,
  );
  const placed = rows.map((row) => toPlacedRow(subject, row));
  if (subject === "equipment" && placed.length > 0) {
    await addRepairState(placed, asOf, read);
  }
  return placed;
}

/** Repair state and the last real move, from each item's repair records and its last non-repair movement. */
async function addRepairState(rows: PlacedRow[], asOf: Date, read: Reader) {
  const itemIds = rows.map((row) => row.id);
  const repairRows = await read(
    `SELECT id, item_id AS itemId, type, corrects_movement_id AS correctsMovementId,
       from_location_id AS fromLocationId, to_location_id AS toLocationId,
       employee_id AS employeeId, effective_at AS effectiveAt, recorded_at AS recordedAt
     FROM movements
     WHERE item_id IN (${placeholders(itemIds.length)}) AND effective_at <= ?
       AND (type IN ('repair', 'repair_done') OR corrects_movement_id IS NOT NULL)`,
    [...itemIds, asOf],
  );
  const movedRows = await read(
    `SELECT m.item_id AS itemId, MAX(m.effective_at) AS movedAt
     FROM movements m
     LEFT JOIN movements c ON c.id = m.corrects_movement_id
     WHERE m.item_id IN (${placeholders(itemIds.length)}) AND m.effective_at <= ?
       AND m.type NOT IN ('repair', 'repair_done')
       AND (c.id IS NULL OR c.type NOT IN ('repair', 'repair_done'))
     GROUP BY m.item_id`,
    [...itemIds, asOf],
  );
  const eventsByItem = new Map<string, RepairEvent[]>();
  for (const row of repairRows) {
    const list = eventsByItem.get(String(row.itemId)) ?? [];
    list.push({
      id: String(row.id),
      type: String(row.type),
      correctsMovementId: asText(row.correctsMovementId),
      fromLocationId: asText(row.fromLocationId),
      toLocationId: asText(row.toLocationId),
      employeeId: asText(row.employeeId),
      effectiveAt: asDate(row.effectiveAt)!,
      recordedAt: asDate(row.recordedAt)!,
    });
    eventsByItem.set(String(row.itemId), list);
  }
  const movedAt = new Map(movedRows.map((row) => [String(row.itemId), asDate(row.movedAt)]));
  for (const row of rows) {
    const repair = replayRepairs(eventsByItem.get(row.id) ?? []);
    row.inRepair = repair.inRepair && row.status === "placed";
    row.repairSince = row.inRepair ? repair.since : null;
    if (movedAt.has(row.id)) row.lastMovedAt = movedAt.get(row.id) ?? row.lastMovedAt;
  }
}

export async function countPlacements(
  subject: Subject,
  filters: PlacementFilters = {},
  read: Reader = queryRows,
): Promise<number> {
  const asOf = filters.asOf ? resolveAsOfInstant(filters.asOf) : new Date();
  const params: SqlValue[] = [];
  const from = placementFrom(subject, asOf, params);
  const where = placementWhere(subject, filters, params);
  const rows = await read(`SELECT COUNT(*) AS total ${from} ${where}`, params);
  return Number(rows[0]?.total ?? 0);
}

export async function pagePlacements(
  subject: Subject,
  filters: PlacementFilters = {},
  pageInput = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<PlacedRow>> {
  const total = await countPlacements(subject, filters);
  const page = clampPage(pageInput, total, pageSize);
  const rows = await listPlacements(subject, filters, {
    limit: pageSize,
    offset: pageOffset(page, pageSize),
  });
  return pageResult(rows, total, page, pageSize);
}

export async function getPlacement(
  subject: Subject,
  id: string,
): Promise<PlacedRow | null> {
  const [row] = await listPlacements(subject, { ids: [id] });
  return row ?? null;
}

const MOVEMENT_SELECT = `
  SELECT
    m.id AS id,
    m.type AS type,
    m.item_id AS itemId,
    m.moved_employee_id AS movedEmployeeId,
    COALESCE(i.name, moved.name) AS subjectName,
    i.inventory_number AS inventoryNumber,
    m.from_location_id AS fromLocationId,
    fl.name AS fromLocationName,
    m.to_location_id AS toLocationId,
    tl.name AS toLocationName,
    m.employee_id AS employeeId,
    e.name AS employeeName,
    m.effective_at AS effectiveAt,
    m.recorded_at AS recordedAt,
    u.name AS recordedByName,
    m.corrects_movement_id AS correctsMovementId,
    m.note AS note
`;

const SUBJECT_JOINS = `
  LEFT JOIN items i ON i.id = m.item_id
  LEFT JOIN employees moved ON moved.id = m.moved_employee_id
`;

const NAME_JOINS = `
  ${SUBJECT_JOINS}
  LEFT JOIN locations fl ON fl.id = m.from_location_id
  LEFT JOIN locations tl ON tl.id = m.to_location_id
  LEFT JOIN employees e ON e.id = m.employee_id
  LEFT JOIN \`user\` u ON u.id = m.recorded_by
`;

const OLDEST_FIRST = "ORDER BY m.effective_at ASC, m.recorded_at ASC, m.id ASC";
const NEWEST_FIRST = "ORDER BY m.effective_at DESC, m.recorded_at DESC, m.id DESC";

type MovementQuery = {
  clauses?: string[];
  params?: SqlValue[];
  order: string;
  limit?: number;
  offset?: number;
  /** Needed when a clause uses names from `SUBJECT_JOINS`. */
  joins?: string;
};

/**
 * Picks the movements first and looks up names only for those. In one flat query, MySQL 8
 * reads a very small users or sites table in a way that loses the index order, and then
 * it joins and sorts every movement of the period for each page.
 */
async function readMovements(query: MovementQuery): Promise<MovementRow[]> {
  const where = query.clauses?.length ? `WHERE ${query.clauses.join(" AND ")}` : "";
  const params = [...(query.params ?? [])];
  if (query.limit !== undefined) params.push(query.limit, query.offset ?? 0);
  const rows = await queryRows(
    `${MOVEMENT_SELECT}
     FROM (
       SELECT m.id FROM movements m ${query.joins ?? ""} ${where}
       ${query.order} ${query.limit === undefined ? "" : "LIMIT ? OFFSET ?"}
     ) picked
     INNER JOIN movements m ON m.id = picked.id
     ${NAME_JOINS}
     ${query.order}`,
    params,
  );
  return rows.map(toMovementRow);
}

function searchJoins(filters: MovementFilters): string {
  return filters.search?.trim() ? SUBJECT_JOINS : "";
}

function toMovementRow(row: RowDataPacket): MovementRow {
  return {
    id: String(row.id),
    type: row.type as MovementType,
    subject: row.itemId ? "equipment" : "employee",
    subjectId: String(row.itemId ?? row.movedEmployeeId),
    subjectName: String(row.subjectName ?? ""),
    inventoryNumber: asText(row.inventoryNumber),
    fromLocationId: asText(row.fromLocationId),
    fromLocationName: asText(row.fromLocationName),
    toLocationId: asText(row.toLocationId),
    toLocationName: asText(row.toLocationName),
    employeeId: asText(row.employeeId),
    employeeName: asText(row.employeeName),
    effectiveAt: row.effectiveAt as Date,
    recordedAt: row.recordedAt as Date,
    recordedByName: asText(row.recordedByName),
    correctsMovementId: asText(row.correctsMovementId),
    note: asText(row.note),
  };
}

function movementWhere(filters: MovementFilters, params: SqlValue[]): string[] {
  const clauses: string[] = [];
  if (filters.from) {
    clauses.push("m.effective_at >= ?");
    params.push(resolvePeriodStart(filters.from));
  }
  if (filters.to) {
    clauses.push("m.effective_at <= ?");
    params.push(resolvePeriodEnd(filters.to));
  }
  if (filters.locationId) {
    clauses.push("(m.from_location_id = ? OR m.to_location_id = ?)");
    params.push(filters.locationId, filters.locationId);
  }
  if (filters.employeeId) {
    clauses.push("(m.employee_id = ? OR m.moved_employee_id = ?)");
    params.push(filters.employeeId, filters.employeeId);
  }
  const search = filters.search?.trim();
  if (search) {
    clauses.push(
      `LOWER(CONCAT_WS(' ', i.inventory_number, i.name, i.serial_number, moved.name, moved.phone)) LIKE ? ESCAPE '\\\\'`,
    );
    params.push(likeNeedle(search));
  }
  return clauses;
}

/** Oldest first. Pass the last row as the cursor to read the next page of a long export. */
export async function listMovements(
  filters: MovementFilters = {},
  page?: { limit: number; offset?: number; cursor?: MovementCursor },
): Promise<MovementRow[]> {
  const params: SqlValue[] = [];
  const clauses = movementWhere(filters, params);
  if (page?.cursor) {
    const { effectiveAt, recordedAt, id } = page.cursor;
    // The plain lower bound lets both databases start reading the index at the cursor.
    clauses.push(`m.effective_at >= ? AND (
      m.effective_at > ?
      OR (m.effective_at = ? AND m.recorded_at > ?)
      OR (m.effective_at = ? AND m.recorded_at = ? AND m.id > ?)
    )`);
    params.push(effectiveAt, effectiveAt, effectiveAt, recordedAt, effectiveAt, recordedAt, id);
  }
  return readMovements({
    clauses,
    params,
    order: OLDEST_FIRST,
    limit: page?.limit,
    offset: page?.offset,
    joins: searchJoins(filters),
  });
}

export async function countMovements(filters: MovementFilters = {}): Promise<number> {
  const params: SqlValue[] = [];
  const clauses = movementWhere(filters, params);
  const where = clauses.length > 0 ? `WHERE ${clauses.join(" AND ")}` : "";
  const rows = await queryRows(
    `SELECT COUNT(*) AS total FROM movements m ${searchJoins(filters)} ${where}`,
    params,
  );
  return Number(rows[0]?.total ?? 0);
}

export async function listRecentMovements(limit: number): Promise<MovementRow[]> {
  return readMovements({ order: NEWEST_FIRST, limit });
}

async function loadCorrectionChains(originalIds: string[]): Promise<MovementRow[]> {
  const corrections: MovementRow[] = [];
  let frontier = originalIds;
  while (frontier.length > 0) {
    const found = await readMovements({
      clauses: [`m.corrects_movement_id IN (${placeholders(frontier.length)})`],
      params: frontier,
      order: OLDEST_FIRST,
    });
    corrections.push(...found);
    frontier = found.map((row) => row.id);
  }
  return corrections;
}

/** Newest first. Each page holds whole movements, each with all its corrections. */
export async function pageSubjectHistory(
  subject: Subject,
  id: string,
  pageInput = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<MovementRow>> {
  const where = `m.${SOURCES[subject].movementColumn} = ? AND m.type <> 'correction'`;
  const countRows = await queryRows(
    `SELECT COUNT(*) AS total FROM movements m WHERE ${where}`,
    [id],
  );
  const total = Number(countRows[0]?.total ?? 0);
  const page = clampPage(pageInput, total, pageSize);
  const originals = await readMovements({
    clauses: [where],
    params: [id],
    order: NEWEST_FIRST,
    limit: pageSize,
    offset: pageOffset(page, pageSize),
  });
  const corrections = await loadCorrectionChains(originals.map((row) => row.id));
  return pageResult([...originals, ...corrections], total, page, pageSize);
}

/**
 * Equipment an employee had before but not now, newest first.
 * Moves between sites with the same employee count as one period, and a corrected
 * handover leaves no period because it ends the moment it starts.
 */
export async function pagePastHoldings(
  employeeId: string,
  pageInput = 1,
  pageSize = RECORD_PAGE_SIZE,
): Promise<PageResult<PastHolding>> {
  const rows = await queryRows(
    `SELECT held.itemId AS itemId, held.startedAt AS startedAt, held.endedAt AS endedAt,
       i.inventory_number AS inventoryNumber, i.name AS name
     FROM (
       SELECT m.item_id AS itemId, m.employee_id AS employeeId, m.to_location_id AS locationId,
         m.effective_at AS startedAt,
         LEAD(m.effective_at) OVER (
           PARTITION BY m.item_id ORDER BY m.effective_at, m.recorded_at, m.id
         ) AS endedAt
       FROM movements m
       WHERE m.item_id IN (SELECT item_id FROM movements WHERE employee_id = ?)
     ) held
     INNER JOIN items i ON i.id = held.itemId
     INNER JOIN locations l ON l.id = held.locationId AND l.kind = 'site'
     WHERE held.employeeId = ? AND (held.endedAt IS NULL OR held.endedAt > held.startedAt)
     ORDER BY held.itemId, held.startedAt`,
    [employeeId, employeeId],
  );

  type Period = Omit<PastHolding, "until"> & { until: Date | null };
  const periods: Period[] = [];
  for (const row of rows) {
    const itemId = String(row.itemId);
    const from = row.startedAt as Date;
    const until = row.endedAt as Date | null;
    const previous = periods[periods.length - 1];
    if (previous?.itemId === itemId && previous.until?.getTime() === from.getTime()) {
      previous.until = until;
      continue;
    }
    periods.push({
      itemId,
      inventoryNumber: String(row.inventoryNumber),
      name: String(row.name),
      from,
      until,
    });
  }

  const past = periods
    .filter((period): period is PastHolding => period.until !== null)
    .sort((a, b) => b.until.getTime() - a.until.getTime());
  const page = clampPage(pageInput, past.length, pageSize);
  const start = pageOffset(page, pageSize);
  return pageResult(past.slice(start, start + pageSize), past.length, page, pageSize);
}
