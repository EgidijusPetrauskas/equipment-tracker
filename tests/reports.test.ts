import ExcelJS from "exceljs";
import { makeSignature } from "better-auth/crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/reports/export/route";
import { loadMonthReport, loadReportPage } from "@/app/reports/data";
import {
  createReportWorkbookFile,
  excelCalendarDay,
  excelSafeText,
  removeReportWorkbookFile,
} from "@/app/reports/excel";
import { parseReportQuery } from "@/app/reports/params";
import { createI18n } from "@/i18n";
import { dictionaries } from "@/i18n/dictionaries";
import { cellLabel } from "@/lib/month-report";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";
import { item, move, person, place, record } from "./movement-helpers";

const headerState = {
  current: new Headers(),
};

vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("./next-headers");
  return nextHeaders(() => headerState.current);
});

const accountantId = "22222222-2222-4222-8222-222222222222";
const adminId = "33333333-3333-4333-8333-333333333333";
const lithuanianItemId = "10000000-0000-4000-8000-000000000099";
const formulaItemId = "10000000-0000-4000-8000-000000000098";

async function signSessionCookie(token: string) {
  const secret = process.env.BETTER_AUTH_SECRET!;
  return `${token}.${await makeSignature(token, secret)}`;
}

async function insertUser(
  pool: mysql.Pool,
  input: {
    id: string;
    name: string;
    email: string;
    role: "admin" | "manager" | "accountant";
    twoFactorEnabled?: boolean;
  },
) {
  const now = utc("2026-01-01T00:00:00.000Z");
  await pool.query(
    `insert into \`user\`
      (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
     values (?, ?, ?, 1, ?, ?, ?, 0, ?, 0)`,
    [input.id, input.name, input.email, now, now, input.role, input.twoFactorEnabled ? 1 : 0],
  );
}

async function insertSession(pool: mysql.Pool, userId: string, token: string) {
  const now = new Date();
  const expires = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);
  await pool.query(
    `insert into session (id, expires_at, token, created_at, updated_at, user_id)
     values (?, ?, ?, ?, ?, ?)`,
    [`sess-${userId.slice(0, 8)}`, expires, token, now, now, userId],
  );
}

async function cookieFor(pool: mysql.Pool, userId: string, token: string) {
  await insertSession(pool, userId, token);
  return `better-auth.session_token=${await signSessionCookie(token)}`;
}

async function exportRequest(query: string, cookie?: string) {
  const headers = new Headers();
  if (cookie) headers.set("cookie", cookie);
  headerState.current = headers;
  return GET(new Request(`http://127.0.0.1:43147/reports/export?${query}`, { headers }));
}

async function readWorkbook(buffer: ArrayBuffer | Uint8Array | Buffer) {
  const workbook = new ExcelJS.Workbook();
  const bytes = Buffer.isBuffer(buffer)
    ? buffer
    : Buffer.from(buffer instanceof ArrayBuffer ? new Uint8Array(buffer) : buffer);
  await workbook.xlsx.load(bytes as unknown as ArrayBuffer);
  return workbook;
}

const en = createI18n("en", "Europe/Vilnius");
const lt = createI18n("lt", "Europe/Vilnius");
const words = dictionaries.en.excel;

function reportDayRow(day: string) {
  return Number(day.slice(8)) + 1;
}


async function exportedWorkbook(input: Parameters<typeof parseReportQuery>[0]) {
  const query = parseReportQuery(input, utc("2026-03-15T10:00:00.000Z"));
  const report = await loadMonthReport(query, utc("2026-03-15T10:00:00.000Z"));
  const path = await createReportWorkbookFile({ i18n: en, query, report });
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path);
    return { workbook, report, query };
  } finally {
    await removeReportWorkbookFile(path);
  }
}

async function seedKnownHistory() {
  const jonas = { employeeId: ids.jonas };
  await place(person(ids.jonas), ids.vilnius, "2026-02-01T06:00:00.000Z");
  await place(person(ids.aiste), ids.kaunas, "2026-02-01T06:10:00.000Z");
  await place(item(ids.hammer), ids.warehouse, "2026-02-02T09:00:00.000Z");
  await place(item(ids.grinder), ids.warehouse, "2026-02-02T09:10:00.000Z");
  await move(item(ids.grinder), ids.warehouse, ids.vilnius, "2026-02-10T10:00:00.000Z", jonas);
  await move(item(ids.hammer), ids.warehouse, ids.vilnius, "2026-02-12T11:10:00.000Z", jonas);
  await record("return", item(ids.grinder), ids.vilnius, ids.warehouse, "2026-02-25T16:00:00.000Z");
  await place(item(ids.ladder), ids.kaunas, "2026-02-26T08:00:00.000Z");
  await record("repair", item(ids.ladder), ids.kaunas, null, "2026-02-27T08:00:00.000Z");
  await record("repair_done", item(ids.ladder), ids.kaunas, null, "2026-02-28T08:00:00.000Z");
  await move(person(ids.jonas), ids.vilnius, ids.kaunas, "2026-03-05T06:00:00.000Z");
}

describe("reports export", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    await clearAppTables(pool);
    await seedBaseRecords(pool);
    await insertUser(pool, {
      id: accountantId,
      name: "Petras Accountant",
      email: "accountant@example.local",
      role: "accountant",
    });
    await insertUser(pool, {
      id: adminId,
      name: "Site Admin",
      email: "admin@example.local",
      role: "admin",
      twoFactorEnabled: true,
    });
    await pool.query("update `user` set language = 'en'");
  });

  afterAll(async () => {
    await pool.end();
  });

  it("keeps formula-like text readable and preserves Lithuanian letters", () => {
    expect(excelSafeText("=1+1")).toBe("'=1+1");
    expect(excelSafeText("+A1")).toBe("'+A1");
    expect(excelSafeText("+370 600-00001")).toBe("+370 600-00001");
    expect(excelSafeText("-note")).toBe("'-note");
    expect(excelSafeText("@cmd")).toBe("'@cmd");
    expect(excelSafeText("Žygimantas Ąžuolas")).toBe("Žygimantas Ąžuolas");
  });

  it("writes the day table and the days-per-site table for a month", async () => {
    await seedKnownHistory();
    const { workbook, report } = await exportedWorkbook({ month: "2026-02" });
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      words.daysSheet,
      words.countsSheet,
    ]);
    const days = workbook.getWorksheet(words.daysSheet)!;
    const counts = workbook.getWorksheet(words.countsSheet)!;
    expect(days.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(counts.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(days.getRow(1).getCell(1).value).toBe(words.dayColumn);
    expect(days.getRow(2).getCell(1).value).toEqual(excelCalendarDay("2026-02-01"));
    expect(days.getRow(2).getCell(1).numFmt).toBe("yyyy-mm-dd");

    const hammer = report.subjects.findIndex((row) => row.label.includes("hammer"));
    const ladder = report.subjects.findIndex((row) => row.label.includes("ladder"));
    const feb12 = report.days.indexOf("2026-02-12");
    const feb27 = report.days.indexOf("2026-02-27");
    expect(cellLabel(dictionaries.en, report.cells[feb12]![hammer]!)).toBe("Vilnius office renovation");
    expect(cellLabel(dictionaries.en, report.cells[feb27]![ladder]!)).toBe("Kaunas fit-out · In repair");
    expect(days.getRow(feb27 + 2).getCell(ladder + 2).value).toBe("Kaunas fit-out · In repair");

    const warehouse = report.sites.findIndex((site) => site.name === "Main warehouse");
    expect(counts.getRow(hammer + 2).getCell(warehouse + 2).value).toBe(
      report.siteDays[hammer]![warehouse],
    );
    expect(typeof counts.getRow(2).getCell(2).value).toBe("number");
    expect(counts.getRow(1).getCell(report.sites.length + 2).value).toBe(words.repairDays);
  });

  it("shows only equipment that was in repair, and the employee day table", async () => {
    await seedKnownHistory();
    const repairs = await loadMonthReport(
      parseReportQuery({ month: "2026-02", view: "repairs" }),
      utc("2026-03-15T10:00:00.000Z"),
    );
    expect(repairs.subjects.map((row) => row.label)).toEqual(["EQ-1005 Aluminium ladder"]);

    const { workbook } = await exportedWorkbook({ month: "2026-02", view: "repairs" });
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      words.daysSheet,
      words.countsSheet,
    ]);

    const employees = await exportedWorkbook({ month: "2026-02", view: "employees" });
    expect(employees.workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      words.employeeDaysSheet,
    ]);
    expect(employees.report.subjects.map((row) => row.label)).toEqual([
      "Aiste Kazlauskaite",
      "Jonas Petrauskas",
    ]);
  });

  it("filters by site and by equipment, and pages the columns", async () => {
    await seedKnownHistory();
    const kaunas = await loadReportPage(
      parseReportQuery({ month: "2026-02", location: ids.kaunas }),
      { columnsPage: 1, rowsPage: 1 },
    );
    expect(kaunas.report.subjects.map((row) => row.label)).toEqual(["EQ-1005 Aluminium ladder"]);

    const hammer = await loadMonthReport(
      parseReportQuery({ month: "2026-02", equipment: "hammer" }),
      utc("2026-03-15T10:00:00.000Z"),
    );
    expect(hammer.subjects.map((row) => row.label)).toEqual(["EQ-1001 Bosch rotary hammer"]);
  });

  it("treats a chosen day as the end of that day in Europe/Vilnius", async () => {
    await place(item(ids.hammer), ids.warehouse, "2026-03-28T21:59:59.999Z");
    await move(item(ids.hammer), ids.warehouse, ids.vilnius, "2026-03-28T22:00:00.000Z");
    const report = await loadMonthReport(
      parseReportQuery({ month: "2026-03" }),
      utc("2026-04-01T10:00:00.000Z"),
    );
    const hammer = 0;
    expect(cellLabel(dictionaries.en, report.cells[report.days.indexOf("2026-03-28")]![hammer]!)).toBe(
      "Main warehouse",
    );
    expect(cellLabel(dictionaries.en, report.cells[report.days.indexOf("2026-03-29")]![hammer]!)).toBe(
      "Vilnius office renovation",
    );
  });

  it("preserves Lithuanian letters and formula-like names in the workbook", async () => {
    const now = utc("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into items
        (id, inventory_number, name, serial_number, purchase_value, archived, created_at, updated_at)
       values
        (?, 'EQ-LT-1', 'Grąžtas Šiauliai', 'ĄČĘĖĮŠŲŪŽ', 12.50, 0, ?, ?),
        (?, 'EQ-FX-1', '=1+1', '+serial', 9.00, 0, ?, ?)`,
      [lithuanianItemId, now, now, formulaItemId, now, now],
    );
    await place(item(lithuanianItemId), ids.vilnius, "2026-02-02T09:00:00.000Z");
    await place(item(formulaItemId), ids.warehouse, "2026-02-02T09:05:00.000Z");
    const { workbook } = await exportedWorkbook({ month: "2026-02" });
    const days = workbook.getWorksheet(words.daysSheet)!;
    const headers = [days.getRow(1).getCell(2).value, days.getRow(1).getCell(3).value];
    expect(headers).toEqual(expect.arrayContaining(["EQ-FX-1 =1+1", "EQ-LT-1 Grąžtas Šiauliai"]));
    expect(days.getRow(1).getCell(2).type).not.toBe(ExcelJS.ValueType.Formula);
  });

  it("lets each role export and refuses a missing session", async () => {
    await seedKnownHistory();
    const query = "month=2026-02";

    const anonymous = await exportRequest(query);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("Cache-Control")).toContain("no-store");

    for (const [userId, token] of [
      [ids.manager, "manager-session-token"],
      [accountantId, "accountant-session-token"],
      [adminId, "admin-session-token"],
    ] as const) {
      const cookie = await cookieFor(pool, userId, token);
      const response = await exportRequest(query, cookie);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(response.headers.get("Content-Disposition")).toContain("equipment-month-2026-02.xlsx");
      const workbook = await readWorkbook(await response.arrayBuffer());
      expect(workbook.worksheets).toHaveLength(2);
    }
  });

  it("writes the workbook in Lithuanian when that is the signed-in language", async () => {
    await seedKnownHistory();
    await pool.query("update `user` set language = 'lt' where id = ?", [accountantId]);
    const cookie = await cookieFor(pool, accountantId, "accountant-lt-token");
    const response = await exportRequest("month=2026-02", cookie);
    expect(response.status).toBe(200);
    expect(response.headers.get("Content-Disposition")).toContain("iranga-2026-02.xlsx");
    const workbook = await readWorkbook(await response.arrayBuffer());
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      dictionaries.lt.excel.daysSheet,
      dictionaries.lt.excel.countsSheet,
    ]);
    const days = workbook.getWorksheet(dictionaries.lt.excel.daysSheet)!;
    const ladder = ["EQ-1005 Aluminium ladder"];
    const headers: string[] = [];
    days.getRow(1).eachCell((cell, col) => {
      if (col > 1) headers.push(String(cell.value));
    });
    const ladderCol = headers.indexOf(ladder[0]) + 2;
    expect(days.getRow(reportDayRow("2026-02-27")).getCell(ladderCol).value).toBe(
      "Kaunas fit-out · Remontuojama",
    );
    const path = await createReportWorkbookFile({
      i18n: lt,
      query: parseReportQuery({ month: "2026-02" }),
      report: await loadMonthReport(parseReportQuery({ month: "2026-02" }), utc("2026-03-15T10:00:00.000Z")),
    });
    try {
      const file = new ExcelJS.Workbook();
      await file.xlsx.readFile(path);
      expect(file.title).toContain("2026 m. vasaris");
    } finally {
      await removeReportWorkbookFile(path);
    }
  });

  it("rejects invalid export input", async () => {
    const cookie = await cookieFor(pool, accountantId, "accountant-invalid-token");
    const badMonth = await exportRequest("month=2026-13", cookie);
    expect(badMonth.status).toBe(400);
    const badView = await exportRequest("month=2026-02&view=movements", cookie);
    expect(badView.status).toBe(400);
  });

  it("exports 5000 items and a full month within the hosting time limit", async () => {
    const itemCount = 5000;
    const now = utc("2026-01-01T00:00:00.000Z");
    const itemKey = (index: number) => `load-item-${index}`;
    await pool.query(
      "insert into items (id, inventory_number, name, purchase_value, archived, created_at, updated_at) values ?",
      [
        Array.from({ length: itemCount }, (_, index) => [
          itemKey(index),
          `EQ-L-${index}`,
          `Load item ${index}`,
          1,
          false,
          now,
          now,
        ]),
      ],
    );

    const places = [ids.warehouse, ids.vilnius, ids.kaunas];
    const movementRows = Array.from({ length: itemCount * 2 }, (_, index) => {
      const itemIndex = index % itemCount;
      const round = Math.floor(index / itemCount);
      const to = places[round % 3]!;
      const at = new Date(Date.UTC(2026, 1, 1 + round, 8));
      return [
        `mload-${String(index).padStart(8, "0")}`,
        round === 0 ? "receive" : "move",
        itemKey(itemIndex),
        round === 0 ? null : places[(round - 1) % 3],
        to,
        at,
        at,
        ids.manager,
      ];
    });
    for (let offset = 0; offset < movementRows.length; offset += 1000) {
      await pool.query(
        `insert into movements
          (id, type, item_id, from_location_id, to_location_id, effective_at, recorded_at, recorded_by)
         values ?`,
        [movementRows.slice(offset, offset + 1000)],
      );
    }

    const cookie = await cookieFor(pool, accountantId, "accountant-load-token");
    const started = Date.now();
    const pageStarted = Date.now();
    const page = await loadReportPage(parseReportQuery({ month: "2026-02" }), {
      columnsPage: 1,
      rowsPage: 1,
    });
    const pageMs = Date.now() - pageStarted;
    expect(page.report.subjects).toHaveLength(itemCount);
    expect(page.columns.rows).toHaveLength(12);

    const response = await exportRequest("month=2026-02", cookie);
    const elapsedMs = Date.now() - started;
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(1000);
    expect(bytes.byteLength).toBeLessThan(400 * 1024 * 1024);
    const workbook = await readWorkbook(bytes);
    expect(workbook.getWorksheet(words.daysSheet)!.columnCount).toBe(itemCount + 1);
    expect(workbook.getWorksheet(words.countsSheet)!.rowCount).toBe(itemCount + 1);

    console.log(JSON.stringify({ largeExport: { items: itemCount, pageMs, elapsedMs, fileBytes: bytes.byteLength } }));
    expect(pageMs).toBeLessThan(1000);
    expect(elapsedMs).toBeLessThan(20_000);
  }, 180_000);
});
