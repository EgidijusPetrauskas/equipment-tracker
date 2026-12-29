"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import type { ActionResult } from "@/lib/action-result";

export function TextField({
  label,
  name,
  ...props
}: { label: string; name: string } & React.ComponentProps<typeof Input>) {
  return (
    <Field>
      <FieldLabel htmlFor={name}>{label}</FieldLabel>
      <Input id={name} name={name} className="h-11" {...props} />
    </Field>
  );
}

/** Saves, then opens the record. The typed values stay in place when saving is refused. */
export function RecordForm({
  action,
  basePath,
  recordId,
  submitLabel,
  children,
}: {
  action: (formData: FormData) => Promise<ActionResult>;
  basePath: string;
  recordId?: string;
  submitLabel: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();

  return (
    <form
      method="post"
      className="flex flex-col gap-5"
      onSubmit={(event) => {
        event.preventDefault();
        const formData = new FormData(event.currentTarget);
        setError(null);
        startTransition(async () => {
          const result = await action(formData);
          if (!result.ok) {
            setError(result.error);
            return;
          }
          router.push(`${basePath}/${result.id ?? recordId}`);
        });
      }}
    >
      <FieldGroup>{children}</FieldGroup>
      {error ? (
        <Alert variant="destructive">
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 px-4" disabled={pending}>
        {pending ? t.common.saving : submitLabel}
      </Button>
    </form>
  );
}
