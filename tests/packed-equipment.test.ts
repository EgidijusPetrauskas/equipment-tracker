import { expect, it } from "vitest";
import { packEquipment, unpackEquipment, type MoveEquipment } from "@/app/move/packed-equipment";

it("gives back the same equipment after packing", () => {
  const places = [{ id: "warehouse" }, { id: "vilnius" }];
  const employees = [{ id: "aiste" }, { id: "jonas" }];
  const equipment: MoveEquipment[] = [
    {
      id: "1", name: "Hammer", inventoryNumber: "EQ-1", serialNumber: "S-1",
      status: "placed", placeId: "vilnius", holderId: "jonas", inRepair: true,
    },
    {
      id: "2", name: "Laser", inventoryNumber: "EQ-2", serialNumber: null,
      status: "placed", placeId: "warehouse", holderId: null, inRepair: false,
    },
    {
      id: "3", name: "Ladder", inventoryNumber: "EQ-3", serialNumber: null,
      status: "ended", placeId: null, holderId: null, inRepair: false,
    },
  ];
  expect(
    unpackEquipment(packEquipment(equipment, places, employees), places, employees),
  ).toEqual(equipment);
});
