import { compareLedgerEvents, type LedgerEvent } from "@/lib/ledger";

/** A movement with the fields that decide whether equipment is in repair. */
export type RepairEvent = LedgerEvent & {
  type: string;
  correctsMovementId: string | null;
};

export type RepairFailure = {
  event: RepairEvent;
  /** What the repair history says at that moment. */
  wasInRepair: boolean;
};

/**
 * Whether a movement changes the repair state, and to what. A correction undoes its original,
 * and undoing an earlier correction restores it.
 */
function repairChange(
  event: RepairEvent,
  byId: Map<string, RepairEvent>,
): "repair" | "repair_done" | null {
  let current = event;
  let undone = false;
  const seen = new Set<string>();
  while (current.type === "correction" && current.correctsMovementId) {
    if (seen.has(current.id)) return null;
    seen.add(current.id);
    const original = byId.get(current.correctsMovementId);
    if (!original) return null;
    current = original;
    undone = !undone;
  }
  if (current.type === "repair") return undone ? "repair_done" : "repair";
  if (current.type === "repair_done") return undone ? "repair" : "repair_done";
  return null;
}

/**
 * Repair follows the same order as movements: effective time, recorded time, then id.
 * Equipment cannot go to repair twice in a row, or come back when it is not in repair.
 */
export function replayRepairs(events: RepairEvent[]): {
  inRepair: boolean;
  since: Date | null;
  failure: RepairFailure | null;
} {
  const byId = new Map(events.map((event) => [event.id, event]));
  let inRepair = false;
  let since: Date | null = null;
  for (const event of [...events].sort(compareLedgerEvents)) {
    const change = repairChange(event, byId);
    if (!change) continue;
    if ((change === "repair") === inRepair) {
      return { inRepair, since, failure: { event, wasInRepair: inRepair } };
    }
    inRepair = change === "repair";
    since = inRepair ? event.effectiveAt : null;
  }
  return { inRepair, since, failure: null };
}
