import { text } from "@/lib/text";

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
  employeeName: string,
  held: HeldItem[],
): EquipmentKeptNotice | null {
  if (held.length === 0) return null;
  return {
    title: text.notices.keepsEquipmentTitle(employeeName, held.length),
    text: text.notices.keepsEquipmentText,
    items: held.map((item) =>
      text.notices.itemAt(`${item.inventoryNumber} ${item.name}`, item.place?.name ?? null),
    ),
  };
}

/** Shown when equipment goes to an employee who is set to another site. This is allowed. */
export function otherSiteNotice(
  employee: { name: string; place: NoticePlace } | null | undefined,
  destination: NoticePlace | undefined,
): string | null {
  if (!employee?.place || !destination || employee.place.id === destination.id) return null;
  return text.notices.otherSite(employee.name, employee.place.name, destination.name);
}
