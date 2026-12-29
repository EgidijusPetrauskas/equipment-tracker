import { describe, expect, it } from "vitest";
import { dictionaries } from "@/i18n/dictionaries";
import { buildMonthReport, cellLabel, type MonthSubject } from "@/lib/month-report";
import type { RepairEvent } from "@/lib/repairs";

const { lt, en } = dictionaries;

const sites = [
  { id: "warehouse", name: "Main warehouse" },
  { id: "vilnius", name: "Vilnius" },
  { id: "kaunas", name: "Kaunas" },
];

function event(
  id: string,
  type: string,
  from: string | null,
  to: string | null,
  at: string,
  corrects: string | null = null,
): RepairEvent {
  const when = new Date(at);
  return {
    id,
    type,
    correctsMovementId: corrects,
    fromLocationId: from,
    toLocationId: to,
    employeeId: null,
    effectiveAt: when,
    recordedAt: when,
  };
}

function subject(events: RepairEvent[], extra: Partial<MonthSubject> = {}): MonthSubject {
  return {
    id: "hammer",
    label: "EQ-1001 Hammer",
    archived: false,
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    events,
    archiveChanges: [],
    ...extra,
  };
}

describe("month report", () => {
  it("shows the site at the end of each day, marks repair, and counts days", () => {
    const report = buildMonthReport({
      month: "2026-02",
      sites,
      withRepair: true,
      now: new Date("2026-03-01T10:00:00.000Z"),
      timeZone: "Europe/Vilnius",
      subjects: [
        subject([
          event("1", "receive", null, "warehouse", "2026-02-02T09:00:00.000Z"),
          event("2", "move", "warehouse", "vilnius", "2026-02-10T10:00:00.000Z"),
          event("3", "repair", "vilnius", "vilnius", "2026-02-12T08:00:00.000Z"),
          event("4", "repair_done", "vilnius", "vilnius", "2026-02-14T08:00:00.000Z"),
        ]),
      ],
    });

    const day = (date: string) => report.days.indexOf(date);
    expect(cellLabel(en, report.cells[day("2026-02-01")]![0]!)).toBe("");
    expect(cellLabel(en, report.cells[day("2026-02-02")]![0]!)).toBe("Main warehouse");
    expect(cellLabel(en, report.cells[day("2026-02-10")]![0]!)).toBe("Vilnius");
    expect(cellLabel(en, report.cells[day("2026-02-12")]![0]!)).toBe("Vilnius · In repair");
    expect(cellLabel(lt, report.cells[day("2026-02-12")]![0]!)).toBe("Vilnius · Remontuojama");
    expect(cellLabel(en, report.cells[day("2026-02-13")]![0]!)).toBe("Vilnius · In repair");
    expect(cellLabel(en, report.cells[day("2026-02-14")]![0]!)).toBe("Vilnius");
    expect(report.siteDays[0]).toEqual([8, 19, 0]);
    expect(report.repairDays[0]).toBe(2);
  });

  it("leaves future days empty and hides equipment that was not there", () => {
    const report = buildMonthReport({
      month: "2026-03",
      sites,
      now: new Date("2026-03-10T10:00:00.000Z"),
      timeZone: "Europe/Vilnius",
      subjects: [
        subject([event("1", "receive", null, "kaunas", "2026-03-20T08:00:00.000Z")]),
      ],
    });
    expect(report.subjects).toEqual([]);
  });

  it("keeps only equipment that was in repair, and only days before archiving", () => {
    const repaired = subject(
      [
        event("1", "receive", null, "vilnius", "2026-02-01T08:00:00.000Z"),
        event("2", "repair", "vilnius", "vilnius", "2026-02-03T08:00:00.000Z"),
      ],
      { id: "vacuum", label: "Vacuum" },
    );
    const idle = subject(
      [event("3", "receive", null, "kaunas", "2026-02-01T08:00:00.000Z")],
      { id: "ladder", label: "Ladder" },
    );
    const archived = subject(
      [event("4", "receive", null, "warehouse", "2026-02-01T08:00:00.000Z")],
      {
        id: "old",
        label: "Old drill",
        archived: true,
        archiveChanges: [{ at: new Date("2026-02-05T20:00:00.000Z"), archived: true }],
      },
    );
    const report = buildMonthReport({
      month: "2026-02",
      sites,
      withRepair: true,
      repairsOnly: true,
      now: new Date("2026-03-01T10:00:00.000Z"),
      timeZone: "Europe/Vilnius",
      subjects: [repaired, idle, archived],
    });
    expect(report.subjects.map((row) => row.id)).toEqual(["vacuum"]);

    const all = buildMonthReport({
      month: "2026-02",
      sites,
      withRepair: true,
      now: new Date("2026-03-01T10:00:00.000Z"),
      timeZone: "Europe/Vilnius",
      subjects: [archived],
    });
    const day = (date: string) => all.days.indexOf(date);
    expect(cellLabel(en, all.cells[day("2026-02-04")]![0]!)).toBe("Main warehouse");
    expect(cellLabel(en, all.cells[day("2026-02-05")]![0]!)).toBe("");
  });
});
