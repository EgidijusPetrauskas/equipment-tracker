import { and, desc, eq, gte, lte, sql } from "drizzle-orm";
import { db } from "@/db";
import { activityLog, user } from "@/db/schema";
import { getI18n } from "@/i18n/server";
import { describeActivity, redactActivityDetails } from "@/lib/activity-format";
import { getAppTimezone } from "@/lib/env";
import { requirePermission } from "@/lib/session";

export const ACTIVITY_PAGE_SIZE = 20;

export type ActivityRow = {
  id: string;
  createdAt: Date;
  actorUserId: string | null;
  actorName: string | null;
  action: string;
  entityType: string;
  sentence: string;
};

function offsetMs(date: Date, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) =>
    Number(parts.find((part) => part.type === type)?.value ?? "0");
  const asUtc = Date.UTC(
    read("year"),
    read("month") - 1,
    read("day"),
    read("hour"),
    read("minute"),
    read("second"),
  );
  return asUtc - date.getTime();
}

export function startOfZonedDay(isoDate: string, timeZone = getAppTimezone()): Date {
  const utcGuess = new Date(`${isoDate}T00:00:00.000Z`);
  return new Date(utcGuess.getTime() - offsetMs(utcGuess, timeZone));
}

export function endOfZonedDay(isoDate: string, timeZone = getAppTimezone()): Date {
  return new Date(startOfZonedDay(isoDate, timeZone).getTime() + 24 * 60 * 60 * 1000 - 1);
}

export async function listActivityEntityTypes(): Promise<string[]> {
  await requirePermission("activity.view");
  const rows = await db
    .selectDistinct({ entityType: activityLog.entityType })
    .from(activityLog);
  return rows.map((row) => row.entityType).sort();
}

export async function listActivity(input: {
  actorUserId?: string;
  entityType?: string;
  from?: Date;
  to?: Date;
  page?: number;
}): Promise<{ rows: ActivityRow[]; total: number; page: number; pageSize: number }> {
  await requirePermission("activity.view");
  const i18n = await getI18n();
  const page = Math.max(1, input.page ?? 1);
  const filters = [];
  if (input.actorUserId) {
    filters.push(eq(activityLog.actorUserId, input.actorUserId));
  }
  if (input.entityType && input.entityType !== "all") {
    filters.push(eq(activityLog.entityType, input.entityType));
  }
  if (input.from) {
    filters.push(gte(activityLog.createdAt, input.from));
  }
  if (input.to) {
    filters.push(lte(activityLog.createdAt, input.to));
  }
  const where = filters.length > 0 ? and(...filters) : undefined;

  const [countRow] = await db
    .select({ total: sql<number>`count(*)` })
    .from(activityLog)
    .where(where);

  const rows = await db
    .select({
      id: activityLog.id,
      createdAt: activityLog.createdAt,
      actorUserId: activityLog.actorUserId,
      actorName: user.name,
      action: activityLog.action,
      entityType: activityLog.entityType,
      details: activityLog.details,
    })
    .from(activityLog)
    .leftJoin(user, eq(activityLog.actorUserId, user.id))
    .where(where)
    .orderBy(desc(activityLog.createdAt), desc(activityLog.id))
    .limit(ACTIVITY_PAGE_SIZE)
    .offset((page - 1) * ACTIVITY_PAGE_SIZE);

  return {
    rows: rows.map((row) => ({
      id: row.id,
      createdAt: row.createdAt,
      actorUserId: row.actorUserId,
      actorName: row.actorName,
      action: row.action,
      entityType: row.entityType,
      sentence: describeActivity(i18n, {
        actorName: row.actorName,
        action: row.action,
        entityType: row.entityType,
        details: redactActivityDetails(row.details),
      }),
    })),
    total: Number(countRow?.total ?? 0),
    page,
    pageSize: ACTIVITY_PAGE_SIZE,
  };
}
