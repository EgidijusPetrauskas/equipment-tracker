import { hashPassword } from "better-auth/crypto";
import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  clearAppTables,
  ids,
  openPool,
  resetDatabase,
  seedBaseRecords,
} from "./db-fixture";
import { item, move, person, place } from "./movement-helpers";

const headerState = {
  current: new Headers(),
};

vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("./next-headers");
  return nextHeaders(() => headerState.current);
});

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

const accountantId = "22222222-2222-4222-8222-222222222222";
const adminId = "33333333-3333-4333-8333-333333333333";

async function insertLoginUser(
  pool: mysql.Pool,
  input: {
    id: string;
    name: string;
    email: string;
    role: "admin" | "manager" | "accountant";
    password: string;
    twoFactorEnabled?: boolean;
  },
) {
  const now = new Date("2026-01-01T00:00:00.000Z");
  const password = await hashPassword(input.password);
  await pool.query(
    `insert into \`user\`
      (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password, language)
     values (?, ?, ?, 1, ?, ?, ?, 0, ?, 0, 'en')`,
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
  await pool.query(
    `insert into account
      (id, account_id, provider_id, user_id, password, created_at, updated_at)
     values (?, ?, 'credential', ?, ?, ?, ?)`,
    [crypto.randomUUID(), input.id, input.id, password, now, now],
  );
}

async function signIn(email: string, password: string) {
  const { auth } = await import("@/lib/auth");
  const response = await auth.api.signInEmail({
    body: { email, password },
    asResponse: true,
  });
  const cookie = response.headers.getSetCookie?.() ?? [];
  const headers = new Headers();
  headers.set(
    "cookie",
    cookie.map((entry) => entry.split(";")[0]).join("; "),
  );
  headers.set("sec-fetch-site", "same-origin");
  headerState.current = headers;
}

function localNow() {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Europe/Vilnius",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(new Date());
  const read = (type: string) =>
    parts.find((part) => part.type === type)?.value ?? "00";
  return `${read("year")}-${read("month")}-${read("day")}T${read("hour")}:${read("minute")}`;
}

describe("move server actions", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    await clearAppTables(pool);
    await pool.query("delete from movement_submissions");
    await seedBaseRecords(pool);
    await insertLoginUser(pool, {
      id: accountantId,
      name: "Petras Accountant",
      email: "accountant@example.local",
      role: "accountant",
      password: "sample-accountant",
    });
    await insertLoginUser(pool, {
      id: adminId,
      name: "Site Admin",
      email: "admin@example.local",
      role: "admin",
      password: "sample-admin",
      twoFactorEnabled: false,
    });
    await pool.query("update `user` set language = 'en' where id = ?", [ids.manager]);
    const managerPassword = await hashPassword("sample-manager");
    const now = new Date("2026-01-01T00:00:00.000Z");
    await pool.query(
      `insert into account
        (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values (?, ?, 'credential', ?, ?, ?, ?)`,
      [
        "31111111-1111-4111-8111-111111111111",
        ids.manager,
        ids.manager,
        managerPassword,
        now,
        now,
      ],
    );
    await place(item(ids.hammer), ids.warehouse, "2026-02-02T09:00:00.000Z");
    await place(person(ids.jonas), ids.warehouse, "2026-02-01T08:00:00.000Z");
    headerState.current = new Headers({ "sec-fetch-site": "same-origin" });
  });

  afterAll(async () => {
    await pool.end();
  });

  it("lets a manager record a move as the signed-in actor", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      type: "move",
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      employeeId: ids.jonas,
      effectiveAtLocal: "2026-02-12T13:10",
      note: "Handed to Jonas",
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select recorded_by, type, to_location_id from movements where id = ?",
      [result.movementId],
    );
    expect(rows[0]?.recorded_by).toBe(ids.manager);
    expect(rows[0]?.type).toBe("move");
    expect(rows[0]?.to_location_id).toBe(ids.vilnius);
  });

  it("lets an admin record a return", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await move(item(ids.hammer), ids.warehouse, ids.vilnius, "2026-02-12T11:10:00.000Z");
    await signIn("admin@example.local", "sample-admin");
    await pool.query("update `user` set two_factor_enabled = 1 where id = ?", [
      adminId,
    ]);
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      type: "return",
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.vilnius,
      toLocationId: ids.warehouse,
      effectiveAtLocal: localNow(),
    });
    expect(result.ok).toBe(true);
  });

  it("refuses an accountant and does not write a movement", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("accountant@example.local", "sample-accountant");
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      type: "move",
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAtLocal: localNow(),
    });
    expect(result).toEqual({
      ok: false,
      message: "You do not have access to this action.",
    });
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select id from movements where type = 'move'",
    );
    expect(rows).toHaveLength(0);
  });

  it("refuses a signed-out caller", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    headerState.current = new Headers({ cookie: "language=en" });
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      type: "move",
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAtLocal: localNow(),
    });
    expect(result).toEqual({
      ok: false,
      message: "Sign in to continue.",
    });
  });

  it.each([
    { subject: "equipment", type: "move", subjectId: ids.hammer },
    { subject: "employee", type: "move", subjectId: ids.jonas },
  ])("moves $subject and logs it", async ({ subject, type, subjectId }) => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      subject,
      subjectId,
      type,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      effectiveAtLocal: localNow(),
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select action from activity_log where entity_id = ?",
      [result.movementId],
    );
    expect(rows).toEqual([{ action: "movement.record" }]);
  });

  it("sets something without a site to its first site", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      subject: "employee",
      subjectId: ids.aiste,
      type: "receive",
      fromLocationId: "",
      toLocationId: ids.vilnius,
      effectiveAtLocal: localNow(),
    });
    expect(result.ok).toBe(true);
  });

  it("explains why a move was refused", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    const attempt = (change: Record<string, string>) =>
      recordHandover({
        requestId: crypto.randomUUID(),
        subject: "equipment",
        subjectId: ids.hammer,
        type: "move",
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        effectiveAtLocal: localNow(),
        ...change,
      });
    for (const [change, message] of [
      [{ toLocationId: "" }, "Choose a site."],
      [{ toLocationId: ids.warehouse }, "Choose a different site. It is already there."],
      [{ subject: "person" }, "Choose what kind of move this is."],
      [{ type: "correction" }, "Choose what kind of move this is."],
      [
        { subject: "employee", subjectId: ids.jonas, type: "return" },
        "Choose what kind of move this is.",
      ],
      [{ effectiveAtLocal: "tomorrow" }, "Choose a valid date and time."],
      [{ requestId: "1" }, "This move is missing a request id."],
    ] as const) {
      expect(await attempt(change)).toEqual({ ok: false, message });
    }
    expect(await attempt({ fromLocationId: ids.kaunas })).toMatchObject({
      ok: false,
      message: expect.stringMatching(/was not at Kaunas fit-out/),
    });
  });

  it("explains a refusal in the signed-in person's language", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await pool.query("update `user` set language = 'lt' where id = ?", [ids.manager]);
    await signIn("manager@example.local", "sample-manager");
    const attempt = (change: Record<string, string>) =>
      recordHandover({
        requestId: crypto.randomUUID(),
        subject: "equipment",
        subjectId: ids.hammer,
        type: "move",
        fromLocationId: ids.warehouse,
        toLocationId: ids.vilnius,
        effectiveAtLocal: localNow(),
        ...change,
      });
    expect(await attempt({ toLocationId: "" })).toEqual({
      ok: false,
      message: "Pasirinkite vietą.",
    });
    expect(await attempt({ fromLocationId: ids.kaunas })).toMatchObject({
      ok: false,
      message: expect.stringMatching(
        /^Pagal istoriją \d{4}-\d{2}-\d{2} \d{2}:\d{2} Bosch rotary hammer buvo kitur: „Main warehouse“, o ne „Kaunas fit-out“\.$/,
      ),
    });
  });

  it("blocks a cross-site submission", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    headerState.current.set("sec-fetch-site", "cross-site");
    const result = await recordHandover({
      requestId: crypto.randomUUID(),
      type: "move",
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.warehouse,
      toLocationId: ids.vilnius,
      effectiveAtLocal: localNow(),
    });
    expect(result).toEqual({
      ok: false,
      message: "This request was blocked because it came from another site.",
    });
  });

  it("records one movement when the same request is submitted twice", async () => {
    const { recordHandover } = await import("@/app/move/actions");
    await signIn("manager@example.local", "sample-manager");
    const requestId = crypto.randomUUID();
    const payload = {
      requestId,
      type: "move" as const,
      subject: "equipment",
      subjectId: ids.hammer,
      fromLocationId: ids.warehouse,
      toLocationId: ids.kaunas,
      effectiveAtLocal: localNow(),
    };
    const [first, second] = await Promise.all([
      recordHandover(payload),
      recordHandover(payload),
    ]);
    const successes = [first, second].filter((result) => result.ok);
    expect(successes.length).toBeGreaterThanOrEqual(1);
    const replay = await recordHandover(payload);
    expect(replay.ok).toBe(true);
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select id from movements where type = 'move' and item_id = ?",
      [ids.hammer],
    );
    expect(rows).toHaveLength(1);
  });
});
