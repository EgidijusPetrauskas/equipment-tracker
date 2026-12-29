"use server";

import { eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { db } from "@/db";
import { movementSubmissions, movements } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { isAuthError } from "@/lib/auth-errors";
import { getAppTimezone } from "@/lib/env";
import { MovementError, recordMovement } from "@/lib/movements";
import { requirePermission } from "@/lib/session";
import {
  isSubject,
  RECORDED_TYPES,
  subjectHref,
  type RecordedType,
  type Subject,
} from "@/lib/subjects";
import { text } from "@/lib/text";
import { zonedDateTimeToUtc } from "./datetime";
import { assertSameOriginRequest, CrossSiteRequestError } from "./guard";

const REQUEST_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export type RecordHandoverInput = {
  requestId: string;
  subject: string;
  subjectId: string;
  type: string;
  /** Empty when the item or employee has no site yet. */
  fromLocationId?: string | null;
  toLocationId?: string | null;
  employeeId?: string | null;
  effectiveAtLocal: string;
  note?: string | null;
};

export type RecordHandoverResult =
  | { ok: true; movementId: string; replayed: boolean }
  | { ok: false; message: string };

function asTrimmed(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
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

type ParsedHandover = {
  requestId: string;
  subject: Subject;
  subjectId: string;
  type: RecordedType;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  note: string | null;
};

/** Checks the shape of the request. `recordMovement` checks the movement itself. */
function parseHandover(input: RecordHandoverInput): ParsedHandover {
  const requestId = asTrimmed(input.requestId);
  if (!REQUEST_ID.test(requestId)) {
    throw new MovementError("invalid_input", text.move.missingRequest);
  }
  const subject = input.subject;
  const type = isSubject(subject)
    ? RECORDED_TYPES[subject].find((value) => value === input.type)
    : undefined;
  if (!isSubject(subject) || !type) {
    throw new MovementError("invalid_input", text.movementErrors.badType);
  }

  let effectiveAt: Date;
  try {
    effectiveAt = zonedDateTimeToUtc(asTrimmed(input.effectiveAtLocal), getAppTimezone());
  } catch {
    throw new MovementError("invalid_input", text.movementErrors.badDate);
  }

  return {
    requestId,
    subject,
    subjectId: asTrimmed(input.subjectId),
    type,
    fromLocationId: asTrimmed(input.fromLocationId) || null,
    toLocationId: asTrimmed(input.toLocationId) || null,
    employeeId: asTrimmed(input.employeeId) || null,
    effectiveAt,
    note: input.note ?? null,
  };
}

export async function recordHandover(
  input: RecordHandoverInput,
): Promise<RecordHandoverResult> {
  try {
    await assertSameOriginRequest();
    const actor = await requirePermission("movements.record");
    const { requestId, ...movement } = parseHandover(input);

    const claim = await claimSubmission(requestId, actor.id);
    if (!claim.claimed) {
      if (claim.row?.userId && claim.row.userId !== actor.id) {
        return { ok: false, message: text.move.alreadySaving };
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
        message: text.move.alreadySaving,
      };
    }

    try {
      const record = await recordMovement(actor.id, movement, {
        afterSave: async (tx, saved) => {
          await logActivity(tx, {
            actorUserId: actor.id,
            action: "movement.record",
            entityType: "movement",
            entityId: saved.id,
            details: {
              type: saved.type,
              itemId: saved.itemId,
              movedEmployeeId: saved.movedEmployeeId,
            },
          });
        },
      });
      await finishSubmission(requestId, record.id);
      revalidatePath("/");
      revalidatePath("/move");
      for (const path of ["/equipment", "/employees", "/sites"]) revalidatePath(path);
      revalidatePath(subjectHref(movement.subject, movement.subjectId));
      return { ok: true, movementId: record.id, replayed: false };
    } catch (error) {
      await releaseSubmission(requestId);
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
      message: text.move.failed,
    };
  }
}
