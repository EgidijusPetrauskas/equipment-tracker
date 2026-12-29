"use client";

import { useEffect } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";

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

  return (
    <div className="mx-auto flex w-full max-w-7xl flex-col gap-4">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">Reports</h1>
      <Alert variant="destructive">
        <AlertTitle>The reports page could not be shown</AlertTitle>
        <AlertDescription>
          Try again. If this keeps happening, reload the page or ask an admin for help.
        </AlertDescription>
      </Alert>
      <Button type="button" onClick={() => retry()}>
        Try again
      </Button>
    </div>
  );
}
