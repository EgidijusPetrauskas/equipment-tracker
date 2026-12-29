import { replayLedger } from "@/lib/ledger";
import { replayRepairs, type RepairEvent } from "@/lib/repairs";
import { getAppTimezone } from "@/lib/env";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";
import { endOfDayInAppTimezone } from "@/lib/timezone";

const MONTH = /^(\d{4})-(\d{2})$/;

export type MonthCell = {
  locationId: string;
  site: string;
  inRepair: boolean;
};

export type MonthSubject = {
  id: string;
  label: string;
  archived: boolean;
  updatedAt: Date;
  events: RepairEvent[];
  archiveChanges: { at: Date; archived: boolean }[];
};

export type MonthSite = {
  id: string;
  name: string;
};

export type MonthReport = {
  month: string;
  days: string[];
  subjects: { id: string; label: string }[];
  /** One row per day, one cell per subject, in the same order as `subjects`. */
  cells: (MonthCell | null)[][];
  sites: MonthSite[];
  /** Days at each site, in the same order as `sites`. */
  siteDays: number[][];
  repairDays: number[];
};

export function isMonth(value: string): boolean {
  const match = MONTH.exec(value);
  if (!match) return false;
  const month = Number(match[2]);
  return month >= 1 && month <= 12;
}

export function thisMonth(now = new Date(), timeZone = getAppTimezone()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
  })
    .format(now)
    .slice(0, 7);
}

export function daysOfMonth(month: string): string[] {
  if (!isMonth(month)) throw new Error(`Not a month: ${month}`);
  const [year, monthNumber] = month.split("-").map(Number);
  const count = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  return Array.from({ length: count }, (_, index) => {
    const day = String(index + 1).padStart(2, "0");
    return `${month}-${day}`;
  });
}

export function formatMonth(month: string, locale = "en-GB"): string {
  const [year, monthNumber] = month.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, {
    month: "long",
    year: "numeric",
    timeZone: "UTC",
  }).format(new Date(Date.UTC(year, monthNumber - 1, 1)));
}

/** Calendar day of an instant in the company timezone, as YYYY-MM-DD. */
export function dayInTimezone(instant: Date, timeZone = getAppTimezone()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(instant);
}

function eventsUpTo(events: RepairEvent[], asOf: Date): RepairEvent[] {
  return events.filter((event) => event.effectiveAt <= asOf);
}

function archivedAt(subject: MonthSubject, asOf: Date): boolean {
  const changes = subject.archiveChanges
    .filter((change) => change.at <= asOf)
    .sort((a, b) => a.at.getTime() - b.at.getTime());
  if (subject.archiveChanges.length > 0) {
    return changes.length > 0 ? changes.at(-1)!.archived : false;
  }
  return subject.archived && subject.updatedAt <= asOf;
}

function cellAt(
  subject: MonthSubject,
  asOf: Date,
  sites: Map<string, string>,
  withRepair: boolean,
): MonthCell | null {
  if (archivedAt(subject, asOf)) return null;
  const events = eventsUpTo(subject.events, asOf);
  const { state, failure } = replayLedger(events);
  if (failure || !state.locationId) return null;
  const site = sites.get(state.locationId);
  if (!site) return null;
  const inRepair = withRepair ? replayRepairs(events).inRepair : false;
  return { locationId: state.locationId, site, inRepair };
}

/**
 * End of the day, except today, which uses the current moment because the day has not ended.
 * A day after today stays empty.
 */
export function dayAsOf(day: string, now: Date, timeZone = getAppTimezone()): Date | null {
  const today = dayInTimezone(now, timeZone);
  if (day > today) return null;
  if (day === today) return now;
  return endOfDayInAppTimezone(day, timeZone);
}

export function buildMonthReport(input: {
  month: string;
  subjects: MonthSubject[];
  sites: MonthSite[];
  now?: Date;
  timeZone?: string;
  withRepair?: boolean;
  siteId?: string | null;
  repairsOnly?: boolean;
}): MonthReport {
  const now = input.now ?? new Date();
  const timeZone = input.timeZone ?? getAppTimezone();
  const withRepair = input.withRepair ?? false;
  const days = daysOfMonth(input.month);
  const siteNames = new Map(input.sites.map((site) => [site.id, site.name]));
  const asOfDays = days.map((day) => dayAsOf(day, now, timeZone));

  const kept: MonthSubject[] = [];
  const grids: (MonthCell | null)[][] = [];

  for (const subject of input.subjects) {
    const row = asOfDays.map((asOf) =>
      asOf ? cellAt(subject, asOf, siteNames, withRepair) : null,
    );
    if (input.siteId && !row.some((cell) => cell?.locationId === input.siteId)) continue;
    if (input.repairsOnly && !row.some((cell) => cell?.inRepair)) continue;
    if (!row.some((cell) => cell)) continue;
    kept.push(subject);
    grids.push(row);
  }

  const cells = days.map((_, dayIndex) => grids.map((row) => row[dayIndex] ?? null));
  const siteDays = kept.map((_, subjectIndex) =>
    input.sites.map(
      (site) =>
        grids[subjectIndex]!.filter((cell) => cell?.locationId === site.id).length,
    ),
  );
  const repairDays = kept.map(
    (_, subjectIndex) => grids[subjectIndex]!.filter((cell) => cell?.inRepair).length,
  );

  return {
    month: input.month,
    days,
    subjects: kept.map((subject) => ({ id: subject.id, label: subject.label })),
    cells,
    sites: input.sites,
    siteDays,
    repairDays,
  };
}

export function cellLabel(t: Dictionary, cell: MonthCell | null): string {
  if (!cell) return "";
  return cell.inRepair ? fill(t.reports.cell, { site: cell.site }) : cell.site;
}
