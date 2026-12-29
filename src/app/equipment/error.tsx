"use client";

import { RecordsError } from "@/components/records/page-states";
import { text } from "@/lib/text";

export default function Error({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  return <RecordsError title={text.subjects.equipment.failedTitle} retry={retry} />;
}
