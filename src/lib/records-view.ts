import "server-only";

import { hasPermission } from "@/lib/permissions";
import { requireAppPage, type SessionUser } from "@/lib/session";

export type RecordsViewer = {
  user: SessionUser | null;
  error: string | null;
  canWriteEquipment: boolean;
  canWriteSites: boolean;
  canWriteEmployees: boolean;
  canRecordMovements: boolean;
  canCorrectMovements: boolean;
};

export async function loadRecordsViewer(): Promise<RecordsViewer> {
  const user = await requireAppPage();
  return {
    user,
    error: null,
    canWriteEquipment: hasPermission(user.role, "equipment.write"),
    canWriteSites: hasPermission(user.role, "sites.write"),
    canWriteEmployees: hasPermission(user.role, "employees.write"),
    canRecordMovements: hasPermission(user.role, "movements.record"),
    canCorrectMovements: hasPermission(user.role, "movements.correct"),
  };
}
