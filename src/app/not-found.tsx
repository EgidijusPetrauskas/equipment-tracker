import { RecordsEmpty } from "@/components/records/page-states";
import { getI18n } from "@/i18n/server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <div className="mx-auto w-full max-w-5xl">
      <RecordsEmpty
        title={t.states.notFoundTitle}
        description={t.states.notFound}
        actionHref="/"
        actionLabel={t.states.backHome}
      />
    </div>
  );
}
