import { expect } from "vitest";
import { MovementError, recordMovement, type MovementInput } from "@/lib/movements";
import type { Subject } from "@/lib/subjects";
import { ids, utc } from "./db-fixture";

type Extra = Partial<Pick<MovementInput, "employeeId" | "note">>;

/** A subject by its short name in `ids`. */
export type Moved = { subject: Subject; id: string };
export const item = (id: string): Moved => ({ subject: "equipment", id });
export const person = (id: string): Moved => ({ subject: "employee", id });

export function record(
  type: MovementInput["type"],
  moved: Moved,
  from: string | null,
  to: string | null,
  at?: string,
  extra: Extra = {},
) {
  return recordMovement(ids.manager, {
    subject: moved.subject,
    subjectId: moved.id,
    type,
    fromLocationId: from,
    toLocationId: to,
    effectiveAt: at ? utc(at) : undefined,
    ...extra,
  });
}

export const place = (moved: Moved, to: string, at?: string, extra?: Extra) =>
  record("receive", moved, null, to, at, extra);

export const move = (moved: Moved, from: string, to: string, at?: string, extra?: Extra) =>
  record("move", moved, from, to, at, extra);

export async function expectMovementError(
  promise: Promise<unknown>,
  code: MovementError["code"],
  message?: RegExp,
) {
  const error = await promise.then(
    () => null,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(MovementError);
  expect((error as MovementError).code).toBe(code);
  if (message) expect((error as MovementError).message).toMatch(message);
}
