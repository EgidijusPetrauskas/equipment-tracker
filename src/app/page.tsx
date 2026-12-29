import { StubPage } from "@/components/stub-page";
import { requireAppPage } from "@/lib/session";

export default async function HomePage() {
  await requireAppPage();
  return (
    <StubPage
      title="Home"
      description="Search equipment, start a move, and review recent handovers."
    />
  );
}
