export type LedgerEvent = {
  id: string;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
};

export type LedgerState = {
  locationId: string | null;
  employeeId: string | null;
  lastMovedAt: Date | null;
};

export type LedgerFailure = {
  event: LedgerEvent;
  /** Where the subject really was when the event says it left `fromLocationId`. */
  actualLocationId: string | null;
};

const EMPTY_STATE: LedgerState = {
  locationId: null,
  employeeId: null,
  lastMovedAt: null,
};

/**
 * Fixed order for movements that share an effective time:
 * effective time, then recorded time, then id.
 * SQL reads use the same order when they pick the last movement.
 */
export function compareLedgerEvents(a: LedgerEvent, b: LedgerEvent): number {
  const byEffective = a.effectiveAt.getTime() - b.effectiveAt.getTime();
  if (byEffective !== 0) return byEffective;
  const byRecorded = a.recordedAt.getTime() - b.recordedAt.getTime();
  if (byRecorded !== 0) return byRecorded;
  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/** Each movement must start where the previous one ended, because a subject is in one place at a time. */
export function replayLedger(events: LedgerEvent[]): {
  state: LedgerState;
  failure: LedgerFailure | null;
} {
  let state = EMPTY_STATE;
  for (const event of [...events].sort(compareLedgerEvents)) {
    if (event.fromLocationId !== state.locationId) {
      return { state, failure: { event, actualLocationId: state.locationId } };
    }
    state = {
      locationId: event.toLocationId,
      employeeId: event.toLocationId ? event.employeeId : null,
      lastMovedAt: event.effectiveAt,
    };
  }
  return { state, failure: null };
}

/** Who had the item just before a movement, so a correction can give it back to them. */
export function holderBefore(events: LedgerEvent[], movementId: string): string | null {
  const ordered = [...events].sort(compareLedgerEvents);
  const index = ordered.findIndex((event) => event.id === movementId);
  return index > 0 ? ordered[index - 1]!.employeeId : null;
}
