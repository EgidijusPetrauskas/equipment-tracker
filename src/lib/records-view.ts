import "server-only";

import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";
import type { Subject } from "@/lib/subjects";

export type RecordsViewer = {
  canWrite: Record<Subject | "site", boolean>;
  canRecordMovements: boolean;
  canCorrectMovements: boolean;
};

export async function loadRecordsViewer(): Promise<RecordsViewer> {
  const { role } = await requireAppPage();
  return {
    canWrite: {
      equipment: hasPermission(role, "equipment.write"),
      employee: hasPermission(role, "employees.write"),
      site: hasPermission(role, "sites.write"),
    },
    canRecordMovements: hasPermission(role, "movements.record"),
    canCorrectMovements: hasPermission(role, "movements.correct"),
  };
}
