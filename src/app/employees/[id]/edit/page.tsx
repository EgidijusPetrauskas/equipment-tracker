import { SubjectFormPage } from "@/components/records/subject-form-page";

export default function EditEmployeePage({ params }: { params: Promise<{ id: string }> }) {
  return <SubjectFormPage subject="employee" params={params} />;
}
