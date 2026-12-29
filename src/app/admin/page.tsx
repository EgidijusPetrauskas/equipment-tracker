import { StubPage } from "@/components/stub-page";
import { requireAdminPage } from "@/lib/session";

export default async function AdminPage() {
  await requireAdminPage();
  return (
    <StubPage
      title="Admin"
      description="Users, roles, disabled access, password resets, and the activity log."
    />
  );
}
