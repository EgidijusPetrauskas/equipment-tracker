"use client";

import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { Dictionary } from "@/i18n/dictionaries";

export function AppError({
  t,
  error,
  retry,
}: {
  t: Dictionary;
  error: unknown;
  retry: () => void;
}) {
  useEffect(() => {
    console.error(error);
  }, [error]);

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>{t.states.appFailedTitle}</AlertTitle>
        <AlertDescription>{t.states.appFailed}</AlertDescription>
      </Alert>
      <Button type="button" className="h-11 w-fit px-4" onClick={() => retry()}>
        {t.common.tryAgain}
      </Button>
    </div>
  );
}
