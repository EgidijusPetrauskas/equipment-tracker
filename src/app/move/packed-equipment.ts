import type { PlacementStatus } from "@/lib/subjects";

export type MoveEquipment = {
  id: string;
  name: string;
  inventoryNumber: string;
  serialNumber: string | null;
  status: PlacementStatus;
  placeId: string | null;
  holderId: string | null;
};

/**
 * One item without field names, with its place and employee as positions in the catalog lists.
 * The list can hold thousands of items and goes to phones, and this halves its size.
 */
export type PackedEquipment = [
  id: string,
  name: string,
  inventoryNumber: string,
  serialNumber: string | null,
  status: PlacementStatus,
  place: number,
  holder: number,
];

type WithId = { id: string };

const positions = (rows: WithId[]) => new Map(rows.map((row, index) => [row.id, index]));

export function packEquipment(
  equipment: MoveEquipment[],
  places: WithId[],
  employees: WithId[],
): PackedEquipment[] {
  const placeAt = positions(places);
  const employeeAt = positions(employees);
  return equipment.map((row) => [
    row.id,
    row.name,
    row.inventoryNumber,
    row.serialNumber,
    row.status,
    placeAt.get(row.placeId ?? "") ?? -1,
    employeeAt.get(row.holderId ?? "") ?? -1,
  ]);
}

export function unpackEquipment(
  packed: PackedEquipment[],
  places: WithId[],
  employees: WithId[],
): MoveEquipment[] {
  return packed.map(([id, name, inventoryNumber, serialNumber, status, place, holder]) => ({
    id,
    name,
    inventoryNumber,
    serialNumber,
    status,
    placeId: places[place]?.id ?? null,
    holderId: employees[holder]?.id ?? null,
  }));
}
