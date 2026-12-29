import { StubPage } from "@/components/stub-page";
import { requireAppPage } from "@/lib/session";

export default async function EquipmentPage() {
  await requireAppPage();
  return (
    <StubPage
      title="Equipment"
      description="Individual tools and quantity stock, with history and archive."
    />
  );
}
