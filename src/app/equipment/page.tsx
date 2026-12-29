import { SubjectListPage } from "@/components/records/subject-list-page";
import type { SearchParams } from "@/lib/paging";

export default function EquipmentListPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <SubjectListPage subject="equipment" searchParams={searchParams} />;
}
