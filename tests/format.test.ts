import { describe, expect, it } from "vitest";
import {
  formatDate,
  formatDateTime,
  formatEuro,
  formatQuantity,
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

  it("formats quantities with units and movement labels", () => {
    expect(formatQuantity(15, "pcs")).toBe("15 pcs");
    expect(formatQuantity(10, "m")).toBe("10 m");
    expect(movementTypeLabel("receive")).toBe("Received");
    expect(movementTypeLabel("return")).toBe("Returned to warehouse");
    expect(movementTypeLabel("use")).toBe("Used or installed");
    expect(movementTypeLabel("correction")).toBe("Correction");
  });
});
