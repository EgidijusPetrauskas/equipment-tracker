/**
 * Server-only movement writes. Callers check permissions, then pass the acting user's id.
 * Movements are never edited or deleted.
 *
 * Correction rules:
 * - A correction reverses the original from the original's effective time. Both rows stay visible.
 * - A movement can be corrected only once. Correcting twice is refused.
 * - A correction can itself be corrected. That restores the earlier effect, if later balances still stay at or above zero.
 * - If later movements depend on the original, the correction is refused when any location would go below zero from the original date onward.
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

export async function receive(
  actorUserId: string,
  input: ReceiveInput,
): Promise<MovementRecord> {
  void actorUserId;
  void input;
  throw new MovementError(
    "invalid_input",
    "Receiving equipment is not available yet.",
  );
}

export async function move(
  actorUserId: string,
  input: MoveInput,
): Promise<MovementRecord> {
  void actorUserId;
  void input;
  throw new MovementError(
    "invalid_input",
    "Moving equipment is not available yet.",
  );
}

/** Named returnItem because `return` is a reserved word. */
export async function returnItem(
  actorUserId: string,
  input: ReturnInput,
): Promise<MovementRecord> {
  void actorUserId;
  void input;
  throw new MovementError(
    "invalid_input",
    "Returning equipment is not available yet.",
  );
}

export async function use(
  actorUserId: string,
  input: UseInput,
): Promise<MovementRecord> {
  void actorUserId;
  void input;
  throw new MovementError(
    "invalid_input",
    "Recording used equipment is not available yet.",
  );
}

export async function correct(
  actorUserId: string,
  input: CorrectInput,
): Promise<MovementRecord> {
  void actorUserId;
  void input;
  throw new MovementError(
    "invalid_input",
    "Correcting a movement is not available yet.",
  );
}
