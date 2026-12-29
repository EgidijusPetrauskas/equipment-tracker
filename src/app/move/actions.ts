"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { movementSubmissions, movements } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { isAuthError } from "@/lib/auth-errors";
import { getAppTimezone } from "@/lib/env";
import {
  MovementError,
  move,
  returnItem,
  use as recordUse,
  type MovementRecord,
  type MovementWriteOptions,
} from "@/lib/movements";
import { requirePermission } from "@/lib/session";
import { zonedDateTimeToUtc } from "./datetime";
import { assertSameOriginRequest, CrossSiteRequestError } from "./guard";

const HANDOVER_TYPES = ["move", "return", "use"] as const;
type HandoverType = (typeof HANDOVER_TYPES)[number];

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RecordHandoverInput = {
  requestId: string;
  type: string;
  itemId: string;
  quantity: number | string;
  fromLocationId: string;
  toLocationId?: string | null;
  employeeId?: string | null;
  effectiveAtLocal: string;
  note?: string | null;
};

export type RecordHandoverResult =
  | { ok: true; movementId: string; replayed: boolean }
  | { ok: false; message: string };

function isHandoverType(value: string): value is HandoverType {
  return (HANDOVER_TYPES as readonly string[]).includes(value);
}

function asTrimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function parseQuantity(value: number | string): number {
  if (typeof value === "number") return value;
  if (typeof value === "string" && value.trim() !== "") {
    return Number(value);
  }
  return Number.NaN;
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function readSubmission(requestId: string) {
  const [row] = await db
    .select()
    .from(movementSubmissions)
    .where(eq(movementSubmissions.requestId, requestId))
    .limit(1);
  return row ?? null;
}

async function waitForSubmission(requestId: string) {
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const row = await readSubmission(requestId);
    if (!row) return null;
    if (row.movementId) return row;
    await sleep(50);
  }
  return readSubmission(requestId);
}

async function claimSubmission(requestId: string, userId: string) {
  try {
    await db.insert(movementSubmissions).values({
      requestId,
      userId,
      movementId: null,
      createdAt: new Date(),
    });
    return { claimed: true as const, row: null };
  } catch {
    const existing = await waitForSubmission(requestId);
    return { claimed: false as const, row: existing };
  }
}

async function releaseSubmission(requestId: string) {
  await db
    .delete(movementSubmissions)
    .where(eq(movementSubmissions.requestId, requestId));
}

async function finishSubmission(requestId: string, movementId: string) {
  await db
    .update(movementSubmissions)
    .set({ movementId })
    .where(eq(movementSubmissions.requestId, requestId));
}

async function movementExists(movementId: string) {
  const [row] = await db
    .select({ id: movements.id })
    .from(movements)
    .where(eq(movements.id, movementId))
    .limit(1);
  return Boolean(row);
}

function validateInput(input: RecordHandoverInput): {
  requestId: string;
  type: HandoverType;
  itemId: string;
  quantity: number;
  fromLocationId: string;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  note: string | null;
} {
  const requestId = asTrimmed(input.requestId);
  if (!REQUEST_ID.test(requestId)) {
    throw new MovementError("invalid_input", "This handover is missing a request id.");
  }

  const type = asTrimmed(input.type);
  if (!isHandoverType(type)) {
    throw new MovementError("invalid_input", "Choose move, return, or used.");
  }

  const itemId = asTrimmed(input.itemId);
  if (!itemId) {
    throw new MovementError("invalid_input", "Item is required.");
  }

  const quantity = parseQuantity(input.quantity);
  if (!Number.isInteger(quantity) || quantity <= 0) {
    throw new MovementError(
      "invalid_input",
      "Quantity must be a whole number greater than zero.",
    );
  }

  const fromLocationId = asTrimmed(input.fromLocationId);
  if (!fromLocationId) {
    throw new MovementError("invalid_input", "Source location is required.");
  }

  const toLocationId = asTrimmed(input.toLocationId ?? "") || null;
  if (type === "move" && !toLocationId) {
    throw new MovementError("invalid_input", "Destination is required.");
  }
  if (type === "return" && !toLocationId) {
    throw new MovementError("invalid_input", "Warehouse is required.");
  }
  if (type === "use" && toLocationId) {
    throw new MovementError(
      "invalid_input",
      "Used stock does not go to another location.",
    );
  }

  const employeeId = asTrimmed(input.employeeId ?? "") || null;
  const local = asTrimmed(input.effectiveAtLocal);
  let effectiveAt: Date;
  try {
    effectiveAt = zonedDateTimeToUtc(local, getAppTimezone());
  } catch {
    throw new MovementError("invalid_input", "Choose a valid movement date.");
  }

  const note =
    input.note == null ? null : typeof input.note === "string" ? input.note : null;
  if (input.note != null && typeof input.note !== "string") {
    throw new MovementError("invalid_input", "The note must be text.");
  }

  return {
    requestId,
    type,
    itemId,
    quantity,
    fromLocationId,
    toLocationId,
    employeeId,
    effectiveAt,
    note,
  };
}

async function saveHandover(
  actorUserId: string,
  input: ReturnType<typeof validateInput>,
): Promise<MovementRecord> {
  const afterSave: MovementWriteOptions = {
    afterSave: async (tx, record) => {
      await logActivity(tx, {
        actorUserId,
        action: "movement.record",
        entityType: "movement",
        entityId: record.id,
        details: {
          type: record.type,
          itemId: record.itemId,
          quantity: record.quantity,
        },
      });
    },
  };
  if (input.type === "move") {
    return move(
      actorUserId,
      {
        itemId: input.itemId,
        quantity: input.quantity,
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId!,
        employeeId: input.employeeId,
        effectiveAt: input.effectiveAt,
        note: input.note,
      },
      afterSave,
    );
  }
  if (input.type === "return") {
    return returnItem(
      actorUserId,
      {
        itemId: input.itemId,
        quantity: input.quantity,
        fromLocationId: input.fromLocationId,
        toLocationId: input.toLocationId!,
        employeeId: input.employeeId,
        effectiveAt: input.effectiveAt,
        note: input.note,
      },
      afterSave,
    );
  }
  return recordUse(
    actorUserId,
    {
      itemId: input.itemId,
      quantity: input.quantity,
      fromLocationId: input.fromLocationId,
      employeeId: input.employeeId,
      effectiveAt: input.effectiveAt,
      note: input.note,
    },
    afterSave,
  );
}

export async function recordHandover(
  input: RecordHandoverInput,
): Promise<RecordHandoverResult> {
  try {
    await assertSameOriginRequest();
    const actor = await requirePermission("movements.record");
    const parsed = validateInput(input);

    const claim = await claimSubmission(parsed.requestId, actor.id);
    if (!claim.claimed) {
      if (claim.row?.userId && claim.row.userId !== actor.id) {
        return { ok: false, message: "This handover is already being saved." };
      }
      if (claim.row?.movementId && (await movementExists(claim.row.movementId))) {
        return {
          ok: true,
          movementId: claim.row.movementId,
          replayed: true,
        };
      }
      return {
        ok: false,
        message: "This handover is already being saved. Wait a moment.",
      };
    }

    try {
      const record = await saveHandover(actor.id, parsed);
      await finishSubmission(parsed.requestId, record.id);
      revalidatePath("/");
      revalidatePath("/move");
      revalidatePath("/equipment");
      return { ok: true, movementId: record.id, replayed: false };
    } catch (error) {
      await releaseSubmission(parsed.requestId);
      throw error;
    }
  } catch (error) {
    if (error instanceof CrossSiteRequestError) {
      return { ok: false, message: error.message };
    }
    if (isAuthError(error)) {
      return { ok: false, message: error.message };
    }
    if (error instanceof MovementError) {
      return { ok: false, message: error.message };
    }
    return {
      ok: false,
      message: "The handover could not be saved. Try again.",
    };
  }
}
