"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import QRCode from "qrcode";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { authClient } from "@/lib/auth-client";

export function SetupTwoFactorForm({ required }: { required: boolean }) {
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [qr, setQr] = useState<string | null>(null);
  const [secret, setSecret] = useState<string | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function startSetup(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await authClient.twoFactor.enable({ password });
    setPending(false);
    if (result.error || !result.data || result.data.method !== "totp") {
      setError(result.error?.message || "Could not start authenticator setup.");
      return;
    }
    const totpURI = result.data.totpURI;
    setBackupCodes(result.data.backupCodes ?? []);
    setQr(await QRCode.toDataURL(totpURI, { margin: 1, width: 220 }));
    try {
      const url = new URL(totpURI);
      setSecret(url.searchParams.get("secret"));
    } catch {
      setSecret(null);
    }
  }

  async function confirmSetup(event: React.FormEvent) {
    event.preventDefault();
    setPending(true);
    setError(null);
    const result = await authClient.twoFactor.verifyTotp({ code });
    setPending(false);
    if (result.error) {
      setError(result.error.message || "That code was not accepted.");
      return;
    }
    router.push(required ? "/" : "/account");
    router.refresh();
  }

  if (!qr) {
    return (
      <form onSubmit={startSetup} className="flex flex-col gap-4">
        {error ? (
          <Alert variant="destructive">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        ) : null}
        <FieldGroup>
          <Field>
            <FieldLabel htmlFor="setup-password">Current password</FieldLabel>
            <Input
              id="setup-password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
            />
          </Field>
        </FieldGroup>
        <Button type="submit" className="h-10 w-full" disabled={pending}>
          {pending ? "Preparing…" : "Show QR code"}
        </Button>
      </form>
    );
  }

  return (
    <form onSubmit={confirmSetup} className="flex flex-col gap-4">
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <p className="text-sm text-muted-foreground">
        Scan this QR code with an authenticator app, then enter the 6-digit code.
        Save the backup codes somewhere safe. They are shown only once.
      </p>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={qr} alt="Authenticator QR code" className="mx-auto rounded-lg border bg-white p-2" />
      {secret ? (
        <p className="break-all text-center font-mono text-xs text-muted-foreground">
          {secret}
        </p>
      ) : null}
      <ul className="grid grid-cols-2 gap-1 rounded-lg border bg-muted/40 p-3 font-mono text-xs">
        {backupCodes.map((item) => (
          <li key={item}>{item}</li>
        ))}
      </ul>
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="setup-code">Authenticator code</FieldLabel>
          <Input
            id="setup-code"
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            value={code}
            onChange={(event) => setCode(event.target.value)}
          />
        </Field>
      </FieldGroup>
      <Button type="submit" className="h-10 w-full" disabled={pending}>
        {pending ? "Checking…" : "Turn on authenticator"}
      </Button>
    </form>
  );
}
