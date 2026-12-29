import { StubPage } from "@/components/stub-page";
import { requireAppPage } from "@/lib/session";

export default async function SitesPage() {
  await requireAppPage();
  return (
    <StubPage
      title="Sites"
      description="Warehouse and job sites, with the equipment currently there."
    />
  );
}
