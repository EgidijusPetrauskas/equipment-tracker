import type { I18n } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";

export type NoticePlace = { id: string; name: string } | null;

export type HeldItem = {
  inventoryNumber: string;
  name: string;
  place: NoticePlace;
};

export type EquipmentKeptNotice = {
  title: string;
  text: string;
  items: string[];
};

/** Shown before an employee is moved, because their equipment does not move with them. */
export function equipmentKeptNotice(
  { t, plural }: I18n,
  employeeName: string,
  held: HeldItem[],
): EquipmentKeptNotice | null {
  if (held.length === 0) return null;
  return {
    title: plural(t.notices.keepsEquipmentTitle, held.length, { name: employeeName }),
    text: t.notices.keepsEquipmentText,
    items: held.map(({ inventoryNumber, name, place }) => {
      const item = `${inventoryNumber} ${name}`;
      return place ? fill(t.notices.itemAt, { item, place: place.name }) : item;
    }),
  };
}

/** Shown when equipment goes to an employee who is set to another site. This is allowed. */
export function otherSiteNotice(
  t: Dictionary,
  employee: { name: string; place: NoticePlace } | null | undefined,
  destination: NoticePlace | undefined,
): string | null {
  if (!employee?.place || !destination || employee.place.id === destination.id) return null;
  return fill(t.notices.otherSite, {
    name: employee.name,
    theirSite: employee.place.name,
    itemSite: destination.name,
  });
}
