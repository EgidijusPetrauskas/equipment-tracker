"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import {
  createEmployeeAction,
  updateEmployeeAction,
} from "@/app/employees/actions";
import type { ActionResult } from "@/lib/action-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export function EmployeeForm({
  mode,
  employeeId,
  initial,
}: {
  mode: "create" | "edit";
  employeeId?: string;
  initial?: { name: string; phone: string | null };
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    async (_prev: ActionResult | null, formData: FormData) => {
      const result =
        mode === "create"
          ? await createEmployeeAction(formData)
          : await updateEmployeeAction(employeeId!, formData);
      if (result.ok) {
        router.push(
          result.id ? `/employees/${result.id}` : `/employees/${employeeId}`,
        );
      }
      return result;
    },
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="name">Employee name</FieldLabel>
          <Input
            id="name"
            name="name"
            required
            className="h-11"
            defaultValue={initial?.name}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="phone">Phone (optional)</FieldLabel>
          <Input
            id="phone"
            name="phone"
            className="h-11"
            defaultValue={initial?.phone ?? ""}
          />
        </Field>
      </FieldGroup>
      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 px-4" disabled={pending}>
        {pending ? "Saving…" : mode === "create" ? "Save employee" : "Save changes"}
      </Button>
    </form>
  );
}
