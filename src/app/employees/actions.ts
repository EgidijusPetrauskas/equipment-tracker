"use server";

import {
  readOptionalString,
  readString,
  runRecordAction,
} from "@/lib/record-actions";
import {
  archiveEmployee,
  createEmployee,
  deleteEmployee,
  restoreEmployee,
  updateEmployee,
} from "@/lib/records";
import type { ActionResult } from "@/lib/action-result";

export async function createEmployeeAction(
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "employees.write",
    async (actorUserId) =>
      createEmployee(actorUserId, {
        name: readString(formData, "name"),
        phone: readOptionalString(formData, "phone"),
      }),
    ["/employees"],
  );
}

export async function updateEmployeeAction(
  employeeId: string,
  formData: FormData,
): Promise<ActionResult> {
  return runRecordAction(
    "employees.write",
    async (actorUserId) => {
      await updateEmployee(actorUserId, employeeId, {
        name: readString(formData, "name"),
        phone: readOptionalString(formData, "phone"),
      });
    },
    [`/employees/${employeeId}`],
  );
}

export async function archiveEmployeeAction(
  employeeId: string,
): Promise<ActionResult> {
  return runRecordAction(
    "employees.write",
    async (actorUserId) => {
      await archiveEmployee(actorUserId, employeeId);
    },
    [`/employees/${employeeId}`],
  );
}

export async function restoreEmployeeAction(
  employeeId: string,
): Promise<ActionResult> {
  return runRecordAction(
    "employees.write",
    async (actorUserId) => {
      await restoreEmployee(actorUserId, employeeId);
    },
    [`/employees/${employeeId}`],
  );
}

export async function deleteEmployeeAction(
  employeeId: string,
): Promise<ActionResult> {
  return runRecordAction(
    "employees.write",
    async (actorUserId) => {
      await deleteEmployee(actorUserId, employeeId);
    },
    ["/employees"],
  );
}
