import { SubjectDetailPage } from "@/components/records/subject-detail-page";
import type { SearchParams } from "@/lib/paging";

export default function EmployeeDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
}) {
  return <SubjectDetailPage subject="employee" params={params} searchParams={searchParams} />;
}
