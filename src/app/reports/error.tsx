"use client";

import { useEffect } from "react";
import { RecordsError } from "@/components/records/page-states";
import { useI18n } from "@/i18n/client";

export default function ReportsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useI18n();
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <RecordsError title={t.reports.failedTitle} retry={retry} />;
}
