"use client";

import { Button } from "@/components/ui/button";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";

export default function AdminError({
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-4">
      <Alert variant="destructive">
        <AlertTitle>Admin could not load</AlertTitle>
        <AlertDescription>
          The users or activity list failed to load. Try again. If it keeps failing,
          check that you are signed in as an admin.
        </AlertDescription>
      </Alert>
      <Button type="button" onClick={reset}>
        Try again
      </Button>
    </div>
  );
}
