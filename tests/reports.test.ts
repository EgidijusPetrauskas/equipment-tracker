import ExcelJS from "exceljs";
import { makeSignature } from "better-auth/crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/reports/export/route";
import {
  iterateReportMovements,
  loadReportPage,
  loadReportPlacements,
} from "@/app/reports/data";
import {
  createReportWorkbookFile,
  excelSafeText,
  excelWallClock,
  removeReportWorkbookFile,
} from "@/app/reports/excel";
import { parseReportQuery } from "@/app/reports/params";
import { createI18n } from "@/i18n";
import type { Locale } from "@/i18n/locale";
import { correct } from "@/lib/movements";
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
    [
      input.id,
      input.name,
      input.email,
      now,
      now,
      input.role,
      input.twoFactorEnabled ? 1 : 0,
    ],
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

function cellText(value: ExcelJS.CellValue): string {
  if (value == null) return "";
  if (typeof value === "string" || typeof value === "number") return String(value);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object" && "text" in value) return String(value.text);
  return String(value);
}

function sheetRows(sheet: ExcelJS.Worksheet, columnCount: number) {
  const rows: string[][] = [];
  sheet.eachRow((row, rowNumber) => {
    if (rowNumber === 1) return;
    const values: string[] = [];
    for (let column = 1; column <= columnCount; column += 1) {
      const cell = row.getCell(column);
      if (cell.value instanceof Date) {
        values.push(cell.value.toISOString());
      } else if (typeof cell.value === "number") {
        values.push(String(cell.value));
      } else {
        values.push(cellText(cell.value));
      }
    }
    rows.push(values);
  });
  return rows;
}

const EQUIPMENT_COLUMNS = 7;
const EMPLOYEE_COLUMNS = 4;
const MOVEMENT_COLUMNS = 12;

async function exportedWorkbook(
  input: Parameters<typeof parseReportQuery>[0],
  locale: Locale = "en",
) {
  const i18n = createI18n(locale, "Europe/Vilnius");
  const words = i18n.t.excel;
  const query = parseReportQuery(input);
  const path = await createReportWorkbookFile({
    i18n,
    query,
    equipment: await loadReportPlacements("equipment", query),
    employees: await loadReportPlacements("employee", query),
    movements: iterateReportMovements(query, 3),
  });
  try {
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.readFile(path);
    return {
      workbook,
      equipment: workbook.getWorksheet(words.equipmentSheet)!,
      employees: workbook.getWorksheet(words.employeeSheet)!,
      movements: workbook.getWorksheet(words.movementSheet)!,
    };
  } finally {
    await removeReportWorkbookFile(path);
  }
}

const excelTime = (value: string) => excelWallClock(utc(value))!.toISOString();

async function seedKnownHistory() {
  const jonas = { employeeId: ids.jonas };
  await place(person(ids.jonas), ids.vilnius, "2026-02-01T06:00:00.000Z");
  await place(person(ids.aiste), ids.kaunas, "2026-02-01T06:10:00.000Z");
  await place(item(ids.hammer), ids.warehouse, "2026-02-02T09:00:00.000Z");
  await place(item(ids.grinder), ids.warehouse, "2026-02-02T09:10:00.000Z");
  await move(item(ids.grinder), ids.warehouse, ids.vilnius, "2026-02-10T10:00:00.000Z", {
    ...jonas,
    note: "Entered late",
  });
  await move(item(ids.hammer), ids.warehouse, ids.vilnius, "2026-02-12T11:10:00.000Z", jonas);
  await record("return", item(ids.grinder), ids.vilnius, ids.warehouse, "2026-02-25T16:00:00.000Z");
  await place(item(ids.ladder), ids.kaunas, "2026-02-26T08:00:00.000Z");
  await record("use", item(ids.ladder), ids.kaunas, null, "2026-03-02T13:00:00.000Z");
  await move(person(ids.jonas), ids.vilnius, ids.kaunas, "2026-03-05T06:00:00.000Z");
  const mistaken = await move(
    person(ids.aiste), ids.kaunas, ids.vilnius, "2026-03-10T08:00:00.000Z",
    { note: "Moved in error" },
  );
  await correct(ids.manager, { movementId: mistaken.id, note: "Aiste stayed in Kaunas" });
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

  it("writes equipment, employees and movements for a past date in three sheets", async () => {
    await seedKnownHistory();
    const { workbook, equipment, employees, movements } = await exportedWorkbook({
      date: "2026-02-15",
      from: "2026-02-01",
      to: "2026-02-15",
    });

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Equipment on date",
      "Employees on date",
      "Movements",
    ]);
    expect(equipment.getRow(1).values).toEqual([
      undefined, "Inventory number", "Name", "Serial number", "Site", "Employee", "Last moved",
      "Purchase value",
    ]);
    expect(employees.getRow(1).values).toEqual([
      undefined, "Name", "Phone", "Site", "Last moved",
    ]);
    expect(movements.getRow(1).values).toEqual([
      undefined, "Type", "Equipment or employee", "Inventory number", "Name", "From", "To",
      "Employee", "Happened at", "Entered at", "Entered by", "Corrects", "Note",
    ]);
    for (const sheet of workbook.worksheets) {
      const headings = (sheet.getRow(1).values as string[]).join(" ");
      expect(headings).not.toMatch(/quantity|unit/i);
      expect(sheet.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
      expect(sheet.autoFilter).toBeTruthy();
    }

    expect(sheetRows(equipment, EQUIPMENT_COLUMNS)).toEqual([
      [
        "EQ-1001",
        "Bosch rotary hammer",
        "GBH-220-19",
        "Vilnius office renovation",
        "Jonas Petrauskas",
        excelTime("2026-02-12T11:10:00.000Z"),
        "289",
      ],
      [
        "EQ-1003",
        "Makita angle grinder",
        "",
        "Vilnius office renovation",
        "Jonas Petrauskas",
        excelTime("2026-02-10T10:00:00.000Z"),
        "96",
      ],
    ]);
    expect(equipment.getRow(2).getCell(6).type).toBe(ExcelJS.ValueType.Date);
    expect(equipment.getRow(2).getCell(7).type).toBe(ExcelJS.ValueType.Number);
    expect(equipment.getRow(2).getCell(7).numFmt).toBe("€#,##0.00");

    expect(
      sheetRows(employees, EMPLOYEE_COLUMNS).map((row) => [row[0], row[2], row[3]]),
    ).toEqual([
      ["Aiste Kazlauskaite", "Kaunas fit-out", excelTime("2026-02-01T06:10:00.000Z")],
      ["Jonas Petrauskas", "Vilnius office renovation", excelTime("2026-02-01T06:00:00.000Z")],
    ]);

    const rows = sheetRows(movements, MOVEMENT_COLUMNS);
    expect(rows.map((row) => row.slice(0, 7))).toEqual([
      ["Set to a site", "Employee", "", "Jonas Petrauskas", "", "Vilnius office renovation", ""],
      ["Set to a site", "Employee", "", "Aiste Kazlauskaite", "", "Kaunas fit-out", ""],
      ["Added", "Equipment", "EQ-1001", "Bosch rotary hammer", "", "Main warehouse", ""],
      ["Added", "Equipment", "EQ-1003", "Makita angle grinder", "", "Main warehouse", ""],
      [
        "Moved", "Equipment", "EQ-1003", "Makita angle grinder",
        "Main warehouse", "Vilnius office renovation", "Jonas Petrauskas",
      ],
      [
        "Moved", "Equipment", "EQ-1001", "Bosch rotary hammer",
        "Main warehouse", "Vilnius office renovation", "Jonas Petrauskas",
      ],
    ]);
    expect(rows[4]?.[11]).toBe("Entered late");
    expect(movements.getRow(2).getCell(8).type).toBe(ExcelJS.ValueType.Date);
    expect(movements.getRow(2).getCell(9).type).toBe(ExcelJS.ValueType.Date);
  });

  it("writes the file in Lithuanian for someone who uses Lithuanian", async () => {
    await seedKnownHistory();
    const { workbook, equipment, employees, movements } = await exportedWorkbook(
      { date: "2026-03-20", from: "2026-02-01", to: "2026-03-20" },
      "lt",
    );
    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      "Įranga pasirinktą dieną",
      "Darbuotojai pasirinktą dieną",
      "Judėjimai",
    ]);
    expect(equipment.getRow(1).values).toEqual([
      undefined, "Inventorinis numeris", "Pavadinimas", "Serijos numeris", "Vieta", "Darbuotojas",
      "Paskutinis judėjimas", "Įsigijimo vertė",
    ]);
    expect(employees.getRow(1).values).toEqual([
      undefined, "Vardas ir pavardė", "Telefonas", "Vieta", "Paskutinis judėjimas",
    ]);
    expect(movements.getRow(1).values).toEqual([
      undefined, "Veiksmas", "Įranga ar darbuotojas", "Inventorinis numeris",
      "Pavadinimas arba vardas", "Iš kur", "Į kur", "Kam perduota", "Įvyko", "Įrašyta", "Įrašė",
      "Taiso įrašą", "Pastaba",
    ]);
    expect(equipment.getRow(2).getCell(7).numFmt).toBe('#,##0.00 "€"');
    const types = sheetRows(movements, 2);
    expect(new Set(types.map((row) => row[0]))).toEqual(
      new Set(["Nurodyta vieta", "Pridėta", "Perkelta", "Grąžinta į sandėlį", "Nurašyta", "Taisymas"]),
    );
    expect(new Set(types.map((row) => row[1]))).toEqual(new Set(["Įranga", "Darbuotojas"]));
  });

  it("includes later returns, write-offs, moves and corrections", async () => {
    await seedKnownHistory();
    const { equipment, employees, movements } = await exportedWorkbook({
      date: "2026-03-20",
      from: "2026-02-01",
      to: "2026-03-20",
    });
    expect(
      sheetRows(equipment, EQUIPMENT_COLUMNS).map((row) => [row[0], row[3], row[4]]),
    ).toEqual([
      ["EQ-1001", "Vilnius office renovation", "Jonas Petrauskas"],
      ["EQ-1003", "Main warehouse", ""],
    ]);
    expect(
      sheetRows(employees, EMPLOYEE_COLUMNS).map((row) => [row[0], row[2]]),
    ).toEqual([
      ["Aiste Kazlauskaite", "Kaunas fit-out"],
      ["Jonas Petrauskas", "Kaunas fit-out"],
    ]);
    const rows = sheetRows(movements, MOVEMENT_COLUMNS);
    expect(rows).toHaveLength(12);
    expect(rows.map((row) => row[0])).toEqual(
      expect.arrayContaining(["Returned to warehouse", "Written off", "Correction"]),
    );
    const correction = rows.find((row) => row[0] === "Correction");
    expect(correction?.[10]).toBeTruthy();
    expect(correction?.[11]).toBe("Aiste stayed in Kaunas");
  });

  it("shows the same on the page, with site, employee and search filters", async () => {
    await seedKnownHistory();
    const firstPages = { equipmentPage: 1, employeesPage: 1, movementsPage: 1 };
    const load = async (filters: Parameters<typeof parseReportQuery>[0]) => {
      const data = await loadReportPage(
        parseReportQuery({ date: "2026-03-20", from: "2026-02-01", ...filters }),
        firstPages,
      );
      return {
        equipment: data.equipment.rows.map((row) => row.name),
        employees: data.employees.rows.map((row) => row.name),
        movements: data.movements.total,
      };
    };
    expect(await load({})).toEqual({
      equipment: ["Bosch rotary hammer", "Makita angle grinder"],
      employees: ["Aiste Kazlauskaite", "Jonas Petrauskas"],
      movements: 12,
    });
    expect(await load({ location: ids.kaunas })).toMatchObject({
      equipment: [],
      employees: ["Aiste Kazlauskaite", "Jonas Petrauskas"],
    });
    expect(await load({ employee: ids.jonas })).toEqual({
      equipment: ["Bosch rotary hammer"],
      employees: ["Jonas Petrauskas"],
      movements: 4,
    });
    expect(await load({ q: "grinder" })).toEqual({
      equipment: ["Makita angle grinder"],
      employees: [],
      movements: 3,
    });
  });

  it("treats a chosen day as the end of that day in Europe/Vilnius", async () => {
    await place(item(ids.hammer), ids.warehouse, "2026-03-28T21:59:59.999Z");
    await place(person(ids.jonas), ids.warehouse, "2026-03-28T21:59:59.999Z");
    await move(item(ids.hammer), ids.warehouse, ids.vilnius, "2026-03-28T22:00:00.000Z");
    await move(person(ids.jonas), ids.warehouse, ids.vilnius, "2026-03-28T22:00:00.000Z");

    for (const [day, site] of [
      ["2026-03-28", "Main warehouse"],
      ["2026-03-29", "Vilnius office renovation"],
    ] as const) {
      const { equipment, employees, movements } = await exportedWorkbook({ date: day });
      expect(sheetRows(equipment, 4).map((row) => row[3])).toEqual([site]);
      expect(sheetRows(employees, 3).map((row) => row[2])).toEqual([site]);
      expect(movements.rowCount).toBe(3);
    }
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
    await pool.query(
      `insert into employees (id, name, phone, archived, created_at, updated_at)
       values ('emp-lt-1', 'Žygimantas Ąžuolas', '+37060000009', 0, ?, ?)`,
      [now, now],
    );
    await place(person("emp-lt-1"), ids.kaunas, "2026-02-02T08:00:00.000Z");
    await place(item(lithuanianItemId), ids.vilnius, "2026-02-02T09:00:00.000Z", {
      employeeId: "emp-lt-1",
      note: "Pastaba: ąžuolas",
    });
    await place(item(formulaItemId), ids.warehouse, "2026-02-02T09:05:00.000Z", {
      note: "@SUM(A1)",
    });

    const { equipment, employees, movements } = await exportedWorkbook({
      date: "2026-02-03",
      from: "2026-02-02",
      to: "2026-02-03",
    });
    const rows = sheetRows(equipment, EQUIPMENT_COLUMNS);
    expect(rows.map((row) => row[1])).toEqual(
      expect.arrayContaining(["Grąžtas Šiauliai", "'=1+1"]),
    );
    expect(rows.map((row) => row[4])).toContain("Žygimantas Ąžuolas");
    expect(rows.map((row) => row[2])).toContain("'+serial");
    expect(sheetRows(employees, 2)).toEqual([["Žygimantas Ąžuolas", "+37060000009"]]);
    expect(
      sheetRows(movements, MOVEMENT_COLUMNS).map((row) => row[11]),
    ).toEqual(["", "Pastaba: ąžuolas", "'@SUM(A1)"]);
    expect(equipment.getRow(2).getCell(2).type).not.toBe(ExcelJS.ValueType.Formula);
  });

  it("lets each role export and refuses a missing session", async () => {
    await seedKnownHistory();
    const query = "date=2026-03-20&from=2026-02-01&to=2026-03-20";

    const anonymous = await exportRequest(query);
    expect(anonymous.status).toBe(401);
    expect(anonymous.headers.get("Cache-Control")).toContain("no-store");

    const english = "equipment-and-employees-2026-03-20-movements-2026-02-01-to-2026-03-20.xlsx";
    const lithuanian = "iranga-ir-darbuotojai-2026-03-20-judejimai-2026-02-01-iki-2026-03-20.xlsx";
    await pool.query("update `user` set language = 'en' where id = ?", [accountantId]);
    for (const [userId, token, fileName] of [
      [ids.manager, "manager-session-token", lithuanian],
      [accountantId, "accountant-session-token", english],
      [adminId, "admin-session-token", lithuanian],
    ] as const) {
      const cookie = await cookieFor(pool, userId, token);
      const response = await exportRequest(query, cookie);
      expect(response.status).toBe(200);
      expect(response.headers.get("Cache-Control")).toContain("no-store");
      expect(response.headers.get("Content-Disposition")).toContain(fileName);
      const workbook = await readWorkbook(await response.arrayBuffer());
      expect(workbook.worksheets).toHaveLength(3);
    }
  });

  it("rejects invalid export input", async () => {
    const cookie = await cookieFor(pool, accountantId, "accountant-invalid-token");
    const badDate = await exportRequest("date=2026-13-40", cookie);
    expect(badDate.status).toBe(400);
    expect(await badDate.json()).toEqual({
      error: "Lauke „Kur buvo šią dieną“ pasirinkite tinkamą datą.",
    });
    const badPeriod = await exportRequest("date=2026-03-20&from=2026-03-21&to=2026-03-20", cookie);
    expect(badPeriod.status).toBe(400);
  });

  it("exports 5000 items and 100000 movements within the hosting time limit", async () => {
    const itemCount = 5000;
    const movementCount = 100_000;
    const now = utc("2026-01-01T00:00:00.000Z");
    const employeeCount = 200;
    const itemKey = (index: number) => `load-item-${index}`;
    const employeeKey = (index: number) => `load-employee-${index}`;
    await pool.query(
      "insert into items (id, inventory_number, name, purchase_value, archived, created_at, updated_at) values ?",
      [
        Array.from({ length: itemCount }, (_, index) => [
          itemKey(index), `EQ-L-${index}`, `Load item ${index}`, 1, false, now, now,
        ]),
      ],
    );
    await pool.query(
      "insert into employees (id, name, archived, created_at, updated_at) values ?",
      [
        Array.from({ length: employeeCount }, (_, index) => [
          employeeKey(index), `Load employee ${index}`, false, now, now,
        ]),
      ],
    );

    const subjectCount = itemCount + employeeCount;
    const places = [ids.warehouse, ids.vilnius, ids.kaunas];
    const movementRows = Array.from({ length: movementCount }, (_, index) => {
      const subject = index % subjectCount;
      const round = Math.floor(index / subjectCount);
      const isItem = subject < itemCount;
      const to = places[round % 3]!;
      const at = new Date(Date.UTC(2026, 1, 1, 8) + index * 1000);
      return [
        `mload-${String(index).padStart(8, "0")}`,
        round === 0 ? "receive" : "move",
        isItem ? itemKey(subject) : null,
        isItem ? null : employeeKey(subject - itemCount),
        round === 0 ? null : places[(round - 1) % 3],
        to,
        isItem && to !== ids.warehouse && subject % 2 === 0
          ? employeeKey(subject % employeeCount)
          : null,
        at,
        at,
        ids.manager,
      ];
    });
    for (let offset = 0; offset < movementCount; offset += 1000) {
      await pool.query(
        `insert into movements
          (id, type, item_id, moved_employee_id, from_location_id, to_location_id, employee_id,
           effective_at, recorded_at, recorded_by) values ?`,
        [movementRows.slice(offset, offset + 1000)],
      );
    }

    const cookie = await cookieFor(pool, accountantId, "accountant-load-token");
    const before = process.memoryUsage();
    const started = Date.now();
    const response = await exportRequest(
      "date=2026-03-20&from=2026-02-01&to=2026-03-20",
      cookie,
    );
    const elapsedMs = Date.now() - started;
    const after = process.memoryUsage();
    expect(response.status).toBe(200);
    const bytes = Buffer.from(await response.arrayBuffer());
    expect(bytes.byteLength).toBeGreaterThan(1000);
    const workbook = await readWorkbook(bytes);
    expect(workbook.getWorksheet("Įranga pasirinktą dieną")!.rowCount).toBe(itemCount + 1);
    expect(workbook.getWorksheet("Darbuotojai pasirinktą dieną")!.rowCount).toBe(employeeCount + 1);
    expect(workbook.getWorksheet("Judėjimai")!.rowCount).toBe(movementCount + 1);

    console.log(
      JSON.stringify({
        largeExport: {
          items: itemCount,
          movements: movementCount,
          elapsedMs,
          fileBytes: bytes.byteLength,
          heapUsedBefore: before.heapUsed,
          heapUsedAfter: after.heapUsed,
          rssAfter: after.rss,
        },
      }),
    );
    expect(elapsedMs).toBeLessThan(20_000);
  }, 180_000);
});
