"use client";

import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/client";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function AdminError({
  retry,
}: {
  error: Error & { digest?: string };
  retry: () => void;
}) {
  const { t } = useI18n();
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>{t.admin.failedTitle}</AlertTitle>
        <AlertDescription>
          {t.admin.failed}
        </AlertDescription>
      </Alert>
      <Button type="button" onClick={retry}>
        {t.common.tryAgain}
      </Button>
    </div>
  );
}
