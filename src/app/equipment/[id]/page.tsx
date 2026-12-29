import { SubjectDetailPage } from "@/components/records/subject-detail-page";
import type { SearchParams } from "@/lib/paging";

export default function EquipmentDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return <SubjectDetailPage subject="equipment" params={params} searchParams={searchParams} />;
}
