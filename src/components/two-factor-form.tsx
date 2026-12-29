"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function TwoFactorForm() {
  const router = useRouter();
  const [code, setCode] = useState("");
  const [backupCode, setBackupCode] = useState("");
  const [useBackup, setUseBackup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = useBackup
      ? await authClient.twoFactor.verifyBackupCode({ code: backupCode })
      : await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (result.error) {
      setError(result.error.message || "That code was not accepted.");
      return;
    }
    router.push("/");
    router.refresh();
  }

  return (
    <form onSubmit={onSubmit} className="flex flex-col gap-4">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <FieldGroup>
        {useBackup ? (
          <Field>
            <FieldLabel htmlFor="backup">Backup code</FieldLabel>
            <Input
              id="backup"
              value={backupCode}
              onChange={(event) => setBackupCode(event.target.value)}
              autoComplete="one-time-code"
              required
            />
          </Field>
        ) : (
          <Field>
            <FieldLabel htmlFor="totp">Authenticator code</FieldLabel>
            <Input
              id="totp"
              inputMode="numeric"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              autoComplete="one-time-code"
              required
            />
          </Field>
        )}
      </FieldGroup>
      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? "Checking…" : "Continue"}
      </Button>
      <Button
        type="button"
        variant="ghost"
        onClick={() => setUseBackup((value) => !value)}
      >
        {useBackup ? "Use an authenticator code" : "Use a backup code"}
      </Button>
    </form>
  );
}
