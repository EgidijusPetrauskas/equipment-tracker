import { createReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ExcelJS from "exceljs";
import { movementTypeLabel } from "@/lib/format";
import { getAppTimezone } from "@/lib/env";
import type { LocationBalance, MovementHistoryRow } from "@/lib/balances";
import type { ReportQuery } from "@/app/reports/params";

export const LOCATION_SHEET_NAME = "Locations on date";
export const MOVEMENT_SHEET_NAME = "Movements";

/** Exact column order from the build plan. */
export const LOCATION_COLUMNS = [
  "Inventory number",
  "Name",
  "Serial number",
  "Location",
  "Employee",
  "Quantity",
  "Unit",
  "Last moved",
  "Purchase value",
] as const;

export const MOVEMENT_COLUMNS = [
  "Type",
  "Inventory number",
  "Name",
  "Quantity",
  "Unit",
  "From",
  "To",
  "Employee",
  "Happened at",
  "Entered at",
  "Entered by",
  "Corrects",
  "Note",
] as const;

const LOCATION_WIDTHS = [18, 32, 18, 28, 22, 12, 10, 20, 16];
const MOVEMENT_WIDTHS = [22, 18, 32, 12, 10, 28, 28, 22, 20, 20, 20, 38, 40];

const EURO_FORMAT = '€#,##0.00';
const DATE_TIME_FORMAT = "yyyy-mm-dd hh:mm";
const INTEGER_FORMAT = "0";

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
    Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    ),
  );
}

/**
 * Keep text readable while stopping Excel from treating it as a formula.
 * A leading apostrophe is Excel's text marker and is not shown in the cell.
 */
export function excelSafeText(value: string | null | undefined): string {
  if (value == null) return "";
  if (/^[=+\-@]/.test(value)) {
    return `'${value}`;
  }
  return value;
}

function euroValue(value: string | null): number | null {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

function applyHeader(sheet: ExcelJS.Worksheet, columns: readonly string[], widths: number[]) {
  sheet.columns = columns.map((header, index) => ({
    header,
    key: header,
    width: widths[index] ?? 16,
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle" };
  headerRow.commit?.();
  try {
    sheet.views = [{ state: "frozen", ySplit: 1 }];
  } catch {
    // Streaming worksheets take frozen views when the sheet is created.
  }
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: columns.length },
  };
}

function writeText(cell: ExcelJS.Cell, value: string | null | undefined) {
  cell.value = excelSafeText(value);
}

function writeNumber(cell: ExcelJS.Cell, value: number, format: string) {
  cell.value = value;
  cell.numFmt = format;
}

function writeDate(cell: ExcelJS.Cell, value: Date | null) {
  if (!value) {
    cell.value = null;
    return;
  }
  cell.value = value;
  cell.numFmt = DATE_TIME_FORMAT;
}

function fillLocationSheet(
  sheet: ExcelJS.Worksheet,
  rows: LocationBalance[],
  query: ReportQuery,
  timeZone: string,
  streamRows = false,
) {
  applyHeader(sheet, LOCATION_COLUMNS, LOCATION_WIDTHS);
  sheet.headerFooter.oddHeader = `&LLocations on ${query.date}&R${timeZone}`;
  sheet.headerFooter.oddFooter =
    "&LPurchase value for quantity items is per unit.&RPage &P of &N";

  for (const row of rows) {
    const excelRow = sheet.addRow([]);
    writeText(excelRow.getCell(1), row.inventoryNumber);
    writeText(excelRow.getCell(2), row.name);
    writeText(excelRow.getCell(3), row.serialNumber);
    writeText(excelRow.getCell(4), row.locationName);
    writeText(excelRow.getCell(5), row.employeeName);
    writeNumber(excelRow.getCell(6), row.quantity, INTEGER_FORMAT);
    writeText(excelRow.getCell(7), row.unit);
    writeDate(excelRow.getCell(8), excelWallClock(row.lastMovedAt, timeZone));
    const purchase = euroValue(row.purchaseValue);
    if (purchase == null) {
      excelRow.getCell(9).value = null;
    } else {
      writeNumber(excelRow.getCell(9), purchase, EURO_FORMAT);
    }
    if (streamRows) excelRow.commit();
  }
}

function writeMovementRow(
  sheet: ExcelJS.Worksheet,
  row: MovementHistoryRow,
  timeZone: string,
  streamRows: boolean,
) {
  const excelRow = sheet.addRow([]);
  writeText(excelRow.getCell(1), movementTypeLabel(row.type));
  writeText(excelRow.getCell(2), row.inventoryNumber);
  writeText(excelRow.getCell(3), row.itemName);
  writeNumber(excelRow.getCell(4), row.quantity, INTEGER_FORMAT);
  writeText(excelRow.getCell(5), row.unit);
  writeText(excelRow.getCell(6), row.fromLocationName);
  writeText(excelRow.getCell(7), row.toLocationName);
  writeText(excelRow.getCell(8), row.employeeName);
  writeDate(excelRow.getCell(9), excelWallClock(row.effectiveAt, timeZone));
  writeDate(excelRow.getCell(10), excelWallClock(row.recordedAt, timeZone));
  writeText(excelRow.getCell(11), row.recordedByName);
  writeText(excelRow.getCell(12), row.correctsMovementId);
  writeText(excelRow.getCell(13), row.note);
  if (streamRows) excelRow.commit();
}

function fillMovementSheet(
  sheet: ExcelJS.Worksheet,
  rows: MovementHistoryRow[],
  query: ReportQuery,
  timeZone: string,
  streamRows = false,
) {
  applyHeader(sheet, MOVEMENT_COLUMNS, MOVEMENT_WIDTHS);
  sheet.headerFooter.oddHeader = `&LMovements ${query.from} to ${query.to}&R${timeZone}`;
  sheet.headerFooter.oddFooter = "&LIncludes corrections and entry dates.&RPage &P of &N";

  for (const row of rows) {
    writeMovementRow(sheet, row, timeZone, streamRows);
  }
}

export async function buildReportWorkbook(input: {
  query: ReportQuery;
  locations: LocationBalance[];
  movements: MovementHistoryRow[];
  timeZone?: string;
}): Promise<ExcelJS.Workbook> {
  const timeZone = input.timeZone ?? getAppTimezone();
  const workbook = new ExcelJS.Workbook();
  workbook.creator = "Equipment Tracker";
  workbook.created = new Date();
  workbook.title = `Locations on ${input.query.date}`;
  workbook.subject = `Movements from ${input.query.from} to ${input.query.to}`;
  workbook.description =
    `Locations at the end of ${input.query.date} in ${timeZone}. ` +
    `Movements from ${input.query.from} to ${input.query.to}. ` +
    "Purchase value for quantity items is per unit.";

  const frozen = { views: [{ state: "frozen" as const, ySplit: 1 }] };
  const locationSheet = workbook.addWorksheet(LOCATION_SHEET_NAME, frozen);
  fillLocationSheet(locationSheet, input.locations, input.query, timeZone);

  const movementSheet = workbook.addWorksheet(MOVEMENT_SHEET_NAME, frozen);
  fillMovementSheet(movementSheet, input.movements, input.query, timeZone);

  return workbook;
}

async function writeStreamingWorkbookToFile(input: {
  query: ReportQuery;
  locations: LocationBalance[];
  movements:
    | MovementHistoryRow[]
    | AsyncIterable<MovementHistoryRow[]>;
  timeZone: string;
}): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "equipment-report-"));
  const filePath = join(directory, "report.xlsx");
  const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
    filename: filePath,
    useStyles: true,
    useSharedStrings: true,
  });
  workbook.creator = "Equipment Tracker";
  workbook.created = new Date();
  workbook.title = `Locations on ${input.query.date}`;
  workbook.subject = `Movements from ${input.query.from} to ${input.query.to}`;
  workbook.description =
    `Locations at the end of ${input.query.date} in ${input.timeZone}. ` +
    `Movements from ${input.query.from} to ${input.query.to}. ` +
    "Purchase value for quantity items is per unit.";

  const frozen = { views: [{ state: "frozen" as const, ySplit: 1 }] };
  const locationSheet = workbook.addWorksheet(LOCATION_SHEET_NAME, frozen);
  fillLocationSheet(locationSheet, input.locations, input.query, input.timeZone, true);
  locationSheet.commit();

  const movementSheet = workbook.addWorksheet(MOVEMENT_SHEET_NAME, frozen);
  applyHeader(movementSheet, MOVEMENT_COLUMNS, MOVEMENT_WIDTHS);
  movementSheet.headerFooter.oddHeader =
    `&LMovements ${input.query.from} to ${input.query.to}&R${input.timeZone}`;
  movementSheet.headerFooter.oddFooter =
    "&LIncludes corrections and entry dates.&RPage &P of &N";

  if (Array.isArray(input.movements)) {
    for (const row of input.movements) {
      writeMovementRow(movementSheet, row, input.timeZone, true);
    }
  } else {
    for await (const page of input.movements) {
      for (const row of page) {
        writeMovementRow(movementSheet, row, input.timeZone, true);
      }
    }
  }
  movementSheet.commit();

  await workbook.commit();
  return filePath;
}

async function readAndRemoveWorkbook(filePath: string): Promise<Buffer> {
  const { readFile } = await import("node:fs/promises");
  try {
    return await readFile(filePath);
  } finally {
    await rm(dirname(filePath), { recursive: true, force: true });
  }
}

export async function buildReportWorkbookBuffer(input: {
  query: ReportQuery;
  locations: LocationBalance[];
  movements: MovementHistoryRow[];
  timeZone?: string;
}): Promise<Buffer> {
  const filePath = await writeStreamingWorkbookToFile({
    query: input.query,
    locations: input.locations,
    movements: input.movements,
    timeZone: input.timeZone ?? getAppTimezone(),
  });
  return readAndRemoveWorkbook(filePath);
}

export async function buildReportWorkbookFromPages(input: {
  query: ReportQuery;
  locations: LocationBalance[];
  movements: AsyncIterable<MovementHistoryRow[]>;
  timeZone?: string;
}): Promise<Buffer> {
  const filePath = await writeStreamingWorkbookToFile({
    query: input.query,
    locations: input.locations,
    movements: input.movements,
    timeZone: input.timeZone ?? getAppTimezone(),
  });
  return readAndRemoveWorkbook(filePath);
}

export async function createReportWorkbookFile(input: {
  query: ReportQuery;
  locations: LocationBalance[];
  movements: AsyncIterable<MovementHistoryRow[]>;
  timeZone?: string;
}): Promise<string> {
  return writeStreamingWorkbookToFile({
    query: input.query,
    locations: input.locations,
    movements: input.movements,
    timeZone: input.timeZone ?? getAppTimezone(),
  });
}

export async function removeReportWorkbookFile(filePath: string): Promise<void> {
  await rm(dirname(filePath), { recursive: true, force: true });
}

export function openReportWorkbookFile(filePath: string) {
  return createReadStream(filePath);
}
