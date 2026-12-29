"use server";

import {
  readCheckbox,
  readOptionalString,
  readString,
  runRecordAction,
} from "@/lib/record-actions";
import { requirePermission } from "@/lib/session";
import {
  archiveEquipment,
  correctMovement,
  createEquipment,
  deleteEquipment,
  parseAppDateTimeLocal,
  receiveMoreStock,
  restoreEquipment,
  updateEquipment,
} from "@/lib/records";
import type { ActionResult } from "@/lib/action-result";

export async function createEquipmentAction(
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "equipment.write",
    async (actorUserId) => {
      const kind = readString(formData, "kind") === "quantity" ? "quantity" : "individual";
      const receiveNow = readCheckbox(formData, "receiveNow");
      if (receiveNow) {
        await requirePermission("movements.record");
      }
      return createEquipment(actorUserId, {
        kind,
        inventoryNumber: readString(formData, "inventoryNumber"),
        name: readString(formData, "name"),
        serialNumber: readOptionalString(formData, "serialNumber"),
        unit: readOptionalString(formData, "unit"),
        purchaseValue: readOptionalString(formData, "purchaseValue"),
        receiveNow,
        receive: receiveNow
          ? {
              toLocationId: readString(formData, "toLocationId"),
              quantity:
                kind === "individual"
                  ? 1
                  : Number(readString(formData, "quantity") || "0"),
              employeeId: readOptionalString(formData, "employeeId"),
              effectiveAt: parseAppDateTimeLocal(
                readOptionalString(formData, "effectiveAt"),
              ),
              note: readOptionalString(formData, "note"),
            }
          : undefined,
      });
    },
    ["/equipment"],
  );
}

export async function updateEquipmentAction(
  itemId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "equipment.write",
    async (actorUserId) => {
      await updateEquipment(actorUserId, itemId, {
        inventoryNumber: readString(formData, "inventoryNumber"),
        name: readString(formData, "name"),
        serialNumber: readOptionalString(formData, "serialNumber"),
        unit: readOptionalString(formData, "unit"),
        purchaseValue: readOptionalString(formData, "purchaseValue"),
      });
    },
    [`/equipment/${itemId}`],
  );
}

export async function receiveStockAction(
  itemId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "movements.record",
    async (actorUserId) => {
      await receiveMoreStock(actorUserId, itemId, {
        toLocationId: readString(formData, "toLocationId"),
        quantity: Number(readString(formData, "quantity") || "0"),
        employeeId: readOptionalString(formData, "employeeId"),
        effectiveAt: parseAppDateTimeLocal(
          readOptionalString(formData, "effectiveAt"),
        ),
        note: readOptionalString(formData, "note"),
      });
    },
    [`/equipment/${itemId}`],
  );
}

export async function archiveEquipmentAction(itemId: string): Promise<ActionResult> {
  return runRecordAction(
    "equipment.write",
    async (actorUserId) => {
      await archiveEquipment(actorUserId, itemId);
    },
    [`/equipment/${itemId}`],
  );
}

export async function restoreEquipmentAction(itemId: string): Promise<ActionResult> {
  return runRecordAction(
    "equipment.write",
    async (actorUserId) => {
      await restoreEquipment(actorUserId, itemId);
    },
    [`/equipment/${itemId}`],
  );
}

export async function deleteEquipmentAction(itemId: string): Promise<ActionResult> {
  return runRecordAction(
    "equipment.write",
    async (actorUserId) => {
      await deleteEquipment(actorUserId, itemId);
    },
    ["/equipment"],
  );
}

export async function correctMovementAction(
  formData: FormData,
): Promise<ActionResult> {
  const movementId = readString(formData, "movementId");
  const itemId = readOptionalString(formData, "itemId");
  const locationId = readOptionalString(formData, "locationId");
  const employeeId = readOptionalString(formData, "employeeId");
  return runRecordAction(
    "movements.correct",
    async (actorUserId) => {
      await correctMovement(
        actorUserId,
        movementId,
        readOptionalString(formData, "note"),
      );
    },
    [
      itemId ? `/equipment/${itemId}` : "/equipment",
      locationId ? `/sites/${locationId}` : "/sites",
      employeeId ? `/employees/${employeeId}` : "/employees",
    ],
  );
}
