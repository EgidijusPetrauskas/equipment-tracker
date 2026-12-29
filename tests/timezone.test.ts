import { describe, expect, it } from "vitest";
import {
  endOfDayInAppTimezone,
  startOfDayInAppTimezone,
} from "@/lib/timezone";

describe("APP_TIMEZONE day bounds", () => {
  it("uses the winter offset for a Vilnius day before the spring change", () => {
    expect(startOfDayInAppTimezone("2026-03-28", "Europe/Vilnius").toISOString()).toBe(
      "2026-03-27T22:00:00.000Z",
    );
    expect(endOfDayInAppTimezone("2026-03-28", "Europe/Vilnius").toISOString()).toBe(
      "2026-03-28T21:59:59.999Z",
    );
  });

  it("keeps the end of the spring-forward day after clocks jump", () => {
    expect(startOfDayInAppTimezone("2026-03-29", "Europe/Vilnius").toISOString()).toBe(
      "2026-03-28T22:00:00.000Z",
    );
    expect(endOfDayInAppTimezone("2026-03-29", "Europe/Vilnius").toISOString()).toBe(
      "2026-03-29T20:59:59.999Z",
    );
  });

  it("keeps the end of the autumn fallback day after clocks go back", () => {
    expect(startOfDayInAppTimezone("2026-10-25", "Europe/Vilnius").toISOString()).toBe(
      "2026-10-24T21:00:00.000Z",
    );
    expect(endOfDayInAppTimezone("2026-10-25", "Europe/Vilnius").toISOString()).toBe(
      "2026-10-25T21:59:59.999Z",
    );
  });
});
