import { describe, expect, it } from "vitest";
import { createI18n } from "@/i18n";
import { dictionaries } from "@/i18n/dictionaries";
import { authErrorText, errorText } from "@/i18n/errors";
import { fieldProblemText } from "@/i18n/form-validation";
import { localeFromCookieHeader } from "@/i18n/locale";
import { compareNames, fill, foldForSearch } from "@/i18n/text";
import { describeActivity } from "@/lib/activity-format";
import { AuthError } from "@/lib/auth-errors";
import { MovementError } from "@/lib/movements";
import { RecordError } from "@/lib/records";

const ZONE = "Europe/Vilnius";
const lt = createI18n("lt", ZONE);
const en = createI18n("en", ZONE);

function flatten(node: unknown, path = ""): Map<string, string> {
  if (typeof node === "string") return new Map([[path, node]]);
  const entries = new Map<string, string>();
  for (const [key, value] of Object.entries(node as Record<string, unknown>)) {
    for (const [name, text] of flatten(value, path ? `${path} > ${key}` : key)) {
      entries.set(name, text);
    }
  }
  return entries;
}

function placeholders(text: string): string[] {
  return [...text.matchAll(/\{(\w+)\}/g)].map((match) => match[1]).sort();
}

describe("messages", () => {
  const lithuanian = flatten(dictionaries.lt);
  const english = flatten(dictionaries.en);

  it("has every message in both languages", () => {
    expect([...lithuanian.keys()].sort()).toEqual([...english.keys()].sort());
    for (const [key, text] of [...lithuanian, ...english]) {
      expect(text.trim(), key).not.toBe("");
    }
  });

  it("uses the same placeholders in both languages", () => {
    for (const [key, text] of lithuanian) {
      expect(placeholders(text), key).toEqual(placeholders(english.get(key)!));
    }
  });
});

describe("Lithuanian and English formats", () => {
  it("formats dates and times in the company timezone", () => {
    const moment = "2026-02-12T11:10:00.000Z";
    expect(lt.dateTime(moment)).toBe("2026-02-12 13:10");
    expect(lt.date(moment)).toBe("2026-02-12");
    expect(en.dateTime(moment)).toBe("12 Feb 2026, 13:10");
    expect(en.date(moment)).toBe("12 Feb 2026");
    expect(lt.dateTime("2026-07-01T21:30:00.000Z")).toBe("2026-07-02 00:30");
    expect(lt.date(null)).toBe("—");
  });

  it("formats numbers and euro amounts", () => {
    expect(lt.euro("1234.5")).toBe("1\u00a0234,50\u00a0€");
    expect(en.euro("1234.5")).toBe("€1,234.50");
    expect(lt.number(12345.5)).toBe("12\u00a0345,5");
    expect(lt.euro("")).toBe("—");
  });

  it("picks the Lithuanian plural form", () => {
    const text = (count: number) => lt.plural(lt.t.counts.employees, count);
    expect([1, 21, 101].map(text)).toEqual([
      "1 darbuotojas",
      "21 darbuotojas",
      "101 darbuotojas",
    ]);
    expect([2, 9, 22].map(text)).toEqual([
      "2 darbuotojai",
      "9 darbuotojai",
      "22 darbuotojai",
    ]);
    expect([0, 10, 11, 12, 19, 20, 30, 111].map(text)).toEqual(
      [0, 10, 11, 12, 19, 20, 30, 111].map((count) => `${count} darbuotojų`),
    );
    expect(en.plural(en.t.counts.employees, 1)).toBe("1 employee");
    expect(en.plural(en.t.counts.employees, 21)).toBe("21 employees");
  });

  it("sorts and searches Lithuanian letters", () => {
    expect(
      ["Žana", "Zita", "Šarūnas", "Saulius", "Česlovas", "Cecilija", "Dalia"].sort(compareNames),
    ).toEqual(["Cecilija", "Česlovas", "Dalia", "Saulius", "Šarūnas", "Zita", "Žana"]);
    expect(foldForSearch("ĄČĘĖĮŠŲŪŽ")).toBe("aceeisuuz");
    expect(foldForSearch("Žalias kabelis")).toContain(foldForSearch("zalias"));
  });
});

describe("errors in the user's language", () => {
  it("translates by reason and keeps the English message for logs", () => {
    const movement = new MovementError("wrong_place", "notThere", {
      name: "Grąžtas",
      claimed: "Kaunas",
      actual: "Žirmūnų g. 5",
      when: new Date("2026-02-12T11:10:00.000Z"),
    });
    expect(movement.message).toBe(
      "Grąžtas was not at Kaunas on 12 Feb 2026, 13:10. The history shows Žirmūnų g. 5.",
    );
    expect(errorText(en, movement)).toBe(movement.message);
    expect(errorText(lt, movement)).toBe(
      "Pagal istoriją 2026-02-12 13:10 Grąžtas buvo kitur: „Žirmūnų g. 5“, o ne „Kaunas“.",
    );

    const inUse = new RecordError("archive_blocked", "siteHasEquipmentAndEmployees", {
      name: "Kaunas",
      equipment: { count: 12, of: "items" },
      employees: { count: 1, of: "employees" },
    });
    expect(errorText(lt, inUse)).toBe(
      "Kaunas: čia dar yra 12 įrangos vienetų ir 1 darbuotojas. Prieš archyvuodami viską perkelkite.",
    );
    expect(errorText(en, inUse)).toBe(
      "Kaunas still has 12 items and 1 employee. Move them before archiving.",
    );

    const record = new RecordError("invalid_input", "fieldRequired", {
      field: "inventoryNumber",
    });
    expect(errorText(lt, record)).toBe("Užpildykite lauką „Inventorinis numeris“.");
    expect(errorText(en, record)).toBe("Inventory number is required.");

    const repair = new MovementError("repair_state", "alreadyInRepair", {
      name: "Kopėčios",
      when: new Date("2026-02-12T11:10:00.000Z"),
    });
    expect(errorText(en, repair)).toBe("Kopėčios was already in repair on 12 Feb 2026, 13:10.");
    expect(errorText(lt, repair)).toBe("Kopėčios 2026-02-12 13:10 jau buvo remontuojama.");

    const auth = new AuthError("FORBIDDEN", "noAccess");
    expect(errorText(lt, auth)).toBe("Neturite teisės atlikti šio veiksmo.");
  });

  it("does not show the text of unexpected errors", () => {
    expect(errorText(lt, new Error("ER_DUP_ENTRY"))).toBe("Įvyko klaida. Bandykite dar kartą.");
  });

  it("translates Better Auth errors by code, then by status", () => {
    expect(authErrorText(lt.t, { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, "-")).toBe(
      "Neteisingas el. paštas arba slaptažodis.",
    );
    expect(authErrorText(en.t, { code: "INVALID_EMAIL_OR_PASSWORD", status: 401 }, "-")).toBe(
      "Invalid email or password.",
    );
    expect(authErrorText(lt.t, { status: 429 }, "-")).toBe("Per daug bandymų. Bandykite vėliau.");
    expect(authErrorText(lt.t, { code: "SOMETHING_NEW", status: 500 }, "Nepavyko.")).toBe(
      "Nepavyko.",
    );
    expect(authErrorText(lt.t, { code: "toString", status: 500 }, "Nepavyko.")).toBe("Nepavyko.");
  });

  it("translates form validation", () => {
    expect(
      fieldProblemText(lt.t, { type: "text", validity: { valueMissing: true } }),
    ).toBe("Užpildykite šį lauką.");
    expect(
      fieldProblemText(lt.t, { type: "email", validity: { typeMismatch: true } }),
    ).toBe("Įrašykite tinkamą el. pašto adresą.");
    expect(
      fieldProblemText(lt.t, { type: "password", minLength: 8, validity: { tooShort: true } }),
    ).toBe("Per trumpas tekstas. Mažiausiai ženklų: 8.");
    expect(
      fieldProblemText(lt.t, {
        type: "datetime-local",
        max: "2026-02-12T10:00",
        validity: { rangeOverflow: true },
      }),
    ).toBe("Pasirinkite ankstesnę datą.");
  });

  it("refuses to show a message with a missing value", () => {
    expect(() => fill("Labas, {name}")).toThrow(/name/);
  });
});

describe("stored activity in both languages", () => {
  const roleChange = {
    actorName: "Ona",
    action: "user.role",
    entityType: "user",
    details: JSON.stringify({ email: "jonas@example.lt", from: "manager", to: "accountant" }),
  };

  it("translates codes and leaves names alone", () => {
    expect(describeActivity(lt, roleChange)).toBe(
      "Ona pakeitė naudotojo rolę: jonas@example.lt, vadovas → buhalteris.",
    );
    expect(describeActivity(en, roleChange)).toBe(
      "Ona changed a user's role: jonas@example.lt, manager to accountant.",
    );
    expect(
      describeActivity(lt, {
        actorName: "Ona",
        action: "site.create",
        entityType: "location",
        details: JSON.stringify({ name: "Warehouse move", kind: "site" }),
      }),
    ).toBe("Ona pridėjo objektą: Warehouse move.");
    expect(
      describeActivity(lt, {
        actorName: null,
        action: "seed",
        entityType: "system",
        details: null,
      }),
    ).toBe("Sistema įkėlė pavyzdinius duomenis.");
  });
});

describe("language cookie", () => {
  it("accepts only known languages and falls back to Lithuanian", () => {
    expect(localeFromCookieHeader("a=1; language=en; b=2")).toBe("en");
    expect(localeFromCookieHeader("language=de")).toBe("lt");
    expect(localeFromCookieHeader("my-language=en")).toBe("lt");
    expect(localeFromCookieHeader(null)).toBe("lt");
  });
});
