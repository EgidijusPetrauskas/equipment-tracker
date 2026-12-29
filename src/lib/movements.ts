import "server-only";

import { eq } from "drizzle-orm";
import { db } from "@/db";
import {
  lockSubjectForUpdate,
  shareEmployee,
  shareLocation,
  type LockedRow,
  type Transaction,
} from "@/db/lock";
import { employees, items, locations, movements, user } from "@/db/schema";
import { LocalizedError, type ErrorParams, type ErrorReason } from "@/i18n/errors";
import {
  compareLedgerEvents,
  holderBefore,
  replayLedger,
  type LedgerEvent,
} from "@/lib/ledger";
import { replayRepairs, type RepairEvent } from "@/lib/repairs";
import {
  isRepairType,
  RECORDED_TYPES,
  type MovementType,
  type RecordedType,
  type Subject,
} from "@/lib/subjects";

/**
 * Server-only movement writes for equipment and employees.
 * Callers check permissions, then pass the acting user's id. Movements are never edited or deleted.
 *
 * Place and holder:
 * - A subject is in one place at a time, so each movement starts where the previous one ended.
 * - Equipment at a site can have one employee. The warehouse clears the employee.
 * - A repair record leaves equipment at its site with its employee. It stays in repair until marked back,
 *   even when it is moved meanwhile.
 * - An employee's site and their equipment's site are separate. Moving one never moves the other.
 *
 * Correction rules:
 * - A correction reverses the original from the original's effective time. Both rows stay visible.
 * - It gives the item back to whoever had it before the original.
 * - A movement can be corrected only once. A correction can itself be corrected.
 * - A correction is refused while later movements depend on the original.
 */

export type MovementErrorCode =
  | "invalid_input"
  | "not_found"
  | "archived"
  | "future_date"
  | "wrong_place"
  | "same_location"
  | "warehouse_holder"
  | "already_corrected"
  | "invalid_return"
  | "repair_state"
  | "conflict";

export class MovementError extends LocalizedError {
  readonly code: MovementErrorCode;

  constructor(code: MovementErrorCode, reason: ErrorReason, params?: ErrorParams) {
    super(reason, params);
    this.name = "MovementError";
    this.code = code;
  }
}

export type MovementRecord = {
  id: string;
  type: MovementType;
  itemId: string | null;
  movedEmployeeId: string | null;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
  recordedBy: string;
  correctsMovementId: string | null;
  note: string | null;
};

export type MovementInput = {
  subject: Subject;
  subjectId: string;
  type: RecordedType;
  /** Not used by `receive`, which starts a subject that is nowhere yet. */
  fromLocationId?: string | null;
  /** Not used by `use`, which ends at no location, or by repairs, which stay at the current site. */
  toLocationId?: string | null;
  /** Who gets the item. Only for equipment going to a site. */
  employeeId?: string | null;
  effectiveAt?: Date;
  note?: string | null;
};

export type CorrectInput = {
  movementId: string;
  note?: string | null;
};

export type MovementWriteOptions = {
  afterSave?: (tx: Transaction, record: MovementRecord) => Promise<void>;
};

const NOTE_MAX = 2000;

const NOT_FOUND = {
  equipment: "equipmentNotFound",
  employee: "employeeNotFound",
} as const satisfies Record<Subject, ErrorReason>;

function requireId(value: string | null | undefined, missing: ErrorReason): string {
  if (typeof value !== "string" || value.trim() === "") {
    throw new MovementError("invalid_input", missing);
  }
  return value.trim();
}

function normalizeNote(note: string | null | undefined): string | null {
  if (note == null) return null;
  if (typeof note !== "string") {
    throw new MovementError("invalid_input", "fieldNotText", { field: "note" });
  }
  const trimmed = note.trim();
  if (trimmed === "") return null;
  if (trimmed.length > NOTE_MAX) {
    throw new MovementError("invalid_input", "fieldTooLong", { field: "note", max: NOTE_MAX });
  }
  return trimmed;
}

function normalizeEffectiveAt(value: Date | undefined, now: Date): Date {
  const effectiveAt = value ?? now;
  if (!(effectiveAt instanceof Date) || Number.isNaN(effectiveAt.getTime())) {
    throw new MovementError("invalid_input", "dateTimeInvalid");
  }
  if (effectiveAt.getTime() > now.getTime()) {
    throw new MovementError("future_date", "futureDate");
  }
  return effectiveAt;
}

async function requireActor(actorUserId: string): Promise<string> {
  const id = requireId(actorUserId, "actorNotFound");
  const [actor] = await db
    .select({ id: user.id })
    .from(user)
    .where(eq(user.id, id))
    .limit(1);
  if (!actor) throw new MovementError("not_found", "actorNotFound");
  return id;
}

function requireActive(row: LockedRow | null | undefined, missing: ErrorReason): LockedRow {
  if (!row) throw new MovementError("not_found", missing);
  if (row.archived) {
    throw new MovementError("archived", "recordArchived", { name: row.name });
  }
  return row;
}

async function loadSubject(
  tx: Transaction,
  subject: Subject,
  subjectId: string,
): Promise<LockedRow | undefined> {
  const table = subject === "equipment" ? items : employees;
  const [row] = await tx
    .select({ name: table.name, archived: table.archived })
    .from(table)
    .where(eq(table.id, subjectId))
    .limit(1);
  return row;
}

async function loadEvents(
  tx: Transaction,
  subject: Subject,
  subjectId: string,
): Promise<RepairEvent[]> {
  const column = subject === "equipment" ? movements.itemId : movements.movedEmployeeId;
  return tx
    .select({
      id: movements.id,
      type: movements.type,
      correctsMovementId: movements.correctsMovementId,
      fromLocationId: movements.fromLocationId,
      toLocationId: movements.toLocationId,
      employeeId: movements.employeeId,
      effectiveAt: movements.effectiveAt,
      recordedAt: movements.recordedAt,
    })
    .from(movements)
    .where(eq(column, subjectId));
}

async function assertRepairsHold(
  tx: Transaction,
  subjectName: string,
  events: RepairEvent[],
  record: MovementRecord,
) {
  const { failure } = replayRepairs([...events, { ...record }]);
  if (!failure) return;
  if (failure.event.id !== record.id) {
    throw new MovementError("repair_state", "laterRepair", {
      name: subjectName,
      when: failure.event.effectiveAt,
    });
  }
  throw new MovementError(
    "repair_state",
    failure.wasInRepair ? "alreadyInRepair" : "notInRepair",
    { name: subjectName, when: record.effectiveAt },
  );
}

async function assertLedgerHolds(
  tx: Transaction,
  subjectName: string,
  events: LedgerEvent[],
  record: MovementRecord,
) {
  const { failure } = replayLedger(events);
  if (!failure) return;

  if (failure.event.id !== record.id) {
    throw new MovementError("wrong_place", "laterMovement", {
      name: subjectName,
      when: failure.event.effectiveAt,
    });
  }
  const locationName = async (id: string | null) => {
    if (!id) return null;
    const [row] = await tx
      .select({ name: locations.name })
      .from(locations)
      .where(eq(locations.id, id))
      .limit(1);
    return row?.name ?? null;
  };
  const actual = await locationName(failure.actualLocationId);
  const claimed = await locationName(record.fromLocationId);
  const facts = { name: subjectName, when: record.effectiveAt };
  if (claimed) {
    throw actual
      ? new MovementError("wrong_place", "notThere", { ...facts, claimed, actual })
      : new MovementError("wrong_place", "notThereUnknown", { ...facts, claimed });
  }
  throw actual
    ? new MovementError("wrong_place", "alreadyPlaced", { ...facts, actual })
    : new MovementError("wrong_place", "alreadyPlacedUnknown", facts);
}

function rethrowSaveError(error: unknown): never {
  const messages: string[] = [];
  for (let current = error; current instanceof Error; current = current.cause) {
    messages.push(current.message);
  }
  const message = messages.join("\n");
  if (message.includes("movements_one_correction_uidx")) {
    throw new MovementError("already_corrected", "alreadyCorrected");
  }
  if (
    message.includes("Lock wait timeout") ||
    message.includes("Deadlock found") ||
    message.includes("Record has changed since last read")
  ) {
    throw new MovementError("conflict", "movementBusy");
  }
  throw error;
}

type SaveInput = Omit<
  MovementRecord,
  "id" | "type" | "itemId" | "movedEmployeeId" | "recordedAt" | "recordedBy"
> & {
  type: MovementType;
  subject: Subject;
  subjectId: string;
  actorUserId: string;
  recordedAt: Date;
};

async function saveMovement(
  tx: Transaction,
  input: SaveInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  try {
    await lockSubjectForUpdate(tx, input.subject, input.subjectId);
    const subject = requireActive(
      await loadSubject(tx, input.subject, input.subjectId),
      NOT_FOUND[input.subject],
    );
    const events = await loadEvents(tx, input.subject, input.subjectId);
    const id = crypto.randomUUID();
    let { fromLocationId, toLocationId, employeeId: chosenEmployeeId } = input;

    // A repair stays where the equipment was at that moment, with whoever had it.
    if (isRepairType(input.type)) {
      const pending = { ...input, id };
      const earlier = events.filter((event) => compareLedgerEvents(event, pending) < 0);
      const before = replayLedger(earlier).state;
      if (!before.locationId) {
        throw new MovementError("wrong_place", "repairNeedsPlace", { name: subject.name });
      }
      fromLocationId = before.locationId;
      toLocationId = before.locationId;
      chosenEmployeeId = before.employeeId;
    }

    let employeeId = chosenEmployeeId;
    if (input.correctsMovementId) {
      const [existing] = await tx
        .select({ id: movements.id })
        .from(movements)
        .where(eq(movements.correctsMovementId, input.correctsMovementId))
        .limit(1);
      if (existing) {
        throw new MovementError("already_corrected", "alreadyCorrected");
      }
      employeeId = holderBefore(events, input.correctsMovementId);
    }

    if (employeeId) {
      requireActive(await shareEmployee(tx, employeeId), NOT_FOUND.employee);
    }
    if (toLocationId) {
      const destination = requireActive(
        await shareLocation(tx, toLocationId),
        "siteNotFound",
      );
      if (destination.kind === "warehouse" && employeeId) {
        if (!input.correctsMovementId) {
          throw new MovementError("warehouse_holder", "warehouseHolder");
        }
        employeeId = null;
      }
    } else {
      employeeId = null;
    }

    const record: MovementRecord = {
      id,
      type: input.type,
      itemId: input.subject === "equipment" ? input.subjectId : null,
      movedEmployeeId: input.subject === "employee" ? input.subjectId : null,
      fromLocationId,
      toLocationId,
      employeeId,
      effectiveAt: input.effectiveAt,
      recordedAt: input.recordedAt,
      recordedBy: input.actorUserId,
      correctsMovementId: input.correctsMovementId,
      note: input.note,
    };
    await assertLedgerHolds(tx, subject.name, [...events, record], record);
    if (input.subject === "equipment") {
      await assertRepairsHold(tx, subject.name, events, record);
    }
    await tx.insert(movements).values(record);
    if (options?.afterSave) await options.afterSave(tx, record);
    return record;
  } catch (error) {
    rethrowSaveError(error);
  }
}

async function readMovement(
  actorUserId: string,
  input: MovementInput,
): Promise<SaveInput> {
  if (!RECORDED_TYPES[input.subject].includes(input.type)) {
    throw new MovementError("invalid_input", "movementTypeInvalid");
  }
  const subjectId = requireId(
    input.subjectId,
    input.subject === "equipment" ? "equipmentRequired" : "employeeRequired",
  );
  const employeeId = input.employeeId?.trim() || null;
  if (employeeId && input.subject === "employee") {
    throw new MovementError("invalid_input", "employeeHasNoHolder");
  }

  const fromLocationId =
    input.type === "receive"
      ? null
      : requireId(input.fromLocationId, "sourceRequired");
  const repair = isRepairType(input.type);
  const toLocationId =
    input.type === "use"
      ? null
      : repair
        ? fromLocationId
        : requireId(input.toLocationId, "destinationRequired");
  if (!repair && fromLocationId && fromLocationId === toLocationId) {
    throw new MovementError("same_location", "sameLocation");
  }
  if (input.type === "return") {
    const rows = await db
      .select({ id: locations.id, kind: locations.kind })
      .from(locations);
    const kinds = new Map(rows.map((row) => [row.id, row.kind]));
    if (
      kinds.get(fromLocationId!) !== "site" ||
      kinds.get(toLocationId!) !== "warehouse"
    ) {
      throw new MovementError("invalid_return", "invalidReturn");
    }
  }

  const now = new Date();
  return {
    actorUserId,
    subject: input.subject,
    subjectId,
    type: input.type,
    fromLocationId,
    toLocationId,
    employeeId:
      input.type === "return" || input.type === "use" || repair ? null : employeeId,
    effectiveAt: normalizeEffectiveAt(input.effectiveAt, now),
    note: normalizeNote(input.note),
    correctsMovementId: null,
    recordedAt: now,
  };
}

export async function recordMovement(
  actorUserId: string,
  input: MovementInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const ready = await readMovement(await requireActor(actorUserId), input);
  return db.transaction((tx) => saveMovement(tx, ready, options));
}

/** Same rules, inside a transaction that also creates or archives the subject. */
export async function recordMovementIn(
  tx: Transaction,
  actorUserId: string,
  input: MovementInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  return saveMovement(tx, await readMovement(actorUserId, input), options);
}

export async function correct(
  actorUserId: string,
  input: CorrectInput,
  options?: MovementWriteOptions,
): Promise<MovementRecord> {
  const actor = await requireActor(actorUserId);
  const movementId = requireId(input.movementId, "movementNotFound");
  const [original] = await db
    .select()
    .from(movements)
    .where(eq(movements.id, movementId))
    .limit(1);
  if (!original) throw new MovementError("not_found", "movementNotFound");

  const note = normalizeNote(input.note);
  return db.transaction((tx) =>
    saveMovement(
      tx,
      {
        actorUserId: actor,
        subject: original.itemId ? "equipment" : "employee",
        subjectId: (original.itemId ?? original.movedEmployeeId)!,
        type: "correction",
        fromLocationId: original.toLocationId,
        toLocationId: original.fromLocationId,
        employeeId: null,
        effectiveAt: original.effectiveAt,
        note,
        correctsMovementId: original.id,
        recordedAt: new Date(),
      },
      options,
    ),
  );
}
