import "server-only";

import { and, eq } from "drizzle-orm";
import { db, type Database } from "@/db";
import { lockItemForUpdate } from "@/db/lock";
import {
  employees,
  items,
  locations,
  movements,
  user,
} from "@/db/schema";
import { replayLedger, type LedgerEvent } from "@/lib/ledger";

/**
 * Server-only movement writes. Callers check permissions, then pass the acting user's id.
 * Movements are never edited or deleted.
 *
 * Correction rules:
 * - A correction reverses the original from the original's effective time. Both rows stay visible.
 * - A movement can be corrected only once. Correcting twice is refused.
 * - A correction can itself be corrected. That restores the earlier effect, if later balances still stay at or above zero.
 * - If later movements depend on the original, the correction is refused when any location would go below zero from the original date onward.
 *
 * Same effective time is applied in this order: effective time, recorded time, then id.
 */

export const MOVEMENT_TYPES = [
  "receive",
  "move",
  "return",
  "use",
  "correction",
] as const;

export type MovementType = (typeof MOVEMENT_TYPES)[number];

export const MOVEMENT_ERROR_CODES = [
  "invalid_input",
  "not_found",
  "archived",
  "future_date",
  "insufficient_stock",
  "same_location",
  "individual_quantity",
  "individual_location",
  "already_corrected",
  "invalid_return",
  "conflict",
] as const;

export type MovementErrorCode = (typeof MOVEMENT_ERROR_CODES)[number];

export class MovementError extends Error {
  readonly code: MovementErrorCode;

  constructor(code: MovementErrorCode, message: string) {
    super(message);
    this.name = "MovementError";
    this.code = code;
  }
}

export type MovementRecord = {
  id: string;
  type: MovementType;
  itemId: string;
  quantity: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  recordedBy: string;
  correctsMovementId: string | null;
  note: string | null;
};

export type ReceiveInput = {
  itemId: string;
  quantity: number;
  toLocationId: string;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type MoveInput = {
  itemId: string;
  quantity: number;
  fromLocationId: string;
  toLocationId: string;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type ReturnInput = {
  itemId: string;
  quantity: number;
  fromLocationId: string;
  toLocationId: string;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type UseInput = {
  itemId: string;
  quantity: number;
  fromLocationId: string;
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type CorrectInput = {
  movementId: string;
  note?: string | null;
};

type MovementTransaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type MovementWriteOptions = {
  afterSave?: (
    tx: MovementTransaction,
    record: MovementRecord,
  ) => Promise<void>;
};

type ItemRow = typeof items.$inferSelect;
type LocationRow = typeof locations.$inferSelect;
const NOTE_MAX = 2000;

function newId() {
  return crypto.randomUUID();
}

function requireId(value: string | null | undefined, label: string): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new MovementError("invalid_input", `${label} is required.`);
  }
  return value.trim();
}

function normalizeNote(note: string | null | undefined): string | null {
  if (note == null) return null;
  if (typeof note !== "string") {
    throw new MovementError("invalid_input", "The note must be text.");
  }
  const trimmed = note.trim();
  if (trimmed === "") return null;
  if (trimmed.length > NOTE_MAX) {
    throw new MovementError(
      "invalid_input",
      `The note must be ${NOTE_MAX} characters or fewer.`,
    );
  }
  return trimmed;
}

function normalizeQuantity(quantity: number, item: ItemRow): number {
  if (typeof quantity !== "number" || !Number.isInteger(quantity) || quantity <= 0) {
    throw new MovementError(
      "invalid_input",
      "Quantity must be a whole number greater than zero.",
    );
  }
  if (item.kind === "individual" && quantity !== 1) {
    throw new MovementError(
      "individual_quantity",
      "An individual item always moves as quantity 1.",
    );
  }
  return quantity;
}

function normalizeEffectiveAt(value: Date | undefined, now: Date): Date {
  const effectiveAt = value ?? now;
  if (!(effectiveAt instanceof Date) || Number.isNaN(effectiveAt.getTime())) {
    throw new MovementError("invalid_input", "Choose a valid movement date.");
  }
  if (effectiveAt.getTime() > now.getTime()) {
    throw new MovementError(
      "future_date",
      "The movement date cannot be in the future.",
    );
  }
  return effectiveAt;
}

function normalizeEmployeeId(employeeId: string | null | undefined): string | null {
  if (employeeId == null || employeeId === "") return null;
  return requireId(employeeId, "Employee");
}

async function requireActor(actorUserId: string) {
  const id = requireId(actorUserId, "The acting user");
  const [actor] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);
  if (!actor) {
    throw new MovementError("not_found", "The acting user was not found.");
  }
  return id;
}

function requireActiveItem(item: ItemRow | undefined): ItemRow {
  if (!item) {
    throw new MovementError("not_found", "That item was not found.");
  }
  if (item.archived) {
    throw new MovementError(
      "archived",
      "This item is archived and cannot be used for a new movement.",
    );
  }
  return item;
}

function requireActiveLocation(
  location: LocationRow | undefined,
  label: string,
): LocationRow {
  if (!location) {
    throw new MovementError("not_found", `${label} was not found.`);
  }
  if (location.archived) {
    throw new MovementError(
      "archived",
      `${location.name} is archived and cannot be used for a new movement.`,
    );
  }
  return location;
}

async function loadLocation(locationId: string): Promise<LocationRow | undefined> {
  const [row] = await db
    .select()
    .from(locations)
    .where(eq(locations.id, locationId))
    .limit(1);
  return row;
}

async function requireActiveEmployee(employeeId: string | null) {
  if (!employeeId) return;
  const [employee] = await db
    .select()
    .from(employees)
    .where(eq(employees.id, employeeId))
    .limit(1);
  if (!employee) {
    throw new MovementError("not_found", "That employee was not found.");
  }
  if (employee.archived) {
    throw new MovementError(
      "archived",
      `${employee.name} is archived and cannot be assigned to a new movement.`,
    );
  }
}

function locationName(
  locationMap: Map<string, LocationRow>,
  locationId: string | null,
): string {
  if (!locationId) return "that location";
  return locationMap.get(locationId)?.name ?? "that location";
}

function assertLedgerHolds(
  item: ItemRow,
  events: LedgerEvent[],
  locationMap: Map<string, LocationRow>,
) {
  const { failure } = replayLedger(events, item.kind);
  if (!failure) return;
  if (failure.reason === "individual") {
    throw new MovementError(
      "individual_location",
      "An individual item can only be in one place, with quantity 1.",
    );
  }
  const name = locationName(locationMap, failure.locationId);
  throw new MovementError(
    "insufficient_stock",
    `This movement would make stock go below zero at ${name}.`,
  );
}

async function saveMovement(options: {
  actorUserId: string;
  itemId: string;
  type: MovementType;
  quantity: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  note: string | null;
  correctsMovementId: string | null;
  recordedAt: Date;
  afterSave?: MovementWriteOptions["afterSave"];
}): Promise<MovementRecord> {
  return db.transaction(async (tx) => {
    await lockItemForUpdate(tx, options.itemId);

    const [item] = await tx
      .select()
      .from(items)
      .where(eq(items.id, options.itemId))
      .limit(1);
    const activeItem = requireActiveItem(item);

    if (options.correctsMovementId) {
      const [original] = await tx
        .select()
        .from(movements)
        .where(eq(movements.id, options.correctsMovementId))
        .limit(1);
      if (!original) {
        throw new MovementError("not_found", "That movement was not found.");
      }
      const [existing] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(eq(movements.correctsMovementId, options.correctsMovementId))
        .limit(1);
      if (existing) {
        throw new MovementError(
          "already_corrected",
          "This movement has already been corrected.",
        );
      }
    }

    const existingRows = await tx
      .select()
      .from(movements)
      .where(eq(movements.itemId, activeItem.id));

    const locationRows = await tx.select().from(locations);
    const locationMap = new Map(locationRows.map((row) => [row.id, row]));

    const record: MovementRecord = {
      id: newId(),
      type: options.type,
      itemId: activeItem.id,
      quantity: options.quantity,
      fromLocationId: options.fromLocationId,
      toLocationId: options.toLocationId,
      employeeId: options.employeeId,
      effectiveAt: options.effectiveAt,
      recordedAt: options.recordedAt,
      recordedBy: options.actorUserId,
      correctsMovementId: options.correctsMovementId,
      note: options.note,
    };

    assertLedgerHolds(
      activeItem,
      [
        ...existingRows.map((row) => ({
          id: row.id,
          quantity: row.quantity,
          fromLocationId: row.fromLocationId,
          toLocationId: row.toLocationId,
          employeeId: row.employeeId,
          effectiveAt: row.effectiveAt,
          recordedAt: row.recordedAt,
        })),
        record,
      ],
      locationMap,
    );

    try {
      await tx.insert(movements).values(record);
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("movements_one_correction_uidx")) {
        throw new MovementError(
          "already_corrected",
          "This movement has already been corrected.",
        );
      }
      if (
        message.includes("Lock wait timeout") ||
        message.includes("Deadlock found")
      ) {
        throw new MovementError(
          "conflict",
          "Someone else is saving a movement for this item. Try again.",
        );
      }
      throw error;
    }

    if (options.afterSave) {
      await options.afterSave(tx, record);
    }

    return record;
  });
}

async function loadItemOrThrow(itemId: string): Promise<ItemRow> {
  const [item] = await db
    .select()
    .from(items)
    .where(eq(items.id, itemId))
    .limit(1);
  return requireActiveItem(item);
}

export async function receive(
  actorUserId: string,
  input: ReceiveInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const item = await loadItemOrThrow(requireId(input.itemId, "Item"));
  const quantity = normalizeQuantity(input.quantity, item);
  const toLocationId = requireId(input.toLocationId, "Destination");
  requireActiveLocation(await loadLocation(toLocationId), "Destination");
  const employeeId = normalizeEmployeeId(input.employeeId);
  await requireActiveEmployee(employeeId);
  const now = new Date();
  return saveMovement({
    actorUserId: actor,
    itemId: item.id,
    type: "receive",
    quantity,
    fromLocationId: null,
    toLocationId,
    employeeId,
    effectiveAt: normalizeEffectiveAt(input.effectiveAt, now),
    note: normalizeNote(input.note),
    correctsMovementId: null,
    recordedAt: now,
    afterSave: options?.afterSave,
  });
}

export async function move(
  actorUserId: string,
  input: MoveInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const item = await loadItemOrThrow(requireId(input.itemId, "Item"));
  const quantity = normalizeQuantity(input.quantity, item);
  const fromLocationId = requireId(input.fromLocationId, "Source location");
  const toLocationId = requireId(input.toLocationId, "Destination");
  if (fromLocationId === toLocationId) {
    throw new MovementError(
      "same_location",
      "Choose a different destination. The stock is already at that location.",
    );
  }
  requireActiveLocation(await loadLocation(fromLocationId), "Source location");
  requireActiveLocation(await loadLocation(toLocationId), "Destination");
  const employeeId = normalizeEmployeeId(input.employeeId);
  await requireActiveEmployee(employeeId);
  const now = new Date();
  return saveMovement({
    actorUserId: actor,
    itemId: item.id,
    type: "move",
    quantity,
    fromLocationId,
    toLocationId,
    employeeId,
    effectiveAt: normalizeEffectiveAt(input.effectiveAt, now),
    note: normalizeNote(input.note),
    correctsMovementId: null,
    recordedAt: now,
    afterSave: options?.afterSave,
  });
}

/** Named returnItem because `return` is a reserved word. */
export async function returnItem(
  actorUserId: string,
  input: ReturnInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const item = await loadItemOrThrow(requireId(input.itemId, "Item"));
  const quantity = normalizeQuantity(input.quantity, item);
  const fromLocationId = requireId(input.fromLocationId, "Source location");
  const toLocationId = requireId(input.toLocationId, "Warehouse");
  if (fromLocationId === toLocationId) {
    throw new MovementError(
      "same_location",
      "Choose a different destination. The stock is already at that location.",
    );
  }
  const fromLocation = requireActiveLocation(
    await loadLocation(fromLocationId),
    "Source location",
  );
  const toLocation = requireActiveLocation(
    await loadLocation(toLocationId),
    "Warehouse",
  );
  if (fromLocation.kind !== "site" || toLocation.kind !== "warehouse") {
    throw new MovementError(
      "invalid_return",
      "A return must go from a site back to the warehouse.",
    );
  }
  const employeeId = normalizeEmployeeId(input.employeeId);
  await requireActiveEmployee(employeeId);
  const now = new Date();
  return saveMovement({
    actorUserId: actor,
    itemId: item.id,
    type: "return",
    quantity,
    fromLocationId,
    toLocationId,
    employeeId,
    effectiveAt: normalizeEffectiveAt(input.effectiveAt, now),
    note: normalizeNote(input.note),
    correctsMovementId: null,
    recordedAt: now,
    afterSave: options?.afterSave,
  });
}

export async function use(
  actorUserId: string,
  input: UseInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const item = await loadItemOrThrow(requireId(input.itemId, "Item"));
  const quantity = normalizeQuantity(input.quantity, item);
  const fromLocationId = requireId(input.fromLocationId, "Source location");
  requireActiveLocation(await loadLocation(fromLocationId), "Source location");
  const employeeId = normalizeEmployeeId(input.employeeId);
  await requireActiveEmployee(employeeId);
  const now = new Date();
  return saveMovement({
    actorUserId: actor,
    itemId: item.id,
    type: "use",
    quantity,
    fromLocationId,
    toLocationId: null,
    employeeId,
    effectiveAt: normalizeEffectiveAt(input.effectiveAt, now),
    note: normalizeNote(input.note),
    correctsMovementId: null,
    recordedAt: now,
    afterSave: options?.afterSave,
  });
}

export async function correct(
  actorUserId: string,
  input: CorrectInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const movementId = requireId(input.movementId, "Movement");
  const [original] = await db
    .select()
    .from(movements)
    .where(eq(movements.id, movementId))
    .limit(1);
  if (!original) {
    throw new MovementError("not_found", "That movement was not found.");
  }

  const item = await loadItemOrThrow(original.itemId);
  const [existing] = await db
    .select({ id: movements.id })
    .from(movements)
    .where(
      and(
        eq(movements.correctsMovementId, original.id),
        eq(movements.itemId, original.itemId),
      ),
    )
    .limit(1);
  if (existing) {
    throw new MovementError(
      "already_corrected",
      "This movement has already been corrected.",
    );
  }

  const now = new Date();
  return saveMovement({
    actorUserId: actor,
    itemId: item.id,
    type: "correction",
    quantity: original.quantity,
    fromLocationId: original.toLocationId,
    toLocationId: original.fromLocationId,
    employeeId: original.employeeId,
    effectiveAt: original.effectiveAt,
    note: normalizeNote(input.note),
    correctsMovementId: original.id,
    recordedAt: now,
    afterSave: options?.afterSave,
  });
}
