import { describe, expect, it } from "vitest";
import { createI18n } from "@/i18n";
import { equipmentKeptNotice, otherSiteNotice } from "@/lib/notices";

const lt = createI18n("lt", "Europe/Vilnius");
const en = createI18n("en", "Europe/Vilnius");
const vilnius = { id: "v", name: "Vilnius office" };
const kaunas = { id: "k", name: "Kaunas fit-out" };

describe("notice before moving an employee", () => {
  it("lists the equipment that stays where it is", () => {
    const notice = equipmentKeptNotice(en, "Jonas", [
      { inventoryNumber: "EQ-1", name: "Hammer", place: vilnius },
      { inventoryNumber: "EQ-2", name: "Laser", place: kaunas },
    ]);
    expect(notice?.title).toBe("Jonas still has 2 items");
    expect(notice?.items).toEqual(["EQ-1 Hammer, Vilnius office", "EQ-2 Laser, Kaunas fit-out"]);
  });

  it("uses the right Lithuanian form for the number", () => {
    const hammer = { inventoryNumber: "EQ-1", name: "Plaktukas", place: vilnius };
    const title = (count: number) =>
      equipmentKeptNotice(lt, "Jonas", Array.from({ length: count }, () => hammer))?.title;
    expect(title(1)).toBe("Jonas turi 1 įrangos vienetą");
    expect(title(3)).toBe("Jonas turi 3 įrangos vienetus");
    expect(title(10)).toBe("Jonas turi 10 įrangos vienetų");
  });

  it("is not shown when they have nothing", () => {
    expect(equipmentKeptNotice(en, "Jonas", [])).toBeNull();
  });
});

describe("notice when equipment goes to an employee at another site", () => {
  it("names both sites", () => {
    expect(otherSiteNotice(en.t, { name: "Jonas", place: kaunas }, vilnius)).toBe(
      "Jonas is set to Kaunas fit-out, but this item will be at Vilnius office.",
    );
  });

  it("is also in Lithuanian", () => {
    expect(otherSiteNotice(lt.t, { name: "Jonas", place: kaunas }, vilnius)).toBe(
      "Darbuotojo Jonas vieta yra „Kaunas fit-out“, o įranga bus čia: „Vilnius office“.",
    );
  });

  it("is not shown for the same site, no site, or no employee", () => {
    expect(otherSiteNotice(en.t, { name: "Jonas", place: vilnius }, vilnius)).toBeNull();
    expect(otherSiteNotice(en.t, { name: "Jonas", place: null }, vilnius)).toBeNull();
    expect(otherSiteNotice(en.t, null, vilnius)).toBeNull();
    expect(otherSiteNotice(en.t, { name: "Jonas", place: kaunas }, undefined)).toBeNull();
  });
});
