import { SubjectFormPage } from "@/components/records/subject-form-page";

export default function EditEquipmentPage({ params }: { params: Promise<{ id: string }> }) {
  return <SubjectFormPage subject="equipment" params={params} />;
}
