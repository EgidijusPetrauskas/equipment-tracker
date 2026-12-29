import { createReadStream } from "node:fs";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import ExcelJS from "exceljs";
import type { ReportQuery } from "@/app/reports/params";
import { movementTypeLabel } from "@/lib/format";
import { getAppTimezone } from "@/lib/env";
import type { MovementRow, PlacedRow } from "@/lib/placements";
import { text } from "@/lib/text";

const EURO_FORMAT = '€#,##0.00';
const DATE_TIME_FORMAT = "yyyy-mm-dd hh:mm";
const HEADER_ROWS = [{ state: "frozen" as const, ySplit: 1 }];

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

function euroValue(value: string | null): number | null {
  if (value == null || value === "") return null;
  const amount = Number(value);
  return Number.isFinite(amount) ? amount : null;
}

type CellValue = string | Date | number | null;

/** One sheet of the file. `cells` returns the values in the order of `columns`. */
type SheetPlan<Row> = {
  name: string;
  columns: readonly string[];
  widths: readonly number[];
  header: string;
  cells: (row: Row) => CellValue[];
};

export type ReportWorkbookInput = {
  query: ReportQuery;
  equipment: PlacedRow[];
  employees: PlacedRow[];
  movements: AsyncIterable<MovementRow[]>;
  timeZone?: string;
};

function writeCell(cell: ExcelJS.Cell, value: CellValue) {
  if (typeof value === "string") {
    cell.value = excelSafeText(value);
    return;
  }
  cell.value = value;
  if (value instanceof Date) cell.numFmt = DATE_TIME_FORMAT;
  if (typeof value === "number") cell.numFmt = EURO_FORMAT;
}

async function writeSheet<Row>(
  workbook: ExcelJS.stream.xlsx.WorkbookWriter,
  plan: SheetPlan<Row>,
  batches: Iterable<Row[]> | AsyncIterable<Row[]>,
) {
  const sheet = workbook.addWorksheet(plan.name, { views: HEADER_ROWS });
  sheet.columns = plan.columns.map((header, index) => ({
    header,
    key: header,
    width: plan.widths[index],
  }));
  const headerRow = sheet.getRow(1);
  headerRow.font = { bold: true };
  headerRow.alignment = { vertical: "middle" };
  headerRow.commit();
  sheet.autoFilter = {
    from: { row: 1, column: 1 },
    to: { row: 1, column: plan.columns.length },
  };
  sheet.headerFooter.oddHeader = plan.header;
  sheet.headerFooter.oddFooter = "&R&P / &N";

  for await (const rows of batches) {
    for (const row of rows) {
      const excelRow = sheet.addRow([]);
      plan.cells(row).forEach((value, index) => writeCell(excelRow.getCell(index + 1), value));
      excelRow.commit();
    }
  }
  sheet.commit();
}

/** Writes rows to disk as they arrive, so a large report does not have to fit in memory. */
export async function createReportWorkbookFile(input: ReportWorkbookInput): Promise<string> {
  const { query } = input;
  const timeZone = input.timeZone ?? getAppTimezone();
  const when = (value: Date | null) => excelWallClock(value, timeZone);
  const words = text.excel;

  const equipmentSheet: SheetPlan<PlacedRow> = {
    name: words.equipmentSheet,
    columns: words.equipmentColumns,
    widths: [18, 32, 18, 28, 22, 20, 16],
    header: `&L${words.equipmentSheet}: ${query.date}&R${timeZone}`,
    cells: (row) => [
      row.inventoryNumber,
      row.name,
      row.serialNumber,
      row.locationName,
      row.holderName,
      when(row.lastMovedAt),
      euroValue(row.purchaseValue),
    ],
  };
  const employeeSheet: SheetPlan<PlacedRow> = {
    name: words.employeeSheet,
    columns: words.employeeColumns,
    widths: [32, 20, 28, 20],
    header: `&L${words.employeeSheet}: ${query.date}&R${timeZone}`,
    cells: (row) => [row.name, row.phone, row.locationName, when(row.lastMovedAt)],
  };
  const movementSheet: SheetPlan<MovementRow> = {
    name: words.movementSheet,
    columns: words.movementColumns,
    widths: [22, 20, 18, 32, 28, 28, 22, 20, 20, 20, 38, 40],
    header: `&L${words.period(query.from, query.to)}&R${timeZone}`,
    cells: (row) => [
      movementTypeLabel(row.subject, row.type),
      words.subject[row.subject],
      row.inventoryNumber,
      row.subjectName,
      row.fromLocationName,
      row.toLocationName,
      row.employeeName,
      when(row.effectiveAt),
      when(row.recordedAt),
      row.recordedByName,
      row.correctsMovementId,
      row.note,
    ],
  };

  const directory = await mkdtemp(join(tmpdir(), "equipment-report-"));
  const filePath = join(directory, "report.xlsx");
  try {
    const workbook = new ExcelJS.stream.xlsx.WorkbookWriter({
      filename: filePath,
      useStyles: true,
      useSharedStrings: true,
    });
    workbook.creator = "Equipment Tracker";
    workbook.created = new Date();
    workbook.title = words.title(query.date);
    workbook.subject = words.period(query.from, query.to);
    workbook.description = words.description(query.date, query.from, query.to, timeZone);

    await writeSheet(workbook, equipmentSheet, [input.equipment]);
    await writeSheet(workbook, employeeSheet, [input.employees]);
    await writeSheet(workbook, movementSheet, input.movements);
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
