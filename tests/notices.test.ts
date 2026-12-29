import { describe, expect, it } from "vitest";
import { equipmentKeptNotice, otherSiteNotice } from "@/lib/notices";

const vilnius = { id: "v", name: "Vilnius office" };
const kaunas = { id: "k", name: "Kaunas fit-out" };

describe("notice before moving an employee", () => {
  it("lists the equipment that stays where it is", () => {
    const notice = equipmentKeptNotice("Jonas", [
      { inventoryNumber: "EQ-1", name: "Hammer", place: vilnius },
      { inventoryNumber: "EQ-2", name: "Laser", place: kaunas },
    ]);
    expect(notice?.title).toBe("Jonas still has 2 items");
    expect(notice?.items).toEqual(["EQ-1 Hammer, Vilnius office", "EQ-2 Laser, Kaunas fit-out"]);
  });

  it("is not shown when they have nothing", () => {
    expect(equipmentKeptNotice("Jonas", [])).toBeNull();
  });
});

describe("notice when equipment goes to an employee at another site", () => {
  it("names both sites", () => {
    expect(otherSiteNotice({ name: "Jonas", place: kaunas }, vilnius)).toBe(
      "Jonas is set to Kaunas fit-out, but this item will be at Vilnius office.",
    );
  });

  it("is not shown for the same site, no site, or no employee", () => {
    expect(otherSiteNotice({ name: "Jonas", place: vilnius }, vilnius)).toBeNull();
    expect(otherSiteNotice({ name: "Jonas", place: null }, vilnius)).toBeNull();
    expect(otherSiteNotice(null, vilnius)).toBeNull();
    expect(otherSiteNotice({ name: "Jonas", place: kaunas }, undefined)).toBeNull();
  });
});
