import { activityLog } from "@/db/schema";
import type { Database } from "@/db";
import type { ActivityAction } from "@/lib/activity-format";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

export type ActivityWriter = Database | Transaction;

export type ActivityInput = {
  actorUserId?: string | null;
  action: ActivityAction;
  entityType: string;
  entityId?: string | null;
  details?: unknown;
};

function serializeDetails(details: unknown): string | null {
  if (details === undefined || details === null) {
    return null;
  }
  if (typeof details === "string") {
    return details;
  }
  return JSON.stringify(details);
}

/**
 * Append one activity log row. Pass a transaction when the change and the
 * log entry must commit together.
 */
export async function logActivity(
  writer: ActivityWriter,
  input: ActivityInput,
): Promise<void> {
  await writer.insert(activityLog).values({
    id: crypto.randomUUID(),
    actorUserId: input.actorUserId ?? null,
    action: input.action,
    entityType: input.entityType,
    entityId: input.entityId ?? null,
    details: serializeDetails(input.details),
    createdAt: new Date(),
  });
}
