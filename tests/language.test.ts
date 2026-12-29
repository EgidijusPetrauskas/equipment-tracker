import mysql from "mysql2/promise";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { loadReportFilterOptions } from "@/app/reports/data";
import { pagePlacements } from "@/lib/placements";
import { insertUser, resetAuthTables, signIn } from "./auth-helpers";
import { openPool, resetDatabase } from "./db-fixture";

let requestHeaders = new Headers();

vi.mock("next/headers", async () => {
  const { nextHeaders } = await import("./next-headers");
  return nextHeaders(() => requestHeaders);
});

async function languageCookie() {
  const { cookies } = await import("next/headers");
  return (await cookies()).get("language")?.value;
}

vi.mock("next/cache", () => ({
  revalidatePath: () => undefined,
}));

const userId = "11111111-1111-4111-8111-111111111111";

describe("language choice", () => {
  let pool: mysql.Pool;

  beforeAll(async () => {
    await resetDatabase();
    pool = await openPool();
  });

  beforeEach(async () => {
    requestHeaders = new Headers();
    await resetAuthTables(pool);
    await insertUser(pool, {
      id: userId,
      name: "Rūta",
      email: "ruta@example.local",
      password: "sample-manager",
      role: "manager",
    });
  });

  afterAll(async () => {
    await pool.end();
  });

  async function savedLanguage() {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      "select language from `user` where id = ?",
      [userId],
    );
    return rows[0]?.language;
  }

  it("starts every user in Lithuanian", async () => {
    const { getLocale } = await import("@/i18n/server");
    expect(await savedLanguage()).toBe("lt");
    expect(await getLocale()).toBe("lt");
  });

  it("uses the cookie before sign-in and the saved choice after it", async () => {
    const { getLocale } = await import("@/i18n/server");
    requestHeaders = new Headers({ cookie: "language=en" });
    expect(await getLocale()).toBe("en");

    const { cookie, response } = await signIn("ruta@example.local", "sample-manager");
    expect(response.headers.getSetCookie().filter((value) => value.startsWith("language="))).toEqual(
      ["language=lt; Path=/; Max-Age=31536000; SameSite=Lax"],
    );
    requestHeaders = new Headers({ cookie: `language=en; ${cookie}` });
    expect(await getLocale()).toBe("lt");
  });

  it("saves a signed-in user's choice in the database and the cookie", async () => {
    const { setLanguageAction } = await import("@/i18n/actions");
    const { getLocale } = await import("@/i18n/server");
    const { cookie } = await signIn("ruta@example.local", "sample-manager");
    requestHeaders = new Headers({ cookie });
    expect(await setLanguageAction("en")).toEqual({ ok: true });
    expect(await savedLanguage()).toBe("en");
    expect(await languageCookie()).toBe("en");
    expect(await getLocale()).toBe("en");

    const elsewhere = await signIn("ruta@example.local", "sample-manager", "203.0.113.99");
    expect(elsewhere.cookie).toContain("language=en");
  });

  it("only sets the cookie when nobody is signed in, and uses it in the same request", async () => {
    const { setLanguageAction } = await import("@/i18n/actions");
    const { getLocale } = await import("@/i18n/server");
    expect(await setLanguageAction("en")).toEqual({ ok: true });
    expect(await getLocale()).toBe("en");
    expect(await savedLanguage()).toBe("lt");
  });

  it("refuses unknown languages and cross-site requests", async () => {
    const { setLanguageAction } = await import("@/i18n/actions");
    expect(await setLanguageAction("de")).toEqual({
      ok: false,
      error: "Pasirinkite lietuvių arba anglų kalbą.",
    });
    requestHeaders = new Headers({ cookie: "language=en", "sec-fetch-site": "cross-site" });
    expect(await setLanguageAction("lt")).toEqual({
      ok: false,
      error: "This request was blocked because it came from another site.",
    });
    expect(await languageCookie()).toBe("en");
  });

  it("sorts and finds Lithuanian names in the database", async () => {
    const now = new Date();
    await pool.query("delete from employees");
    for (const name of ["Žana", "Zita", "Šarūnas", "Saulius", "Česlovas", "Cecilija", "Dalia"]) {
      await pool.query(
        "insert into employees (id, name, archived, created_at, updated_at) values (?, ?, 0, ?, ?)",
        [crypto.randomUUID(), name, now, now],
      );
    }
    const all = await pagePlacements("employee");
    expect(all.rows.map((row) => row.name)).toEqual([
      "Cecilija",
      "Česlovas",
      "Dalia",
      "Saulius",
      "Šarūnas",
      "Zita",
      "Žana",
    ]);
    await pool.query("delete from locations where kind = 'site'");
    for (const name of ["Žirmūnai", "Šiauliai", "Kaunas", "Alytus"]) {
      await pool.query(
        "insert into locations (id, kind, name, archived, created_at, updated_at) values (?, 'site', ?, 0, ?, ?)",
        [crypto.randomUUID(), name, now, now],
      );
    }
    const options = await loadReportFilterOptions();
    expect(options.locations.map((row) => row.name)).toEqual([
      "Alytus",
      "Kaunas",
      "Sandėlis",
      "Šiauliai",
      "Žirmūnai",
    ]);
    for (const search of ["sarunas", "ŠARŪNAS", "šarūn"]) {
      const found = await pagePlacements("employee", { search });
      expect(found.rows.map((row) => row.name)).toEqual(["Šarūnas"]);
    }
  });
});
