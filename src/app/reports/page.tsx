import { StubPage } from "@/components/stub-page";
import { requireAppPage } from "@/lib/session";

export default async function ReportsPage() {
  await requireAppPage();
  return (
    <StubPage
      title="Reports"
      description="Pick a date, review locations, and download the Excel file."
    />
  );
}
