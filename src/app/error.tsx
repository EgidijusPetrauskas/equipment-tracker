"use client";

import { AppError } from "@/components/app-error";
import { useI18n } from "@/i18n/client";

export default function RootError({
  error,
  retry,
}: {
  error: unknown;
  retry: () => void;
}) {
  const { t } = useI18n();
  return <AppError t={t} error={error} retry={retry} />;
}
