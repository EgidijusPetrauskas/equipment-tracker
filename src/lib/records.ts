import "server-only";

import { and, asc, eq, sql } from "drizzle-orm";
import { formatDateTimeLocal, zonedDateTimeToUtc } from "@/app/move/datetime";
import { db } from "@/db";
import { lockLocationForUpdate, lockSubjectForUpdate, type Transaction } from "@/db/lock";
import { inLithuanianOrder } from "@/db/collation";
import { employees, items, locations } from "@/db/schema";
import {
  LocalizedError,
  type ErrorParams,
  type ErrorReason,
  type FieldName,
} from "@/i18n/errors";
import { logActivity } from "@/lib/activity";
import { getAppTimezone } from "@/lib/env";
import { correct, recordMovementIn } from "@/lib/movements";
import {
  clampPage,
  likeNeedle,
  pageCountFor,
  pageOffset,
  RECORD_PAGE_SIZE,
  type PageResult,
} from "@/lib/paging";
import {
  countPlacements,
  getPlacement,
  listPlacements,
  pagePastHoldings,
  pagePlacements,
  pageSubjectHistory,
  readInside,
  type LocationKind,
  type MovementRow,
  type PastHolding,
  type PlacedRow,
} from "@/lib/placements";
import type { Subject } from "@/lib/subjects";
import { isCalendarDay } from "@/lib/timezone";

export class RecordError extends LocalizedError {
  readonly code: "invalid_input" | "not_found" | "conflict" | "archive_blocked";

  constructor(code: RecordError["code"], reason: ErrorReason, params?: ErrorParams) {
    super(reason, params);
    this.name = "RecordError";
    this.code = code;
  }
}

export type SiteRow = {
  id: string;
  kind: LocationKind;
  name: string;
  address: string | null;
  archived: boolean;
};

export type PlaceOption = { id: string; name: string; kind: LocationKind };

export type SubjectDetail = {
  row: PlacedRow;
  history: PageResult<MovementRow>;
  /** Employees only. */
  holdings: PageResult<PlacedRow> | null;
  pastHoldings: PageResult<PastHolding> | null;
};

export type SiteDetail = {
  site: SiteRow;
  equipment: PageResult<PlacedRow>;
  employees: PageResult<PlacedRow>;
};

export type PlacementInput = {
  toLocationId: string;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type EquipmentFields = {
  inventoryNumber: string;
  name: string;
  serialNumber?: string | null;
  purchaseValue?: string | null;
};

export type EmployeeFields = {
  name: string;
  phone?: string | null;
};

const NAME_MAX = 255;
const INVENTORY_MAX = 64;
const SERIAL_MAX = 128;
const ADDRESS_MAX = 500;
const PHONE_MAX = 64;
const NOTE_MAX = 2000;
const NAMED_ITEMS = 5;

const ENTITY_TYPES: Record<Subject, string> = { equipment: "item", employee: "employee" };

function requiredText(value: unknown, field: FieldName, max: number): string {
  const trimmed = optionalText(value, field, max);
  if (!trimmed) throw new RecordError("invalid_input", "fieldRequired", { field });
  return trimmed;
}

function optionalText(value: unknown, field: FieldName, max: number): string | null {
  if (value == null) return null;
  if (typeof value !== "string") {
    throw new RecordError("invalid_input", "fieldNotText", { field });
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) {
    throw new RecordError("invalid_input", "fieldTooLong", { field, max });
  }
  return trimmed;
}

export function parsePurchaseValue(value: unknown): string | null {
  if (value == null) return null;
  const raw = String(value).trim().replace(",", ".");
  if (!raw) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new RecordError("invalid_input", "purchaseValueFormat");
  }
  const amount = Number(raw);
  if (amount > 9_999_999_999.99) {
    throw new RecordError("invalid_input", "purchaseValueTooLarge");
  }
  return amount.toFixed(2);
}

/** Parse a datetime-local value as a wall clock in APP_TIMEZONE. */
export function parseAppDateTimeLocal(
  value: string | null | undefined,
  timeZone = getAppTimezone(),
): Date | undefined {
  const trimmed = value?.trim();
  if (!trimmed) return undefined;
  const [, hour, minute] = /T(\d{2}):(\d{2})$/.exec(trimmed) ?? [];
  if (!isCalendarDay(trimmed.slice(0, 10)) || !hour || Number(hour) > 23 || Number(minute) > 59) {
    throw new RecordError("invalid_input", "dateTimeInvalid");
  }
  return zonedDateTimeToUtc(trimmed, timeZone);
}

export function toDateTimeLocalValue(
  instant = new Date(),
  timeZone = getAppTimezone(),
): string {
  return formatDateTimeLocal(instant, timeZone);
}

function readEquipmentFields(input: EquipmentFields) {
  return {
    inventoryNumber: requiredText(input.inventoryNumber, "inventoryNumber", INVENTORY_MAX),
    name: requiredText(input.name, "name", NAME_MAX),
    serialNumber: optionalText(input.serialNumber, "serialNumber", SERIAL_MAX),
    purchaseValue: parsePurchaseValue(input.purchaseValue),
  };
}

function readEmployeeFields(input: EmployeeFields) {
  return {
    name: requiredText(input.name, "employeeName", NAME_MAX),
    phone: optionalText(input.phone, "phone", PHONE_MAX),
  };
}

function rethrowDuplicate(error: unknown): never {
  for (let current = error; current instanceof Error; current = current.cause) {
    if (current.message.includes("items_inventory_number_uidx")) {
      throw new RecordError("conflict", "inventoryNumberTaken");
    }
    if (current.message.includes("locations_name_uidx")) {
      throw new RecordError("conflict", "siteNameTaken");
    }
  }
  throw error;
}

function subjectNotFound(subject: Subject): RecordError {
  return new RecordError(
    "not_found",
    subject === "equipment" ? "equipmentNotFound" : "employeeNotFound",
  );
}

async function requireSubject(subject: Subject, id: string): Promise<PlacedRow> {
  const row = await getPlacement(subject, id);
  if (!row) throw subjectNotFound(subject);
  return row;
}

async function logSubject(
  tx: Transaction,
  actorUserId: string,
  subject: Subject,
  verb: "create" | "update" | "archive" | "restore",
  id: string,
  details: Record<string, string>,
) {
  await logActivity(tx, {
    actorUserId,
    action: `${subject}.${verb}`,
    entityType: ENTITY_TYPES[subject],
    entityId: id,
    details,
  });
}

function activityDetails(row: {
  name: string;
  inventoryNumber?: string | null;
}): Record<string, string> {
  return row.inventoryNumber
    ? { inventoryNumber: row.inventoryNumber, name: row.name }
    : { name: row.name };
}

export async function getSubjectDetail(
  subject: Subject,
  id: string,
  pages: { history?: number; holdings?: number; past?: number } = {},
): Promise<SubjectDetail | null> {
  const row = await getPlacement(subject, id);
  if (!row) return null;
  const [history, holdings, pastHoldings] = await Promise.all([
    pageSubjectHistory(subject, id, pages.history),
    subject === "employee"
      ? pagePlacements("equipment", { holderId: id }, pages.holdings)
      : null,
    subject === "employee" ? pagePastHoldings(id, pages.past) : null,
  ]);
  return { row, history, holdings, pastHoldings };
}

/** The record and its first place are saved together, or not at all. */
async function createSubject(
  actorUserId: string,
  subject: Subject,
  id: string,
  placement: PlacementInput,
  insert: (tx: Transaction, now: Date) => Promise<Record<string, string>>,
): Promise<string> {
  try {
    await db.transaction(async (tx) => {
      const details = await insert(tx, new Date());
      await logSubject(tx, actorUserId, subject, "create", id, details);
      await recordMovementIn(tx, actorUserId, {
        subject,
        subjectId: id,
        type: "receive",
        toLocationId: placement.toLocationId,
        employeeId: placement.employeeId,
        effectiveAt: placement.effectiveAt,
        note: optionalText(placement.note, "note", NOTE_MAX),
      });
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
  return id;
}

export async function createEquipment(
  actorUserId: string,
  input: EquipmentFields & { placement: PlacementInput },
): Promise<string> {
  const fields = readEquipmentFields(input);
  const id = crypto.randomUUID();
  return createSubject(actorUserId, "equipment", id, input.placement, async (tx, now) => {
    await tx
      .insert(items)
      .values({ id, ...fields, archived: false, createdAt: now, updatedAt: now });
    return activityDetails(fields);
  });
}

export async function createEmployee(
  actorUserId: string,
  input: EmployeeFields & { placement: PlacementInput },
): Promise<string> {
  const fields = readEmployeeFields(input);
  const id = crypto.randomUUID();
  return createSubject(actorUserId, "employee", id, input.placement, async (tx, now) => {
    await tx
      .insert(employees)
      .values({ id, ...fields, archived: false, createdAt: now, updatedAt: now });
    return activityDetails(fields);
  });
}

export async function updateEquipment(
  actorUserId: string,
  itemId: string,
  input: EquipmentFields,
): Promise<void> {
  const row = await requireSubject("equipment", itemId);
  if (row.archived) {
    throw new RecordError("archive_blocked", "restoreEquipmentFirst");
  }
  const fields = readEquipmentFields(input);
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(items)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(items.id, itemId));
      await logSubject(tx, actorUserId, "equipment", "update", itemId, activityDetails(fields));
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
}

export async function updateEmployee(
  actorUserId: string,
  employeeId: string,
  input: EmployeeFields,
): Promise<void> {
  const row = await requireSubject("employee", employeeId);
  if (row.archived) {
    throw new RecordError("archive_blocked", "restoreEmployeeFirst");
  }
  const fields = readEmployeeFields(input);
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ ...fields, updatedAt: new Date() })
      .where(eq(employees.id, employeeId));
    await logSubject(tx, actorUserId, "employee", "update", employeeId, activityDetails(fields));
  });
}

/** Forms record whole minutes, so leave time rounded down unless that would come before the last move. */
function leavingTime(lastMovedAt: Date | null, now = new Date()): Date {
  const minute = new Date(Math.floor(now.getTime() / 60_000) * 60_000);
  return lastMovedAt && lastMovedAt > minute ? now : minute;
}

/**
 * Equipment is archived from the warehouse, and not while it is in repair.
 * An employee must have no equipment,
 * and archiving them records that they left their site.
 */
export async function archiveSubject(
  actorUserId: string,
  subject: Subject,
  id: string,
): Promise<void> {
  await db.transaction(async (tx) => {
    await lockSubjectForUpdate(tx, subject, id);
    const read = readInside(tx);
    const [row] = await listPlacements(subject, { ids: [id] }, undefined, read);
    if (!row) throw subjectNotFound(subject);
    if (row.archived) throw new RecordError("conflict", "alreadyArchived");

    if (subject === "equipment" && row.inRepair) {
      throw new RecordError("archive_blocked", "equipmentInRepair", { name: row.name });
    }
    if (subject === "equipment" && row.locationName && row.locationKind !== "warehouse") {
      throw new RecordError("archive_blocked", "equipmentStillPlaced", {
        name: row.name,
        place: row.locationName,
      });
    }
    if (subject === "employee") {
      const held = await listPlacements("equipment", { holderId: id }, undefined, read);
      if (held.length > 0) {
        const named = held
          .slice(0, NAMED_ITEMS)
          .map((item) => `${item.inventoryNumber} ${item.name}`);
        const more = held.length - named.length;
        throw new RecordError(
          "archive_blocked",
          more > 0 ? "employeeHasMoreEquipment" : "employeeHasEquipment",
          { name: row.name, items: named.join(", "), more },
        );
      }
      if (row.locationId) {
        await recordMovementIn(tx, actorUserId, {
          subject,
          subjectId: id,
          type: "use",
          fromLocationId: row.locationId,
          effectiveAt: leavingTime(row.lastMovedAt),
        });
      }
    }

    await setArchived(tx, subject, id, true);
    await logSubject(tx, actorUserId, subject, "archive", id, activityDetails(row));
  });
}

export async function restoreSubject(
  actorUserId: string,
  subject: Subject,
  id: string,
): Promise<void> {
  const row = await requireSubject(subject, id);
  if (!row.archived) throw new RecordError("conflict", "alreadyActive");
  await db.transaction(async (tx) => {
    await setArchived(tx, subject, id, false);
    await logSubject(tx, actorUserId, subject, "restore", id, activityDetails(row));
  });
}

async function setArchived(
  tx: Transaction,
  subject: Subject,
  id: string,
  archived: boolean,
) {
  const table = subject === "equipment" ? items : employees;
  await tx.update(table).set({ archived, updatedAt: new Date() }).where(eq(table.id, id));
}

const siteColumns = {
  id: locations.id,
  kind: locations.kind,
  name: locations.name,
  address: locations.address,
  archived: locations.archived,
};

const warehouseFirst = sql`case when ${locations.kind} = 'warehouse' then 0 else 1 end`;

export async function listSites(filters: {
  search?: string;
  archived?: boolean;
  page?: number;
}): Promise<PageResult<SiteRow>> {
  const search = filters.search?.trim();
  const where = and(
    eq(locations.archived, Boolean(filters.archived)),
    search
      ? sql`lower(concat(${locations.name}, ' ', coalesce(${locations.address}, ''))) like ${likeNeedle(search)} escape '\\\\'`
      : undefined,
  );
  const [counted] = await db
    .select({ total: sql<number>`count(*)` })
    .from(locations)
    .where(where);
  const total = Number(counted?.total ?? 0);
  const page = clampPage(filters.page ?? 1, total);
  const rows = await db
    .select(siteColumns)
    .from(locations)
    .where(where)
    .orderBy(warehouseFirst, asc(inLithuanianOrder(locations.name)), asc(locations.id))
    .limit(RECORD_PAGE_SIZE)
    .offset(pageOffset(page));
  return {
    rows,
    total,
    page,
    pageSize: RECORD_PAGE_SIZE,
    pageCount: pageCountFor(total),
  };
}

export async function getSite(locationId: string): Promise<SiteRow | null> {
  const [row] = await db
    .select(siteColumns)
    .from(locations)
    .where(eq(locations.id, locationId))
    .limit(1);
  return row ?? null;
}

export async function getSiteDetail(
  locationId: string,
  pages: { equipment?: number; employees?: number } = {},
): Promise<SiteDetail | null> {
  const site = await getSite(locationId);
  if (!site) return null;
  const [equipment, people] = await Promise.all([
    pagePlacements("equipment", { place: locationId }, pages.equipment),
    pagePlacements("employee", { place: locationId }, pages.employees),
  ]);
  return { site, equipment, employees: people };
}

/** The warehouse first, then active sites by name. */
export async function listPlaceOptions(): Promise<PlaceOption[]> {
  return db
    .select({ id: locations.id, name: locations.name, kind: locations.kind })
    .from(locations)
    .where(eq(locations.archived, false))
    .orderBy(warehouseFirst, asc(inLithuanianOrder(locations.name)));
}

async function requireSite(locationId: string): Promise<SiteRow> {
  const site = await getSite(locationId);
  if (!site) throw new RecordError("not_found", "siteNotFound");
  return site;
}

async function logSite(
  tx: Transaction,
  actorUserId: string,
  verb: "create" | "update" | "archive" | "restore",
  id: string,
  name: string,
) {
  await logActivity(tx, {
    actorUserId,
    action: `site.${verb}`,
    entityType: "location",
    entityId: id,
    details: { name },
  });
}

function readSiteFields(input: { name: string; address?: string | null }) {
  return {
    name: requiredText(input.name, "siteName", NAME_MAX),
    address: optionalText(input.address, "address", ADDRESS_MAX),
  };
}

export async function createSite(
  actorUserId: string,
  input: { name: string; address?: string | null },
): Promise<string> {
  const fields = readSiteFields(input);
  const id = crypto.randomUUID();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(locations).values({
        id,
        kind: "site",
        ...fields,
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
      await logSite(tx, actorUserId, "create", id, fields.name);
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
  return id;
}

export async function updateSite(
  actorUserId: string,
  locationId: string,
  input: { name: string; address?: string | null },
): Promise<void> {
  const site = await requireSite(locationId);
  if (site.archived) throw new RecordError("archive_blocked", "restoreSiteFirst");
  const fields = readSiteFields(input);
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(locations)
        .set({ ...fields, updatedAt: new Date() })
        .where(eq(locations.id, locationId));
      await logSite(tx, actorUserId, "update", locationId, fields.name);
    });
  } catch (error) {
    rethrowDuplicate(error);
  }
}

export async function archiveSite(actorUserId: string, locationId: string): Promise<void> {
  const site = await requireSite(locationId);
  if (site.archived) throw new RecordError("conflict", "alreadyArchived");
  if (site.kind === "warehouse") {
    throw new RecordError("archive_blocked", "warehouseNotArchivable");
  }
  await db.transaction(async (tx) => {
    await lockLocationForUpdate(tx, locationId);
    const read = readInside(tx);
    const equipment = await countPlacements("equipment", { place: locationId }, read);
    const people = await countPlacements("employee", { place: locationId }, read);
    if (equipment + people > 0) {
      const reason =
        people === 0
          ? "siteHasEquipment"
          : equipment === 0
            ? "siteHasEmployees"
            : "siteHasEquipmentAndEmployees";
      throw new RecordError("archive_blocked", reason, {
        name: site.name,
        equipment: { count: equipment, of: "items" },
        employees: { count: people, of: "employees" },
      });
    }
    await tx
      .update(locations)
      .set({ archived: true, updatedAt: new Date() })
      .where(eq(locations.id, locationId));
    await logSite(tx, actorUserId, "archive", locationId, site.name);
  });
}

export async function restoreSite(actorUserId: string, locationId: string): Promise<void> {
  const site = await requireSite(locationId);
  if (!site.archived) throw new RecordError("conflict", "alreadyActive");
  await db.transaction(async (tx) => {
    await tx
      .update(locations)
      .set({ archived: false, updatedAt: new Date() })
      .where(eq(locations.id, locationId));
    await logSite(tx, actorUserId, "restore", locationId, site.name);
  });
}

export async function correctMovement(
  actorUserId: string,
  movementId: string,
  note?: string | null,
): Promise<void> {
  await correct(
    actorUserId,
    { movementId, note },
    {
      afterSave: async (tx, record) => {
        await logActivity(tx, {
          actorUserId,
          action: "movement.correct",
          entityType: "movement",
          entityId: record.id,
          details: {
            correctsMovementId: movementId,
            itemId: record.itemId,
            movedEmployeeId: record.movedEmployeeId,
          },
        });
      },
    },
  );
}
