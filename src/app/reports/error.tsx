"use client";

import { useEffect } from "react";
import { RecordsError } from "@/components/records/page-states";
import { text } from "@/lib/text";

export default function ReportsError({
  error,
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return <RecordsError title={text.reports.failedTitle} retry={retry} />;
}
