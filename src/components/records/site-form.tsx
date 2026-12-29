"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { createSiteAction, updateSiteAction } from "@/app/sites/actions";
import type { ActionResult } from "@/lib/action-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function SiteForm({
  mode,
  locationId,
  initial,
}: {
  mode: "create" | "edit";
  locationId?: string;
  initial?: { name: string; address: string | null };
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    async (_prev: ActionResult | null, formData: FormData) => {
      const result =
        mode === "create"
          ? await createSiteAction(formData)
          : await updateSiteAction(locationId!, formData);
      if (result.ok) {
        router.push(result.id ? `/sites/${result.id}` : `/sites/${locationId}`);
      }
      return result;
    },
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Site name</FieldLabel>
          <Input
            id="name"
            name="name"
            required
            className="h-11"
            defaultValue={initial?.name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="address">Address (optional)</FieldLabel>
          <Input
            id="address"
            name="address"
            className="h-11"
            defaultValue={initial?.address ?? ""}
          />
        </Field>
      </FieldGroup>
      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 px-4" disabled={pending}>
        {pending ? "Saving…" : mode === "create" ? "Save site" : "Save changes"}
      </Button>
    </form>
  );
}
