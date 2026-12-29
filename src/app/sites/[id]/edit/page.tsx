import { SiteFormPage } from "@/components/records/site-form-page";

export default function EditSitePage({ params }: { params: Promise<{ id: string }> }) {
  return <SiteFormPage params={params} />;
}
