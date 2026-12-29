"use client";

import { RecordsError } from "@/components/records/page-states";

export default function Error({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <RecordsError title="Employees could not be loaded" retry={retry} />;
}
