"use client";

import { RecordsError } from "@/components/records/page-states";

export default function Error({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <RecordsError title="Sites could not be loaded" retry={retry} />;
}
