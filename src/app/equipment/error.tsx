"use client";

import { RecordsError } from "@/components/records/page-states";
import { useI18n } from "@/i18n/client";

export default function Error({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useI18n();
  return <RecordsError title={t.subjects.equipment.failedTitle} retry={retry} />;
}
