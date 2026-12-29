import "server-only";

import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { employees, items, locations, movements } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import {
  getCurrentLocations,
  type LocationBalance,
  type MovementHistoryRow,
} from "@/lib/balances";
import { getAppTimezone } from "@/lib/env";
import { type PageResult } from "@/lib/paging";
import {
  pageBalances,
  pageEmployeeHistory,
  pageEmployeeRows,
  pageEquipmentRows,
  pageItemHistory,
  pageSiteHistory,
  pageSiteRows,
} from "@/lib/record-pages";
import {
  correct,
  MovementError,
  receive,
} from "@/lib/movements";
import { isCalendarDay, startOfDayInAppTimezone } from "@/lib/timezone";

export class RecordError extends Error {
  readonly code:
    | "invalid_input"
    | "not_found"
    | "conflict"
    | "archive_blocked"
    | "has_history";

  constructor(
    code: RecordError["code"],
    message: string,
  ) {
    super(message);
    this.name = "RecordError";
    this.code = code;
  }
}

export type ItemKind = "individual" | "quantity";
export type LocationKind = "warehouse" | "site";

export type EquipmentListRow = {
  id: string;
  kind: ItemKind;
  inventoryNumber: string;
  name: string;
  serialNumber: string | null;
  unit: string;
  purchaseValue: string | null;
  archived: boolean;
  locations: LocationBalance[];
  totalQuantity: number;
};

export type SiteListRow = {
  id: string;
  kind: LocationKind;
  name: string;
  address: string | null;
  archived: boolean;
  itemCount: number;
  totalQuantity: number;
};

export type EmployeeListRow = {
  id: string;
  name: string;
  phone: string | null;
  archived: boolean;
  heldItemCount: number;
};

export type EquipmentRecord = {
  item: typeof items.$inferSelect;
  locations: LocationBalance[];
  hasHistory: boolean;
};

export type EquipmentDetail = EquipmentRecord & {
  history: PageResult<MovementHistoryRow>;
};

export type SiteRecord = {
  location: typeof locations.$inferSelect;
  hasHistory: boolean;
};

export type SiteDetail = SiteRecord & {
  contents: PageResult<LocationBalance>;
  history: PageResult<MovementHistoryRow>;
};

export type EmployeeRecord = {
  employee: typeof employees.$inferSelect;
  hasHistory: boolean;
};

export type EmployeeDetail = EmployeeRecord & {
  holdings: PageResult<LocationBalance>;
  history: PageResult<MovementHistoryRow>;
};

export type ReceiveFields = {
  toLocationId: string;
  quantity: number;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type CreateEquipmentInput = {
  kind: ItemKind;
  inventoryNumber: string;
  name: string;
  serialNumber?: string | null;
  unit?: string | null;
  purchaseValue?: string | null;
  receiveNow: boolean;
  receive?: ReceiveFields;
};

export type UpdateEquipmentInput = {
  inventoryNumber: string;
  name: string;
  serialNumber?: string | null;
  unit?: string | null;
  purchaseValue?: string | null;
};

const NAME_MAX = 255;
const INVENTORY_MAX = 64;
const SERIAL_MAX = 128;
const UNIT_MAX = 32;
const ADDRESS_MAX = 500;
const PHONE_MAX = 64;
const NOTE_MAX = 2000;

function newId() {
  return crypto.randomUUID();
}

function requiredText(value: unknown, label: string, max: number): string {
  if (typeof value !== "string") {
    throw new RecordError("invalid_input", `${label} is required.`);
  }
  const trimmed = value.trim();
  if (!trimmed) {
    throw new RecordError("invalid_input", `${label} is required.`);
  }
  if (trimmed.length > max) {
    throw new RecordError(
      "invalid_input",
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function optionalText(
  value: unknown,
  label: string,
  max: number,
): string | null {
  if (value == null) return null;
  if (typeof value !== "string") {
    throw new RecordError("invalid_input", `${label} must be text.`);
  }
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > max) {
    throw new RecordError(
      "invalid_input",
      `${label} must be ${max} characters or fewer.`,
    );
  }
  return trimmed;
}

function parseKind(value: unknown): ItemKind {
  if (value === "individual" || value === "quantity") return value;
  throw new RecordError(
    "invalid_input",
    "Choose whether this is one item or a quantity of stock.",
  );
}

export function parsePurchaseValue(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value !== "string" && typeof value !== "number") {
    throw new RecordError(
      "invalid_input",
      "Purchase value must be an amount in euros.",
    );
  }
  const raw = String(value).trim().replace(",", ".");
  if (!raw) return null;
  if (!/^\d+(\.\d{1,2})?$/.test(raw)) {
    throw new RecordError(
      "invalid_input",
      "Purchase value must be a euro amount with up to two decimal places.",
    );
  }
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0) {
    throw new RecordError(
      "invalid_input",
      "Purchase value cannot be negative.",
    );
  }
  if (amount > 9_999_999_999.99) {
    throw new RecordError("invalid_input", "Purchase value is too large.");
  }
  return amount.toFixed(2);
}

export function parseQuantity(value: unknown, kind: ItemKind): number {
  const quantity =
    typeof value === "number" ? value : Number(String(value ?? "").trim());
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new RecordError(
      "invalid_input",
      "Quantity must be a whole number greater than zero.",
    );
  }
  if (kind === "individual" && quantity !== 1) {
    throw new RecordError(
      "invalid_input",
      "An individual item is always received as quantity 1.",
    );
  }
  return quantity;
}

function zonedParts(instant: Date, timeZone: string) {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find((entry) => entry.type === type);
    if (!part) {
      throw new Error(`Could not read ${type} in timezone ${timeZone}.`);
    }
    return Number(part.value);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function zonedLocalToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
): Date {
  const wanted = Date.UTC(year, month - 1, day, hour, minute, 0, 0);
  let utc = wanted;
  for (let i = 0; i < 4; i += 1) {
    const shown = zonedParts(new Date(utc), timeZone);
    const shownAsUtc = Date.UTC(
      shown.year,
      shown.month - 1,
      shown.day,
      shown.hour,
      shown.minute,
      shown.second,
      0,
    );
    const delta = wanted - shownAsUtc;
    if (delta === 0) return new Date(utc);
    utc += delta;
  }
  return new Date(utc);
}

/** Parse a datetime-local value as a wall clock in APP_TIMEZONE. */
export function parseAppDateTimeLocal(
  value: unknown,
  timeZone = getAppTimezone(),
): Date | undefined {
  if (value == null) return undefined;
  if (typeof value !== "string") {
    throw new RecordError("invalid_input", "Choose a valid date and time.");
  }
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(trimmed);
  if (!match) {
    throw new RecordError("invalid_input", "Choose a valid date and time.");
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const hour = Number(match[4]);
  const minute = Number(match[5]);
  const calendar = `${match[1]}-${match[2]}-${match[3]}`;
  if (!isCalendarDay(calendar) || hour > 23 || minute > 59) {
    throw new RecordError("invalid_input", "Choose a valid date and time.");
  }
  // Touch start-of-day so an impossible local time still fails consistently.
  startOfDayInAppTimezone(calendar, timeZone);
  return zonedLocalToUtc(timeZone, year, month, day, hour, minute);
}

export function toDateTimeLocalValue(
  instant = new Date(),
  timeZone = getAppTimezone(),
): string {
  const parts = zonedParts(instant, timeZone);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${parts.year}-${pad(parts.month)}-${pad(parts.day)}T${pad(parts.hour)}:${pad(parts.minute)}`;
}

async function itemHasHistory(itemId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.itemId, itemId))
    .limit(1);
  return Boolean(row);
}

async function locationHasHistory(locationId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: movements.id })
    .from(movements)
    .where(
      sql`${movements.fromLocationId} = ${locationId} or ${movements.toLocationId} = ${locationId}`,
    )
    .limit(1);
  return Boolean(row);
}

async function employeeHasHistory(employeeId: string): Promise<boolean> {
  const [row] = await db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.employeeId, employeeId))
    .limit(1);
  return Boolean(row);
}

function totalQuantity(rows: LocationBalance[]): number {
  return rows.reduce((sum, row) => sum + row.quantity, 0);
}

export async function listEquipment(filters: {
  search?: string;
  kind?: ItemKind | "all";
  archived?: boolean;
  page?: number;
}): Promise<PageResult<EquipmentListRow>> {
  const page = await pageEquipmentRows(filters);
  const itemIds = page.rows.map((item) => item.id);
  const balances =
    itemIds.length === 0
      ? []
      : await getCurrentLocations({
          itemIds,
          includeArchivedItems: true,
          includeArchivedLocations: true,
        });
  const byItem = new Map<string, LocationBalance[]>();
  for (const row of balances) {
    const list = byItem.get(row.itemId) ?? [];
    list.push(row);
    byItem.set(row.itemId, list);
  }

  return {
    ...page,
    rows: page.rows.map((item) => {
      const locationsForItem = byItem.get(item.id) ?? [];
      return {
        ...item,
        locations: locationsForItem,
        totalQuantity: totalQuantity(locationsForItem),
      };
    }),
  };
}

export async function getEquipmentRecord(
  itemId: string,
): Promise<EquipmentRecord | null> {
  const [item] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!item) return null;
  const [locationsForItem, hasHistory] = await Promise.all([
    getCurrentLocations({
      itemIds: [itemId],
      includeArchivedItems: true,
      includeArchivedLocations: true,
    }),
    itemHasHistory(itemId),
  ]);
  return {
    item,
    locations: locationsForItem,
    hasHistory,
  };
}

export async function getEquipmentDetail(
  itemId: string,
  options?: { historyPage?: number },
): Promise<EquipmentDetail | null> {
  const record = await getEquipmentRecord(itemId);
  if (!record) return null;
  const history = await pageItemHistory(itemId, options?.historyPage ?? 1);
  return {
    ...record,
    history,
  };
}

export async function listSites(filters: {
  search?: string;
  archived?: boolean;
  page?: number;
}): Promise<PageResult<SiteListRow>> {
  const page = await pageSiteRows(filters);
  const locationIds = page.rows.map((location) => location.id);
  const balances =
    locationIds.length === 0
      ? []
      : await getCurrentLocations({
          locationIds,
          includeArchivedItems: true,
          includeArchivedLocations: true,
        });
  const byLocation = new Map<string, LocationBalance[]>();
  for (const row of balances) {
    const list = byLocation.get(row.locationId) ?? [];
    list.push(row);
    byLocation.set(row.locationId, list);
  }

  return {
    ...page,
    rows: page.rows.map((location) => {
      const contents = byLocation.get(location.id) ?? [];
      return {
        ...location,
        itemCount: contents.length,
        totalQuantity: totalQuantity(contents),
      };
    }),
  };
}

export async function getSiteRecord(
  locationId: string,
): Promise<SiteRecord | null> {
  const [location] = await db
    .select()
    .from(locations)
    .where(eq(locations.id, locationId))
    .limit(1);
  if (!location) return null;
  return {
    location,
    hasHistory: await locationHasHistory(locationId),
  };
}

export async function getSiteDetail(
  locationId: string,
  options?: { historyPage?: number; contentsPage?: number },
): Promise<SiteDetail | null> {
  const record = await getSiteRecord(locationId);
  if (!record) return null;
  const [contents, history] = await Promise.all([
    getCurrentLocations({
      locationIds: [locationId],
      includeArchivedItems: true,
      includeArchivedLocations: true,
    }),
    pageSiteHistory(locationId, options?.historyPage ?? 1),
  ]);
  return {
    ...record,
    contents: pageBalances(contents, options?.contentsPage ?? 1),
    history,
  };
}

export async function listEmployees(filters: {
  search?: string;
  archived?: boolean;
  page?: number;
}): Promise<PageResult<EmployeeListRow>> {
  const page = await pageEmployeeRows(filters);
  const employeeIds = page.rows.map((employee) => employee.id);
  const balances =
    employeeIds.length === 0
      ? []
      : await getCurrentLocations({
          employeeIds,
          includeArchivedItems: true,
          includeArchivedLocations: true,
        });
  const held = new Map<string, number>();
  for (const row of balances) {
    if (!row.employeeId) continue;
    held.set(row.employeeId, (held.get(row.employeeId) ?? 0) + 1);
  }

  return {
    ...page,
    rows: page.rows.map((employee) => ({
      ...employee,
      heldItemCount: held.get(employee.id) ?? 0,
    })),
  };
}

export async function getEmployeeRecord(
  employeeId: string,
): Promise<EmployeeRecord | null> {
  const [employee] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!employee) return null;
  return {
    employee,
    hasHistory: await employeeHasHistory(employeeId),
  };
}

export async function getEmployeeDetail(
  employeeId: string,
  options?: { historyPage?: number; holdingsPage?: number },
): Promise<EmployeeDetail | null> {
  const record = await getEmployeeRecord(employeeId);
  if (!record) return null;
  const [holdings, history] = await Promise.all([
    getCurrentLocations({
      employeeIds: [employeeId],
      includeArchivedItems: true,
      includeArchivedLocations: true,
    }),
    pageEmployeeHistory(employeeId, options?.historyPage ?? 1),
  ]);
  return {
    ...record,
    holdings: pageBalances(holdings, options?.holdingsPage ?? 1),
    history,
  };
}

export async function listActiveLocations() {
  return db
    .select()
    .from(locations)
    .where(eq(locations.archived, false));
}

export async function listActiveEmployees() {
  return db
    .select()
    .from(employees)
    .where(eq(employees.archived, false));
}

async function requireItem(itemId: string) {
  const [item] = await db.select().from(items).where(eq(items.id, itemId)).limit(1);
  if (!item) {
    throw new RecordError("not_found", "That equipment record was not found.");
  }
  return item;
}

async function requireLocation(locationId: string) {
  const [location] = await db
    .select()
    .from(locations)
    .where(eq(locations.id, locationId))
    .limit(1);
  if (!location) {
    throw new RecordError("not_found", "That site was not found.");
  }
  return location;
}

async function requireEmployee(employeeId: string) {
  const [employee] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!employee) {
    throw new RecordError("not_found", "That employee was not found.");
  }
  return employee;
}

function duplicateMessage(error: unknown, fallback: string): never {
  const message = error instanceof Error ? error.message : "";
  if (message.includes("items_inventory_number_uidx")) {
    throw new RecordError(
      "conflict",
      "That inventory number is already used by another item.",
    );
  }
  if (message.includes("locations_name_uidx")) {
    throw new RecordError("conflict", "That site name is already used.");
  }
  if (message.includes("locations_one_active_warehouse_uidx")) {
    throw new RecordError(
      "conflict",
      "There is already an active warehouse. Archive is not available for the warehouse.",
    );
  }
  throw error instanceof Error ? error : new Error(fallback);
}

export async function createEquipment(
  actorUserId: string,
  input: CreateEquipmentInput,
): Promise<string> {
  const kind = parseKind(input.kind);
  const inventoryNumber = requiredText(
    input.inventoryNumber,
    "Inventory number",
    INVENTORY_MAX,
  );
  const name = requiredText(input.name, "Name", NAME_MAX);
  const serialNumber = optionalText(input.serialNumber, "Serial number", SERIAL_MAX);
  const unit =
    kind === "individual"
      ? "pcs"
      : requiredText(input.unit || "pcs", "Unit", UNIT_MAX);
  const purchaseValue = parsePurchaseValue(input.purchaseValue ?? null);
  const receiveNow = Boolean(input.receiveNow);

  if (receiveNow && !input.receive) {
    throw new RecordError(
      "invalid_input",
      "Choose where this equipment is received.",
    );
  }

  const id = newId();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(items).values({
        id,
        kind,
        inventoryNumber,
        name,
        serialNumber,
        unit,
        purchaseValue,
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
      await logActivity(tx, {
        actorUserId,
        action: "equipment.create",
        entityType: "item",
        entityId: id,
        details: { inventoryNumber, name, kind, receiveNow },
      });
    });
  } catch (error) {
    duplicateMessage(error, "Could not save the equipment.");
  }

  if (!receiveNow) {
    return id;
  }

  try {
    const quantity = parseQuantity(input.receive!.quantity, kind);
    await receive(actorUserId, {
      itemId: id,
      quantity,
      toLocationId: requiredText(input.receive!.toLocationId, "Receiving location", 36),
      employeeId: optionalText(input.receive!.employeeId, "Employee", 36),
      effectiveAt: input.receive!.effectiveAt,
      note: optionalText(input.receive!.note, "Note", NOTE_MAX),
    });
    await logActivity(db, {
      actorUserId,
      action: "equipment.receive",
      entityType: "item",
      entityId: id,
      details: {
        quantity,
        toLocationId: input.receive!.toLocationId,
      },
    });
  } catch (error) {
    await db.delete(items).where(eq(items.id, id));
    throw error;
  }

  return id;
}

export async function updateEquipment(
  actorUserId: string,
  itemId: string,
  input: UpdateEquipmentInput,
): Promise<void> {
  const item = await requireItem(itemId);
  if (item.archived) {
    throw new RecordError(
      "archive_blocked",
      "Restore this equipment before editing it.",
    );
  }
  const inventoryNumber = requiredText(
    input.inventoryNumber,
    "Inventory number",
    INVENTORY_MAX,
  );
  const name = requiredText(input.name, "Name", NAME_MAX);
  const serialNumber = optionalText(input.serialNumber, "Serial number", SERIAL_MAX);
  const unit =
    item.kind === "individual"
      ? item.unit
      : requiredText(input.unit || item.unit, "Unit", UNIT_MAX);
  const purchaseValue = parsePurchaseValue(input.purchaseValue ?? null);
  const now = new Date();

  try {
    await db.transaction(async (tx) => {
      await tx
        .update(items)
        .set({
          inventoryNumber,
          name,
          serialNumber,
          unit,
          purchaseValue,
          updatedAt: now,
        })
        .where(eq(items.id, itemId));
      await logActivity(tx, {
        actorUserId,
        action: "equipment.update",
        entityType: "item",
        entityId: itemId,
        details: { inventoryNumber, name },
      });
    });
  } catch (error) {
    duplicateMessage(error, "Could not update the equipment.");
  }
}

export async function receiveMoreStock(
  actorUserId: string,
  itemId: string,
  input: ReceiveFields,
): Promise<void> {
  const item = await requireItem(itemId);
  if (item.archived) {
    throw new RecordError(
      "archive_blocked",
      "This item is archived and cannot receive more stock.",
    );
  }
  if (item.kind !== "quantity") {
    throw new RecordError(
      "invalid_input",
      "Only quantity stock can be received again. An individual item is received once.",
    );
  }
  const quantity = parseQuantity(input.quantity, item.kind);
  await receive(actorUserId, {
    itemId,
    quantity,
    toLocationId: requiredText(input.toLocationId, "Receiving location", 36),
    employeeId: optionalText(input.employeeId, "Employee", 36),
    effectiveAt: input.effectiveAt,
    note: optionalText(input.note, "Note", NOTE_MAX),
  });
  await logActivity(db, {
    actorUserId,
    action: "equipment.receive",
    entityType: "item",
    entityId: itemId,
    details: { quantity, toLocationId: input.toLocationId },
  });
}

export async function archiveEquipment(
  actorUserId: string,
  itemId: string,
): Promise<void> {
  const item = await requireItem(itemId);
  if (item.archived) {
    throw new RecordError("conflict", "This equipment is already archived.");
  }
  const current = await getCurrentLocations({
    itemIds: [itemId],
    includeArchivedItems: true,
    includeArchivedLocations: true,
  });
  if (totalQuantity(current) > 0) {
    throw new RecordError(
      "archive_blocked",
      "This item still has stock. Move, return, or use the remaining quantity before archiving.",
    );
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(items)
      .set({ archived: true, updatedAt: now })
      .where(eq(items.id, itemId));
    await logActivity(tx, {
      actorUserId,
      action: "equipment.archive",
      entityType: "item",
      entityId: itemId,
      details: { inventoryNumber: item.inventoryNumber },
    });
  });
}

export async function restoreEquipment(
  actorUserId: string,
  itemId: string,
): Promise<void> {
  const item = await requireItem(itemId);
  if (!item.archived) {
    throw new RecordError("conflict", "This equipment is already active.");
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(items)
      .set({ archived: false, updatedAt: now })
      .where(eq(items.id, itemId));
    await logActivity(tx, {
      actorUserId,
      action: "equipment.restore",
      entityType: "item",
      entityId: itemId,
      details: { inventoryNumber: item.inventoryNumber },
    });
  });
}

export async function deleteEquipment(
  actorUserId: string,
  itemId: string,
): Promise<void> {
  const item = await requireItem(itemId);
  if (await itemHasHistory(itemId)) {
    throw new RecordError(
      "has_history",
      "This equipment has movement history, so it can only be archived, not deleted.",
    );
  }
  await db.transaction(async (tx) => {
    await tx.delete(items).where(eq(items.id, itemId));
    await logActivity(tx, {
      actorUserId,
      action: "equipment.delete",
      entityType: "item",
      entityId: itemId,
      details: { inventoryNumber: item.inventoryNumber, name: item.name },
    });
  });
}

export async function createSite(
  actorUserId: string,
  input: { name: string; address?: string | null; kind?: LocationKind },
): Promise<string> {
  const name = requiredText(input.name, "Site name", NAME_MAX);
  const address = optionalText(input.address, "Address", ADDRESS_MAX);
  const kind: LocationKind = input.kind === "warehouse" ? "warehouse" : "site";
  if (kind === "warehouse") {
    const [existing] = await db
      .select({ id: locations.id })
      .from(locations)
      .where(and(eq(locations.kind, "warehouse"), eq(locations.archived, false)))
      .limit(1);
    if (existing) {
      throw new RecordError(
        "conflict",
        "There is already an active warehouse. Add a job site instead.",
      );
    }
  }
  const id = newId();
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await tx.insert(locations).values({
        id,
        kind,
        name,
        address,
        archived: false,
        createdAt: now,
        updatedAt: now,
      });
      await logActivity(tx, {
        actorUserId,
        action: "site.create",
        entityType: "location",
        entityId: id,
        details: { name, kind },
      });
    });
  } catch (error) {
    duplicateMessage(error, "Could not save the site.");
  }
  return id;
}

export async function updateSite(
  actorUserId: string,
  locationId: string,
  input: { name: string; address?: string | null },
): Promise<void> {
  const location = await requireLocation(locationId);
  if (location.archived) {
    throw new RecordError("archive_blocked", "Restore this site before editing it.");
  }
  const name = requiredText(input.name, "Site name", NAME_MAX);
  const address = optionalText(input.address, "Address", ADDRESS_MAX);
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(locations)
        .set({ name, address, updatedAt: now })
        .where(eq(locations.id, locationId));
      await logActivity(tx, {
        actorUserId,
        action: "site.update",
        entityType: "location",
        entityId: locationId,
        details: { name },
      });
    });
  } catch (error) {
    duplicateMessage(error, "Could not update the site.");
  }
}

export async function archiveSite(
  actorUserId: string,
  locationId: string,
): Promise<void> {
  const location = await requireLocation(locationId);
  if (location.archived) {
    throw new RecordError("conflict", "This site is already archived.");
  }
  if (location.kind === "warehouse") {
    throw new RecordError(
      "archive_blocked",
      "The warehouse cannot be archived. Equipment is received and returned there.",
    );
  }
  const contents = await getCurrentLocations({
    locationIds: [locationId],
    includeArchivedItems: true,
    includeArchivedLocations: true,
  });
  if (contents.length > 0) {
    throw new RecordError(
      "archive_blocked",
      "This site still holds equipment. Move or return everything before archiving.",
    );
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(locations)
      .set({ archived: true, updatedAt: now })
      .where(eq(locations.id, locationId));
    await logActivity(tx, {
      actorUserId,
      action: "site.archive",
      entityType: "location",
      entityId: locationId,
      details: { name: location.name },
    });
  });
}

export async function restoreSite(
  actorUserId: string,
  locationId: string,
): Promise<void> {
  const location = await requireLocation(locationId);
  if (!location.archived) {
    throw new RecordError("conflict", "This site is already active.");
  }
  const now = new Date();
  try {
    await db.transaction(async (tx) => {
      await tx
        .update(locations)
        .set({ archived: false, updatedAt: now })
        .where(eq(locations.id, locationId));
      await logActivity(tx, {
        actorUserId,
        action: "site.restore",
        entityType: "location",
        entityId: locationId,
        details: { name: location.name },
      });
    });
  } catch (error) {
    duplicateMessage(error, "Could not restore the site.");
  }
}

export async function deleteSite(
  actorUserId: string,
  locationId: string,
): Promise<void> {
  const location = await requireLocation(locationId);
  if (location.kind === "warehouse") {
    throw new RecordError(
      "archive_blocked",
      "The warehouse cannot be deleted.",
    );
  }
  if (await locationHasHistory(locationId)) {
    throw new RecordError(
      "has_history",
      "This site has movement history, so it can only be archived, not deleted.",
    );
  }
  const contents = await getCurrentLocations({
    locationIds: [locationId],
    includeArchivedItems: true,
    includeArchivedLocations: true,
  });
  if (contents.length > 0) {
    throw new RecordError(
      "archive_blocked",
      "This site still holds equipment. Move or return everything before deleting.",
    );
  }
  await db.transaction(async (tx) => {
    await tx.delete(locations).where(eq(locations.id, locationId));
    await logActivity(tx, {
      actorUserId,
      action: "site.delete",
      entityType: "location",
      entityId: locationId,
      details: { name: location.name },
    });
  });
}

export async function createEmployee(
  actorUserId: string,
  input: { name: string; phone?: string | null },
): Promise<string> {
  const name = requiredText(input.name, "Employee name", NAME_MAX);
  const phone = optionalText(input.phone, "Phone", PHONE_MAX);
  const id = newId();
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx.insert(employees).values({
      id,
      name,
      phone,
      archived: false,
      createdAt: now,
      updatedAt: now,
    });
    await logActivity(tx, {
      actorUserId,
      action: "employee.create",
      entityType: "employee",
      entityId: id,
      details: { name },
    });
  });
  return id;
}

export async function updateEmployee(
  actorUserId: string,
  employeeId: string,
  input: { name: string; phone?: string | null },
): Promise<void> {
  const employee = await requireEmployee(employeeId);
  if (employee.archived) {
    throw new RecordError(
      "archive_blocked",
      "Restore this employee before editing them.",
    );
  }
  const name = requiredText(input.name, "Employee name", NAME_MAX);
  const phone = optionalText(input.phone, "Phone", PHONE_MAX);
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ name, phone, updatedAt: now })
      .where(eq(employees.id, employeeId));
    await logActivity(tx, {
      actorUserId,
      action: "employee.update",
      entityType: "employee",
      entityId: employeeId,
      details: { name },
    });
  });
}

export async function archiveEmployee(
  actorUserId: string,
  employeeId: string,
): Promise<void> {
  const employee = await requireEmployee(employeeId);
  if (employee.archived) {
    throw new RecordError("conflict", "This employee is already archived.");
  }
  const holdings = await getCurrentLocations({
    employeeIds: [employeeId],
    includeArchivedItems: true,
    includeArchivedLocations: true,
  });
  if (holdings.length > 0) {
    throw new RecordError(
      "archive_blocked",
      "This employee still holds equipment. Return or move those items before archiving.",
    );
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ archived: true, updatedAt: now })
      .where(eq(employees.id, employeeId));
    await logActivity(tx, {
      actorUserId,
      action: "employee.archive",
      entityType: "employee",
      entityId: employeeId,
      details: { name: employee.name },
    });
  });
}

export async function restoreEmployee(
  actorUserId: string,
  employeeId: string,
): Promise<void> {
  const employee = await requireEmployee(employeeId);
  if (!employee.archived) {
    throw new RecordError("conflict", "This employee is already active.");
  }
  const now = new Date();
  await db.transaction(async (tx) => {
    await tx
      .update(employees)
      .set({ archived: false, updatedAt: now })
      .where(eq(employees.id, employeeId));
    await logActivity(tx, {
      actorUserId,
      action: "employee.restore",
      entityType: "employee",
      entityId: employeeId,
      details: { name: employee.name },
    });
  });
}

export async function deleteEmployee(
  actorUserId: string,
  employeeId: string,
): Promise<void> {
  const employee = await requireEmployee(employeeId);
  if (await employeeHasHistory(employeeId)) {
    throw new RecordError(
      "has_history",
      "This employee has movement history, so they can only be archived, not deleted.",
    );
  }
  await db.transaction(async (tx) => {
    await tx.delete(employees).where(eq(employees.id, employeeId));
    await logActivity(tx, {
      actorUserId,
      action: "employee.delete",
      entityType: "employee",
      entityId: employeeId,
      details: { name: employee.name },
    });
  });
}

export async function correctMovement(
  actorUserId: string,
  movementId: string,
  note?: string | null,
): Promise<void> {
  const record = await correct(actorUserId, {
    movementId,
    note: optionalText(note, "Note", NOTE_MAX),
  });
  await logActivity(db, {
    actorUserId,
    action: "movement.correct",
    entityType: "movement",
    entityId: record.id,
    details: { correctsMovementId: movementId, itemId: record.itemId },
  });
}

export function publicErrorMessage(error: unknown): string {
  if (error instanceof MovementError || error instanceof RecordError) {
    return error.message;
  }
  if (error instanceof Error && error.name === "CrossSiteRequestError") {
    return error.message;
  }
  if (error instanceof Error && error.name === "AuthError") {
    return error.message;
  }
  return "Something went wrong. Try again.";
}
