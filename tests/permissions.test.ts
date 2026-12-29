import { describe, expect, it } from "vitest";
import {
  canAccessNav,
  hasPermission,
  ROLE_PERMISSIONS,
} from "@/lib/permissions";

describe("permission map", () => {
  it("gives admins every permission, including users and the activity log", () => {
    expect(hasPermission("admin", "users.manage")).toBe(true);
    expect(hasPermission("admin", "activity.view")).toBe(true);
    expect(hasPermission("admin", "movements.record")).toBe(true);
    expect(hasPermission("admin", "reports.export")).toBe(true);
    expect(ROLE_PERMISSIONS.admin.length).toBeGreaterThan(
      ROLE_PERMISSIONS.manager.length,
    );
  });

  it("lets managers record, correct, edit records, view and export", () => {
    expect(hasPermission("manager", "movements.record")).toBe(true);
    expect(hasPermission("manager", "movements.correct")).toBe(true);
    expect(hasPermission("manager", "equipment.write")).toBe(true);
    expect(hasPermission("manager", "sites.write")).toBe(true);
    expect(hasPermission("manager", "employees.write")).toBe(true);
    expect(hasPermission("manager", "records.view")).toBe(true);
    expect(hasPermission("manager", "reports.export")).toBe(true);
    expect(hasPermission("manager", "users.manage")).toBe(false);
    expect(hasPermission("manager", "activity.view")).toBe(false);
    expect(canAccessNav("manager", "admin")).toBe(false);
  });

  it("lets accountants only view and export", () => {
    expect(hasPermission("accountant", "records.view")).toBe(true);
    expect(hasPermission("accountant", "reports.export")).toBe(true);
    expect(hasPermission("accountant", "movements.record")).toBe(false);
    expect(hasPermission("accountant", "movements.correct")).toBe(false);
    expect(hasPermission("accountant", "equipment.write")).toBe(false);
    expect(hasPermission("accountant", "sites.write")).toBe(false);
    expect(hasPermission("accountant", "employees.write")).toBe(false);
    expect(hasPermission("accountant", "users.manage")).toBe(false);
    expect(hasPermission("accountant", "activity.view")).toBe(false);
    expect(canAccessNav("accountant", "admin")).toBe(false);
    expect(canAccessNav("accountant", "reports")).toBe(true);
  });
});
