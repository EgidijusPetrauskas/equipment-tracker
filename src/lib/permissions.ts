import type { AppRole } from "@/lib/roles";

export const PERMISSIONS = [
  "records.view",
  "reports.export",
  "movements.record",
  "movements.correct",
  "equipment.write",
  "sites.write",
  "employees.write",
  "users.manage",
  "activity.view",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * One permission map for the whole app.
 * Admin: everything.
 * Manager: record movements and corrections, add/edit/archive equipment, sites
 * and employees, view and export.
 * Accountant: view and export only.
 * Only admins manage users and see the activity log.
 */
export const ROLE_PERMISSIONS: Record<AppRole, readonly Permission[]> = {
  admin: PERMISSIONS,
  manager: [
    "records.view",
    "reports.export",
    "movements.record",
    "movements.correct",
    "equipment.write",
    "sites.write",
    "employees.write",
  ],
  accountant: ["records.view", "reports.export"],
};

export function permissionsForRole(role: AppRole): readonly Permission[] {
  return ROLE_PERMISSIONS[role];
}

export function hasPermission(role: AppRole, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role].includes(permission);
}

export function canAccessNav(
  role: AppRole,
  item: "home" | "equipment" | "sites" | "employees" | "reports" | "admin" | "account",
): boolean {
  switch (item) {
    case "home":
    case "equipment":
    case "sites":
    case "employees":
    case "account":
      return hasPermission(role, "records.view");
    case "reports":
      return hasPermission(role, "reports.export") || hasPermission(role, "records.view");
    case "admin":
      return hasPermission(role, "users.manage") || hasPermission(role, "activity.view");
    default:
      return false;
  }
}
