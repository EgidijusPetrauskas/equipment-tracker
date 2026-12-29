import { formatDateTime } from "@/lib/format";
import { requireAdminPage } from "@/lib/session";
import { listUsers } from "@/lib/users";
import { UsersPanel, type AdminUserView } from "../components/users-panel";

export default async function AdminUsersPage() {
  await requireAdminPage();
  const users = await listUsers();
  const view: AdminUserView[] = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    banned: user.banned,
    mustChangePassword: user.mustChangePassword,
    twoFactorEnabled: user.twoFactorEnabled,
    lastLoginLabel: user.lastLoginAt ? formatDateTime(user.lastLoginAt) : "Never",
  }));
  return <UsersPanel users={view} />;
}
