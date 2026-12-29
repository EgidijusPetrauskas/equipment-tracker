import { describe, expect, it } from "vitest";
import { dictionaries } from "@/i18n/dictionaries";
import { movementTypeLabel, placeLabel, routeLabel } from "@/lib/format";
import { formatMonth } from "@/lib/month-report";

const { lt, en } = dictionaries;

describe("display helpers", () => {
  it("names a movement for equipment and for employees", () => {
    expect(movementTypeLabel(en, "equipment", "receive")).toBe("Added");
    expect(movementTypeLabel(en, "equipment", "return")).toBe("Returned to warehouse");
    expect(movementTypeLabel(en, "equipment", "use")).toBe("Written off");
    expect(movementTypeLabel(en, "equipment", "repair")).toBe("Sent to repair");
    expect(movementTypeLabel(en, "equipment", "repair_done")).toBe("Back from repair");
    expect(movementTypeLabel(en, "employee", "receive")).toBe("Set to a site");
    expect(movementTypeLabel(en, "employee", "use")).toBe("Left the company");
    expect(movementTypeLabel(en, "employee", "correction")).toBe("Correction");
  });

  it("names a movement in Lithuanian", () => {
    expect(movementTypeLabel(lt, "equipment", "receive")).toBe("Pridėta");
    expect(movementTypeLabel(lt, "equipment", "return")).toBe("Grąžinta į sandėlį");
    expect(movementTypeLabel(lt, "equipment", "use")).toBe("Nurašyta");
    expect(movementTypeLabel(lt, "equipment", "repair")).toBe("Perduota remontuoti");
    expect(movementTypeLabel(lt, "equipment", "repair_done")).toBe("Grįžo iš remonto");
    expect(movementTypeLabel(lt, "employee", "receive")).toBe("Nurodyta vieta");
    expect(movementTypeLabel(lt, "employee", "use")).toBe("Nebedirba");
  });

  it("shows where something went, or why it is nowhere", () => {
    const row = {
      subject: "equipment" as const,
      type: "use" as const,
      fromLocationName: "Sandėlis",
      toLocationName: null,
    };
    expect(routeLabel(lt, row)).toBe("Sandėlis → Nurašyta (senas įrašas)");
    expect(routeLabel(en, row)).toBe("Sandėlis → Written off (old record)");
    expect(routeLabel(lt, { ...row, type: "correction" }, "receive")).toBe(
      "Sandėlis → Vieta nenurodyta",
    );
    expect(routeLabel(lt, { ...row, fromLocationName: null, toLocationName: "Kaunas" })).toBe(
      "→ Kaunas",
    );
    expect(
      routeLabel(
        lt,
        {
          subject: "equipment",
          type: "repair",
          fromLocationName: "Kaunas",
          toLocationName: "Kaunas",
        },
      ),
    ).toBe("Kaunas");
    const nowhere = { subject: "employee" as const, status: "ended" as const, locationName: null };
    expect(placeLabel(lt, nowhere)).toBe("Nebedirba");
    expect(placeLabel(en, nowhere)).toBe("Left the company");
  });

  it("names a month in both languages", () => {
    expect(formatMonth("2026-03", "en-GB")).toBe("March 2026");
    expect(formatMonth("2026-03", "lt-LT")).toBe("2026 m. kovas");
  });
});
