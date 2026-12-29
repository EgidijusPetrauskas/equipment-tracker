import "server-only";

import { getAppTimezone } from "@/lib/env";
import { listPlacements, type PlacedRow } from "@/lib/placements";
import { listPlaceOptions, type PlaceOption } from "@/lib/records";
import type { PlacementStatus, Subject } from "@/lib/subjects";
import { packEquipment, type MoveEquipment, type PackedEquipment } from "./packed-equipment";

export type MoveEmployee = {
  id: string;
  name: string;
  phone: string | null;
  status: PlacementStatus;
  placeId: string | null;
};

/** Everything the move screen needs to work without waiting for the server. */
export type MoveCatalog = {
  subject: Subject;
  timeZone: string;
  places: PlaceOption[];
  employees: MoveEmployee[];
  /** When an employee is moved, only equipment that someone has. */
  equipment: PackedEquipment[];
};

function toMoveEquipment(row: PlacedRow): MoveEquipment {
  return {
    id: row.id,
    name: row.name,
    inventoryNumber: row.inventoryNumber ?? "",
    serialNumber: row.serialNumber,
    status: row.status,
    placeId: row.locationId,
    holderId: row.holderId,
    inRepair: row.inRepair,
  };
}

export async function loadMoveCatalog(subject: Subject): Promise<MoveCatalog> {
  const [places, employees, equipment] = await Promise.all([
    listPlaceOptions(),
    listPlacements("employee", { archived: false }),
    listPlacements("equipment", { archived: false }),
  ]);
  return {
    subject,
    timeZone: getAppTimezone(),
    places,
    employees: employees.map((row) => ({
      id: row.id,
      name: row.name,
      phone: row.phone,
      status: row.status,
      placeId: row.locationId,
    })),
    equipment: packEquipment(
      equipment
        .filter((row) => subject === "equipment" || row.holderId)
        .map(toMoveEquipment),
      places,
      employees,
    ),
  };
}
