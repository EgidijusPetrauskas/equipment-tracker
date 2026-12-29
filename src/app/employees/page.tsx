import { SubjectListPage } from "@/components/records/subject-list-page";
import type { SearchParams } from "@/lib/paging";

export default function EmployeeListPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return <SubjectListPage subject="employee" searchParams={searchParams} />;
}
