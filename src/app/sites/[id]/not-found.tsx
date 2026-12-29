import { RecordsEmpty } from "@/components/records/page-states";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  const words = t.sites;
  return (
    <RecordsEmpty
      title={words.notFoundTitle}
      description={words.notFoundText}
      actionHref="/sites"
      actionLabel={words.backToList}
    />
  );
}
