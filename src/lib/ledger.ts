export type LedgerEvent = {
  id: string;
  quantity: number;
  fromLocationId: string | null;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAt: Date;
  recordedAt: Date;
};

export type LedgerSnapshot = {
  balances: Map<string, number>;
  holderEmployeeId: string | null;
  lastMovedAt: Date | null;
};

export type LedgerFailure = {
  locationId: string | null;
  reason: "negative" | "individual";
  event: LedgerEvent;
};

/**
 * Fixed order for movements that share an effective time:
 * effective time, then recorded time, then id.
 * SQL balance reads use the same order when they pick the last movement.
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

export function sortLedgerEvents<T extends LedgerEvent>(events: T[]): T[] {
  return [...events].sort(compareLedgerEvents);
}

function occupiedLocations(balances: Map<string, number>): string[] {
  return [...balances.entries()]
    .filter(([, quantity]) => quantity > 0)
    .map(([locationId]) => locationId);
}

function totalQuantity(balances: Map<string, number>): number {
  let total = 0;
  for (const quantity of balances.values()) {
    total += quantity;
  }
  return total;
}

export function replayLedger(
  events: LedgerEvent[],
  itemKind: "individual" | "quantity",
  options?: { stopOnFailure?: boolean },
): { snapshot: LedgerSnapshot; failure: LedgerFailure | null } {
  const balances = new Map<string, number>();
  let holderEmployeeId: string | null = null;
  let lastMovedAt: Date | null = null;
  const stopOnFailure = options?.stopOnFailure ?? true;

  for (const event of sortLedgerEvents(events)) {
    if (event.fromLocationId) {
      const current = balances.get(event.fromLocationId) ?? 0;
      const next = current - event.quantity;
      balances.set(event.fromLocationId, next);
      if (next < 0) {
        const failure: LedgerFailure = {
          locationId: event.fromLocationId,
          reason: "negative",
          event,
        };
        if (stopOnFailure) {
          return {
            snapshot: { balances, holderEmployeeId, lastMovedAt },
            failure,
          };
        }
      }
    }

    if (event.toLocationId) {
      const current = balances.get(event.toLocationId) ?? 0;
      balances.set(event.toLocationId, current + event.quantity);
    }

    lastMovedAt = event.effectiveAt;

    if (itemKind === "individual") {
      const total = totalQuantity(balances);
      const occupied = occupiedLocations(balances);
      const overfilled = [...balances.values()].some((quantity) => quantity > 1);
      if (total > 1 || occupied.length > 1 || overfilled || total < 0) {
        const failure: LedgerFailure = {
          locationId: occupied[0] ?? event.toLocationId ?? event.fromLocationId,
          reason: "individual",
          event,
        };
        if (stopOnFailure) {
          return {
            snapshot: { balances, holderEmployeeId, lastMovedAt },
            failure,
          };
        }
      }
      holderEmployeeId = total === 1 ? event.employeeId : null;
    }
  }

  for (const [locationId, quantity] of balances) {
    if (quantity < 0) {
      return {
        snapshot: { balances, holderEmployeeId, lastMovedAt },
        failure: {
          locationId,
          reason: "negative",
          event: events[events.length - 1]!,
        },
      };
    }
    if (quantity === 0) {
      balances.delete(locationId);
    }
  }

  return {
    snapshot: { balances, holderEmployeeId, lastMovedAt },
    failure: null,
  };
}
