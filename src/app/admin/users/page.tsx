import { getI18n } from "@/i18n/server";
import { requireAdminPage } from "@/lib/session";
import { listUsers } from "@/lib/users";
import { UsersPanel, type AdminUserView } from "../components/users-panel";

export default async function AdminUsersPage() {
  await requireAdminPage();
  const { t, dateTime } = await getI18n();
  const users = await listUsers();
  const view: AdminUserView[] = users.map((user) => ({
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role,
    banned: user.banned,
    mustChangePassword: user.mustChangePassword,
    twoFactorEnabled: user.twoFactorEnabled,
    lastLoginLabel: user.lastLoginAt ? dateTime(user.lastLoginAt) : t.users.never,
  }));
  return <UsersPanel users={view} />;
}
