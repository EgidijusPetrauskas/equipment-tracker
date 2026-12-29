import ExcelJS from "exceljs";
import { makeSignature } from "better-auth/crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/reports/export/route";
import { loadReportData } from "@/app/reports/data";
import {
  LOCATION_COLUMNS,
  LOCATION_SHEET_NAME,
  MOVEMENT_COLUMNS,
  MOVEMENT_SHEET_NAME,
  buildReportWorkbookBuffer,
  excelSafeText,
  excelWallClock,
} from "@/app/reports/excel";
import { parseReportQuery } from "@/app/reports/params";
import {
  correct,
  move,
  receive,
  returnItem,
  use as recordUse,
} from "@/lib/movements";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
  utc,
} from "./db-fixture";

const headerState = {
  current: new Headers(),
};

vi.mock("next/headers", () => ({
  headers: async () => headerState.current,
}));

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

async function seedKnownHistory() {
  await receive(ids.manager, {
    itemId: ids.helmet,
    quantity: 40,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-01T08:00:00.000Z"),
  });
  await receive(ids.manager, {
    itemId: ids.cable,
    quantity: 200,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-01T08:10:00.000Z"),
  });
  await receive(ids.manager, {
    itemId: ids.hammer,
    quantity: 1,
    toLocationId: ids.warehouse,
    effectiveAt: utc("2026-02-02T09:00:00.000Z"),
  });
  await move(ids.manager, {
    itemId: ids.cable,
    quantity: 10,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-10T10:00:00.000Z"),
    note: "Backdated move entered after later cable movements",
  });
  await move(ids.manager, {
    itemId: ids.helmet,
    quantity: 15,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-12T11:00:00.000Z"),
    note: "Split quantity: 15 of 40 helmets sent to Vilnius",
  });
  await move(ids.manager, {
    itemId: ids.hammer,
    quantity: 1,
    fromLocationId: ids.warehouse,
    toLocationId: ids.vilnius,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-12T11:10:00.000Z"),
  });
  await move(ids.manager, {
    itemId: ids.cable,
    quantity: 50,
    fromLocationId: ids.warehouse,
    toLocationId: ids.kaunas,
    employeeId: ids.aiste,
    effectiveAt: utc("2026-02-20T09:30:00.000Z"),
  });
  await returnItem(ids.manager, {
    itemId: ids.helmet,
    quantity: 5,
    fromLocationId: ids.vilnius,
    toLocationId: ids.warehouse,
    employeeId: ids.jonas,
    effectiveAt: utc("2026-02-25T16:00:00.000Z"),
    note: "Unused helmets returned",
  });
  await recordUse(ids.manager, {
    itemId: ids.cable,
    quantity: 10,
    fromLocationId: ids.kaunas,
    employeeId: ids.aiste,
    effectiveAt: utc("2026-03-02T13:00:00.000Z"),
    note: "Installed on site",
  });
  const mistaken = await move(ids.manager, {
    itemId: ids.helmet,
    quantity: 8,
    fromLocationId: ids.warehouse,
    toLocationId: ids.kaunas,
    employeeId: ids.aiste,
    effectiveAt: utc("2026-03-10T08:00:00.000Z"),
    note: "Moved in error",
  });
  await correct(ids.manager, {
    movementId: mistaken.id,
    note: "Correction reverses the mistaken Kaunas helmet move from its original date",
  });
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
    expect(excelSafeText("+370")).toBe("'+370");
    expect(excelSafeText("-note")).toBe("'-note");
    expect(excelSafeText("@cmd")).toBe("'@cmd");
    expect(excelSafeText("Žygimantas Ąžuolas")).toBe("Žygimantas Ąžuolas");
  });

  it("writes locations and every movement for known history, including past dates", async () => {
    await seedKnownHistory();
    const query = parseReportQuery({
      date: "2026-02-15",
      from: "2026-02-01",
      to: "2026-02-15",
    });
    const data = await loadReportData(query);
    const buffer = await buildReportWorkbookBuffer({
      query,
      locations: data.locations,
      movements: data.movements,
    });
    const workbook = await readWorkbook(buffer);

    expect(workbook.worksheets.map((sheet) => sheet.name)).toEqual([
      LOCATION_SHEET_NAME,
      MOVEMENT_SHEET_NAME,
    ]);

    const locations = workbook.getWorksheet(LOCATION_SHEET_NAME)!;
    const movements = workbook.getWorksheet(MOVEMENT_SHEET_NAME)!;
    expect(locations.getRow(1).values).toEqual([undefined, ...LOCATION_COLUMNS]);
    expect(movements.getRow(1).values).toEqual([undefined, ...MOVEMENT_COLUMNS]);
    expect(locations.views[0]).toMatchObject({ state: "frozen", ySplit: 1 });
    expect(locations.autoFilter).toBeTruthy();
    expect(workbook.title).toContain("2026-02-15");
    expect(workbook.subject).toContain("2026-02-01");
    expect(workbook.subject).toContain("2026-02-15");

    const locationRows = sheetRows(locations, LOCATION_COLUMNS.length);
    expect(locationRows).toEqual([
      [
        "EQ-1001",
        "Bosch rotary hammer",
        "GBH-220-19",
        "Vilnius office renovation",
        "Jonas Petrauskas",
        "1",
        "pcs",
        excelWallClock(utc("2026-02-12T11:10:00.000Z"))!.toISOString(),
        "289",
      ],
      [
        "EQ-2001",
        "Safety helmet",
        "",
        "Main warehouse",
        "",
        "25",
        "pcs",
        excelWallClock(utc("2026-02-12T11:00:00.000Z"))!.toISOString(),
        "18",
      ],
      [
        "EQ-2001",
        "Safety helmet",
        "",
        "Vilnius office renovation",
        "",
        "15",
        "pcs",
        excelWallClock(utc("2026-02-12T11:00:00.000Z"))!.toISOString(),
        "18",
      ],
      [
        "EQ-2002",
        "Power cable",
        "",
        "Main warehouse",
        "",
        "190",
        "m",
        excelWallClock(utc("2026-02-10T10:00:00.000Z"))!.toISOString(),
        "1.4",
      ],
      [
        "EQ-2002",
        "Power cable",
        "",
        "Vilnius office renovation",
        "",
        "10",
        "m",
        excelWallClock(utc("2026-02-10T10:00:00.000Z"))!.toISOString(),
        "1.4",
      ],
    ]);

    expect(locations.getRow(2).getCell(6).type).toBe(ExcelJS.ValueType.Number);
    expect(locations.getRow(2).getCell(8).type).toBe(ExcelJS.ValueType.Date);
    expect(locations.getRow(2).getCell(9).type).toBe(ExcelJS.ValueType.Number);
    expect(locations.getRow(2).getCell(9).numFmt).toBe("€#,##0.00");

    const movementRows = sheetRows(movements, MOVEMENT_COLUMNS.length);
    expect(movementRows.map((row) => [row[0], row[1], row[3], row[5], row[6], row[7]])).toEqual([
      ["Received", "EQ-2001", "40", "", "Main warehouse", ""],
      ["Received", "EQ-2002", "200", "", "Main warehouse", ""],
      ["Received", "EQ-1001", "1", "", "Main warehouse", ""],
      ["Moved", "EQ-2002", "10", "Main warehouse", "Vilnius office renovation", "Jonas Petrauskas"],
      ["Moved", "EQ-2001", "15", "Main warehouse", "Vilnius office renovation", "Jonas Petrauskas"],
      ["Moved", "EQ-1001", "1", "Main warehouse", "Vilnius office renovation", "Jonas Petrauskas"],
    ]);
    expect(movementRows).toHaveLength(6);
    expect(movements.getRow(2).getCell(4).type).toBe(ExcelJS.ValueType.Number);
    expect(movements.getRow(2).getCell(9).type).toBe(ExcelJS.ValueType.Date);
    expect(movements.getRow(2).getCell(10).type).toBe(ExcelJS.ValueType.Date);
    expect(cellText(movements.getRow(5).getCell(13))).toContain("Backdated");
  });

  it("includes later splits, returns, uses, and corrections on the as-of date", async () => {
    await seedKnownHistory();
    const query = parseReportQuery({
      date: "2026-03-20",
      from: "2026-02-01",
      to: "2026-03-20",
    });
    const data = await loadReportData(query);
    const buffer = await buildReportWorkbookBuffer({
      query,
      locations: data.locations,
      movements: data.movements,
    });
    const workbook = await readWorkbook(buffer);
    const locations = workbook.getWorksheet(LOCATION_SHEET_NAME)!;
    const movements = workbook.getWorksheet(MOVEMENT_SHEET_NAME)!;

    expect(sheetRows(locations, LOCATION_COLUMNS.length).map((row) => [row[0], row[3], row[5], row[4]])).toEqual([
      ["EQ-1001", "Vilnius office renovation", "1", "Jonas Petrauskas"],
      ["EQ-2001", "Main warehouse", "30", ""],
      ["EQ-2001", "Vilnius office renovation", "10", ""],
      ["EQ-2002", "Kaunas fit-out", "40", ""],
      ["EQ-2002", "Main warehouse", "140", ""],
      ["EQ-2002", "Vilnius office renovation", "10", ""],
    ]);

    const types = sheetRows(movements, MOVEMENT_COLUMNS.length).map((row) => row[0]);
    expect(types).toContain("Correction");
    expect(types).toContain("Returned to warehouse");
    expect(types).toContain("Used or installed");
    const correction = sheetRows(movements, MOVEMENT_COLUMNS.length).find(
      (row) => row[0] === "Correction",
    );
    expect(correction?.[11]).toBeTruthy();
    expect(correction?.[12]).toContain("Correction reverses");
    expect(movements.getRow(movements.rowCount).getCell(10).type).toBe(
      ExcelJS.ValueType.Date,
    );
  });

  it("treats a chosen day as the end of that day in Europe/Vilnius", async () => {
    await receive(ids.manager, {
      itemId: ids.helmet,
      quantity: 5,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-03-28T21:59:59.999Z"),
    });
    await move(ids.manager, {
      itemId: ids.helmet,
      quantity: 2,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAt: utc("2026-03-28T22:00:00.000Z"),
    });

    const onMarch28 = await loadReportData(
      parseReportQuery({ date: "2026-03-28", from: "2026-03-28", to: "2026-03-28" }),
    );
    expect(onMarch28.locations).toEqual([
      expect.objectContaining({ locationId: ids.warehouse, quantity: 5 }),
    ]);
    expect(onMarch28.movements).toHaveLength(1);

    const onMarch29 = await loadReportData(
      parseReportQuery({ date: "2026-03-29", from: "2026-03-29", to: "2026-03-29" }),
    );
    expect(onMarch29.locations).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ locationId: ids.warehouse, quantity: 3 }),
        expect.objectContaining({ locationId: ids.vilnius, quantity: 2 }),
      ]),
    );
    expect(onMarch29.movements).toHaveLength(1);
  });

  it("preserves Lithuanian letters and formula-like names in the workbook", async () => {
    const now = utc("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into items
        (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
       values
        (?, 'individual', 'EQ-LT-1', 'Grąžtas Šiauliai', 'ĄČĘĖĮŠŲŪŽ', 'pcs', 12.50, 0, ?, ?),
        (?, 'individual', 'EQ-FX-1', '=1+1', '+serial', 'pcs', 9.00, 0, ?, ?)`,
      [lithuanianItemId, now, now, formulaItemId, now, now],
    );
    await pool.query(
      `insert into employees (id, name, phone, archived, created_at, updated_at)
       values ('emp-lt-1', 'Žygimantas Ąžuolas', null, 0, ?, ?)`,
      [now, now],
    );
    await receive(ids.manager, {
      itemId: lithuanianItemId,
      quantity: 1,
      toLocationId: ids.warehouse,
      employeeId: "emp-lt-1",
      effectiveAt: utc("2026-02-02T09:00:00.000Z"),
      note: "Pastaba: ąžuolas",
    });
    await receive(ids.manager, {
      itemId: formulaItemId,
      quantity: 1,
      toLocationId: ids.warehouse,
      effectiveAt: utc("2026-02-02T09:05:00.000Z"),
      note: "@SUM(A1)",
    });

    const query = parseReportQuery({ date: "2026-02-03", from: "2026-02-02", to: "2026-02-03" });
    const data = await loadReportData(query);
    const workbook = await readWorkbook(
      await buildReportWorkbookBuffer({
        query,
        locations: data.locations,
        movements: data.movements,
      }),
    );
    const locations = workbook.getWorksheet(LOCATION_SHEET_NAME)!;
    const movements = workbook.getWorksheet(MOVEMENT_SHEET_NAME)!;
    const names = sheetRows(locations, LOCATION_COLUMNS.length).map((row) => row[1]);
    expect(names).toEqual(expect.arrayContaining(["Grąžtas Šiauliai", "'=1+1"]));
    expect(sheetRows(locations, LOCATION_COLUMNS.length).some((row) => row[4] === "Žygimantas Ąžuolas")).toBe(
      true,
    );
    expect(sheetRows(locations, LOCATION_COLUMNS.length).some((row) => row[2] === "'+serial")).toBe(true);
    expect(sheetRows(movements, MOVEMENT_COLUMNS.length).some((row) => row[12] === "'@SUM(A1)")).toBe(
      true,
    );
    expect(locations.getRow(2).getCell(2).type).not.toBe(ExcelJS.ValueType.Formula);
  });

  it("lets each role export and refuses a missing session", async () => {
    await seedKnownHistory();
    const query = "date=2026-03-20&from=2026-02-01&to=2026-03-20";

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
      expect(response.headers.get("Content-Disposition")).toContain(
        "equipment-locations-2026-03-20-movements-2026-02-01-to-2026-03-20.xlsx",
      );
      const workbook = await readWorkbook(await response.arrayBuffer());
      expect(workbook.getWorksheet(LOCATION_SHEET_NAME)).toBeTruthy();
      expect(workbook.getWorksheet(MOVEMENT_SHEET_NAME)).toBeTruthy();
    }
  });

  it("rejects invalid export input", async () => {
    const cookie = await cookieFor(pool, accountantId, "accountant-invalid-token");
    const badDate = await exportRequest("date=2026-13-40", cookie);
    expect(badDate.status).toBe(400);
    const badPeriod = await exportRequest("date=2026-03-20&from=2026-03-21&to=2026-03-20", cookie);
    expect(badPeriod.status).toBe(400);
  });

  it("exports 5000 items and 100000 movements within the hosting time limit", async () => {
    const itemCount = 5000;
    const movementCount = 100_000;
    const now = utc("2026-01-01T00:00:00.000Z");
    const itemValues: unknown[] = [];
    const itemSql: string[] = [];
    for (let i = 0; i < itemCount; i += 1) {
      const id = `20000000-0000-4000-8000-${String(i).padStart(12, "0")}`;
      itemSql.push("(?, 'quantity', ?, ?, null, 'pcs', 1.00, 0, ?, ?)");
      itemValues.push(id, `EQ-L-${i}`, `Load item ${i}`, now, now);
    }
    for (let offset = 0; offset < itemSql.length; offset += 250) {
      await pool.query(
        `insert into items
          (id, kind, inventory_number, name, serial_number, unit, purchase_value, archived, created_at, updated_at)
         values ${itemSql.slice(offset, offset + 250).join(",")}`,
        itemValues.slice(offset * 5, (offset + 250) * 5),
      );
    }

    const movementSql: string[] = [];
    const movementValues: unknown[] = [];
    for (let i = 0; i < movementCount; i += 1) {
      const itemIndex = i % itemCount;
      const itemId = `20000000-0000-4000-8000-${String(itemIndex).padStart(12, "0")}`;
      const id = `mload-${String(i).padStart(8, "0")}`;
      const receiveFirst = i < itemCount;
      const type = receiveFirst ? "receive" : "move";
      const fromLocation = receiveFirst ? null : ids.warehouse;
      const toLocation = receiveFirst
        ? ids.warehouse
        : itemIndex % 2 === 0
          ? ids.vilnius
          : ids.kaunas;
      const quantity = receiveFirst ? 20 : 1;
      const effective = new Date(Date.UTC(2026, 1, 1, 8, 0, 0) + i * 1000);
      movementSql.push("(?, ?, ?, ?, ?, ?, null, ?, ?, ?, null, null)");
      movementValues.push(
        id,
        type,
        itemId,
        quantity,
        fromLocation,
        toLocation,
        effective,
        effective,
        ids.manager,
      );
    }
    for (let offset = 0; offset < movementSql.length; offset += 250) {
      await pool.query(
        `insert into movements
          (id, type, item_id, quantity, from_location_id, to_location_id, employee_id,
           effective_at, recorded_at, recorded_by, corrects_movement_id, note)
         values ${movementSql.slice(offset, offset + 250).join(",")}`,
        movementValues.slice(offset * 9, (offset + 250) * 9),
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
    expect(workbook.getWorksheet(MOVEMENT_SHEET_NAME)!.rowCount).toBe(movementCount + 1);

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
