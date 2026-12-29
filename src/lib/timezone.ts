import { getAppTimezone } from "@/lib/env";

const CALENDAR_DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

export type CalendarDay = string;

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

export function isCalendarDay(value: string): value is CalendarDay {
  const match = CALENDAR_DAY.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const probe = new Date(Date.UTC(year, month - 1, day));
  return (
    probe.getUTCFullYear() === year &&
    probe.getUTCMonth() === month - 1 &&
    probe.getUTCDate() === day
  );
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23",
  });
  const parts = formatter.formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find((entry) => entry.type === type);
    if (!part) {
      throw new Error(`Could not read ${type} in timezone ${timeZone}.`);
    }
    return Number(part.value);
  };
  return {
    year: read("year"),
    month: read("month"),
    day: read("day"),
    hour: read("hour"),
    minute: read("minute"),
    second: read("second"),
  };
}

function zonedLocalToUtc(
  timeZone: string,
  year: number,
  month: number,
  day: number,
  hour: number,
  minute: number,
  second: number,
  millisecond: number,
): Date {
  const wanted = Date.UTC(year, month - 1, day, hour, minute, second, millisecond);
  let utc = wanted;
  for (let i = 0; i < 4; i += 1) {
    const shown = zonedParts(new Date(utc), timeZone);
    const shownAsUtc = Date.UTC(
      shown.year,
      shown.month - 1,
      shown.day,
      shown.hour,
      shown.minute,
      shown.second,
      millisecond,
    );
    const delta = wanted - shownAsUtc;
    if (delta === 0) {
      return new Date(utc);
    }
    utc += delta;
  }
  return new Date(utc);
}

function parseCalendarDay(day: string): { year: number; month: number; day: number } {
  if (!isCalendarDay(day)) {
    throw new Error("Use a calendar date in YYYY-MM-DD form.");
  }
  const [year, month, date] = day.split("-").map(Number);
  return { year, month, day: date };
}

export function startOfDayInAppTimezone(
  day: string,
  timeZone = getAppTimezone(),
): Date {
  const parts = parseCalendarDay(day);
  return zonedLocalToUtc(timeZone, parts.year, parts.month, parts.day, 0, 0, 0, 0);
}

/** Last millisecond of the calendar day in APP_TIMEZONE, including DST changes. */
export function endOfDayInAppTimezone(
  day: string,
  timeZone = getAppTimezone(),
): Date {
  const parts = parseCalendarDay(day);
  return zonedLocalToUtc(
    timeZone,
    parts.year,
    parts.month,
    parts.day,
    23,
    59,
    59,
    999,
  );
}

export function resolveAsOfInstant(value: Date | string): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Choose a valid date.");
    }
    return value;
  }
  if (isCalendarDay(value)) {
    return endOfDayInAppTimezone(value);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Choose a valid date.");
  }
  return parsed;
}

export function resolvePeriodStart(value: Date | string): Date {
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new Error("Choose a valid start date.");
    }
    return value;
  }
  if (isCalendarDay(value)) {
    return startOfDayInAppTimezone(value);
  }
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) {
    throw new Error("Choose a valid start date.");
  }
  return parsed;
}

export function resolvePeriodEnd(value: Date | string): Date {
  return resolveAsOfInstant(value);
}
