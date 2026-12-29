import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatEuro,
  movementTypeLabel,
} from "@/lib/format";

describe("display helpers", () => {
  it("formats dates in Europe/Vilnius", () => {
    process.env.APP_TIMEZONE = "Europe/Vilnius";
    expect(formatDateTime("2026-02-12T11:10:00.000Z")).toBe("12 Feb 2026, 13:10");
    expect(formatDate("2026-02-12T11:10:00.000Z")).toBe("12 Feb 2026");
  });

  it("formats euro amounts and leaves missing values blank", () => {
    expect(formatEuro("289.00")).toBe("€289.00");
    expect(formatEuro(415.5)).toBe("€415.50");
    expect(formatEuro(null)).toBe("—");
    expect(formatEuro("")).toBe("—");
  });

  it("names a movement for equipment and for employees", () => {
    expect(movementTypeLabel("equipment", "receive")).toBe("Added");
    expect(movementTypeLabel("equipment", "return")).toBe("Returned to warehouse");
    expect(movementTypeLabel("equipment", "use")).toBe("Written off");
    expect(movementTypeLabel("equipment", "repair")).toBe("Sent to repair");
    expect(movementTypeLabel("equipment", "repair_done")).toBe("Back from repair");
    expect(movementTypeLabel("employee", "receive")).toBe("Set to a site");
    expect(movementTypeLabel("employee", "use")).toBe("Left the company");
    expect(movementTypeLabel("employee", "correction")).toBe("Correction");
  });
});
