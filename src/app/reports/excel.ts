import { createReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ExcelJS from "exceljs";
import type { ReportQuery } from "@/app/reports/params";
import { getAppTimezone } from "@/lib/env";
import { cellLabel, formatMonth, type MonthReport } from "@/lib/month-report";
import type { I18n } from "@/i18n";
import { fill } from "@/i18n/text";

const DATE_FORMAT = "yyyy-mm-dd";
const FROZEN_HEADER = [{ state: "frozen" as const, ySplit: 1, xSplit: 1 }];

type ZonedParts = {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
};

const wallClockFormatters = new Map<string, Intl.DateTimeFormat>();

function wallClockFormatter(timeZone: string): Intl.DateTimeFormat {
  const cached = wallClockFormatters.get(timeZone);
  if (cached) return cached;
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
  wallClockFormatters.set(timeZone, formatter);
  return formatter;
}

function zonedParts(instant: Date, timeZone: string): ZonedParts {
  const parts = wallClockFormatter(timeZone).formatToParts(instant);
  const read = (type: Intl.DateTimeFormatPartTypes) => {
    const part = parts.find((entry) => entry.type === type);
    if (!part) throw new Error(`Could not read ${type} in timezone ${timeZone}.`);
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

/**
 * Excel stores timezone-naive serials. Write the APP_TIMEZONE wall clock so
 * the accountant sees the same local time as the screens.
 */
export function excelWallClock(
  instant: Date | null | undefined,
  timeZone = getAppTimezone(),
): Date | null {
  if (!instant) return null;
  const parts = zonedParts(instant, timeZone);
  return new Date(
    Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute, parts.second),
  );
}

const PHONE_NUMBER = /^\+[\d\s()-]+$/;

/**
 * Text that looks like a formula gets a leading apostrophe, so it stays text if the sheet
 * is edited or saved as CSV. Excel shows that apostrophe, so phone numbers are left alone.
 */
export function excelSafeText(value: string | null | undefined): string {
  if (value == null) return "";
  if (/^[=+\-@]/.test(value) && !PHONE_NUMBER.test(value)) {
    return `'${value}`;
  }
  return value;
}

/** A calendar day as an Excel date, with no time of day. */
export function excelCalendarDay(day: string): Date {
  const [year, month, date] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, date));
}

function writeText(cell: ExcelJS.Cell, value: string) {
  cell.value = excelSafeText(value);
}

export type ReportWorkbookInput = {
  /** The language of whoever downloads the file. */
  i18n: I18n;
  query: ReportQuery;
  report: MonthReport;
  timeZone?: string;
};

async function writeDaysSheet(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  name: string,
  firstColumn: string,
  report: MonthReport,
  t: I18n["t"],
) {
  const sheet = workbook.addWorksheet(name, { views: FROZEN_HEADER });
  const headers = [firstColumn, ...report.subjects.map((subject) => subject.label)];
  sheet.columns = headers.map((header, index) => ({
    header: excelSafeText(header),
    width: index === 0 ? 14 : 28,
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.commit();

  report.days.forEach((day, dayIndex) => {
    const row = sheet.addRow([]);
    const dateCell = row.getCell(1);
    dateCell.value = excelCalendarDay(day);
    dateCell.numFmt = DATE_FORMAT;
    report.subjects.forEach((_, subjectIndex) => {
      const label = cellLabel(t, report.cells[dayIndex]?.[subjectIndex] ?? null);
      if (label) writeText(row.getCell(subjectIndex + 2), label);
    });
    row.commit();
  });
  sheet.commit();
}

async function writeCountsSheet(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  report: MonthReport,
  withRepair: boolean,
  words: I18n["t"]["excel"],
) {
  const sheet = workbook.addWorksheet(words.countsSheet, { views: FROZEN_HEADER });
  const headers = [
    words.equipmentColumn,
    ...report.sites.map((site) => site.name),
    ...(withRepair ? [words.repairDays] : []),
  ];
  sheet.columns = headers.map((header, index) => ({
    header: excelSafeText(header),
    width: index === 0 ? 32 : 16,
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.commit();

  report.subjects.forEach((subject, subjectIndex) => {
    const row = sheet.addRow([]);
    writeText(row.getCell(1), subject.label);
    report.sites.forEach((_, siteIndex) => {
      const cell = row.getCell(siteIndex + 2);
      cell.value = report.siteDays[subjectIndex]?.[siteIndex] ?? 0;
      cell.numFmt = "0";
    });
    if (withRepair) {
      const cell = row.getCell(report.sites.length + 2);
      cell.value = report.repairDays[subjectIndex] ?? 0;
      cell.numFmt = "0";
    }
    row.commit();
  });
  sheet.commit();
}

/** Writes the month tables to disk, so a large report does not have to fit in memory. */
export async function createReportWorkbookFile(input: ReportWorkbookInput): Promise<string> {
  const { query, report, i18n } = input;
  const { t } = i18n;
  const timeZone = input.timeZone ?? getAppTimezone();
  const words = t.excel;
  const monthLabel = formatMonth(query.month, i18n.locale === "lt" ? "lt-LT" : "en-GB");
  const employees = query.view === "employees";

  const directory = await mkdtemp(join(tmpdir(), "equipment-report-"));
  const filePath = join(directory, "report.xlsx");
  try {
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      filename: filePath,
      useStyles: true,
      useSharedStrings: true,
    });
    workbook.creator = t.app.name;
    workbook.created = new Date();
    workbook.title =
      query.view === "repairs"
        ? fill(words.repairsTitle, { month: monthLabel })
        : employees
          ? fill(words.employeesTitle, { month: monthLabel })
          : fill(words.title, { month: monthLabel });
    workbook.description = fill(words.description, { month: monthLabel, timeZone });

    if (employees) {
      await writeDaysSheet(workbook, words.employeeDaysSheet, words.dayColumn, report, t);
    } else {
      await writeDaysSheet(workbook, words.daysSheet, words.dayColumn, report, t);
      await writeCountsSheet(workbook, report, true, words);
    }
    await workbook.commit();
    return filePath;
  } catch (error) {
    await removeReportWorkbookFile(filePath);
    throw error;
  }
}

export async function removeReportWorkbookFile(filePath: string): Promise<void> {
  await rm(dirname(filePath), { recursive: true, force: true });
}

export function openReportWorkbookFile(filePath: string) {
  return createReadStream(filePath);
}
