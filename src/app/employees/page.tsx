import { StubPage } from "@/components/stub-page";
import { requireAppPage } from "@/lib/session";

export default async function EmployeesPage() {
  await requireAppPage();
  return (
    <StubPage
      title="Employees"
      description="People who receive equipment on site. They do not sign in."
    />
  );
}
