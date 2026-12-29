"use server";

import { getI18n } from "@/i18n/server";
import type { ActionResult } from "@/lib/action-result";
import type { Permission } from "@/lib/permissions";
import { readOptionalString, readString, runRecordAction } from "@/lib/record-actions";
import {
  archiveSubject,
  correctMovement,
  createEmployee,
  createEquipment,
  parseAppDateTimeLocal,
  restoreSubject,
  updateEmployee,
  updateEquipment,
} from "@/lib/records";
import { requirePermission } from "@/lib/session";
import { isSubject, subjectHref, type Subject } from "@/lib/subjects";

/** Server actions for equipment and employees. Both kinds of record use the same steps. */

const WRITE: Record<Subject, Permission> = {
  equipment: "equipment.write",
  employee: "employees.write",
};

async function runSubjectAction(
  subject: Subject,
  id: string | null,
  work: (actorUserId: string) => Promise<string | void>,
): Promise<ActionResult> {
  if (!isSubject(subject)) {
    return { ok: false, error: (await getI18n()).t.errors.unexpected };
  }
  return runRecordAction(WRITE[subject], work, id ? [subjectHref(subject, id)] : []);
}

function readEquipment(formData: FormData) {
  return {
    inventoryNumber: readString(formData, "inventoryNumber"),
    name: readString(formData, "name"),
    serialNumber: readOptionalString(formData, "serialNumber"),
    purchaseValue: readOptionalString(formData, "purchaseValue"),
  };
}

function readEmployee(formData: FormData) {
  return {
    name: readString(formData, "name"),
    phone: readOptionalString(formData, "phone"),
  };
}

export async function createSubjectAction(
  subject: Subject,
  formData: FormData,
): Promise<ActionResult> {
  return runSubjectAction(subject, null, async (actorUserId) => {
    await requirePermission("movements.record");
    const placement = {
      toLocationId: readString(formData, "toLocationId"),
      employeeId: subject === "equipment" ? readOptionalString(formData, "employeeId") : null,
      effectiveAt: parseAppDateTimeLocal(readOptionalString(formData, "effectiveAt")),
      note: readOptionalString(formData, "note"),
    };
    return subject === "equipment"
      ? createEquipment(actorUserId, { ...readEquipment(formData), placement })
      : createEmployee(actorUserId, { ...readEmployee(formData), placement });
  });
}

export async function updateSubjectAction(
  subject: Subject,
  id: string,
  formData: FormData,
): Promise<ActionResult> {
  return runSubjectAction(subject, id, async (actorUserId) => {
    if (subject === "equipment") {
      await updateEquipment(actorUserId, id, readEquipment(formData));
    } else {
      await updateEmployee(actorUserId, id, readEmployee(formData));
    }
  });
}

export async function archiveSubjectAction(
  subject: Subject,
  id: string,
): Promise<ActionResult> {
  return runSubjectAction(subject, id, (actorUserId) =>
    archiveSubject(actorUserId, subject, id),
  );
}

export async function restoreSubjectAction(
  subject: Subject,
  id: string,
): Promise<ActionResult> {
  return runSubjectAction(subject, id, (actorUserId) =>
    restoreSubject(actorUserId, subject, id),
  );
}

export async function correctMovementAction(
  movementId: string,
  note: string,
): Promise<ActionResult> {
  return runRecordAction(
    "movements.correct",
    (actorUserId) => correctMovement(actorUserId, movementId, note),
    [],
  );
}
