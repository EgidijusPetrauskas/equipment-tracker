"use client";

import { useActionState } from "react";
import { useRouter } from "next/navigation";
import { receiveStockAction } from "@/app/equipment/actions";
import type { ActionResult } from "@/lib/action-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Field, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm";

export function ReceiveForm({
  itemId,
  unit,
  locations,
  employees,
  defaultDateTime,
}: {
  itemId: string;
  unit: string;
  locations: Array<{ id: string; name: string; kind: string }>;
  employees: Array<{ id: string; name: string }>;
  defaultDateTime: string;
}) {
  const router = useRouter();
  const [state, formAction, pending] = useActionState(
    async (_prev: ActionResult | null, formData: FormData) => {
      const result = await receiveStockAction(itemId, formData);
      if (result.ok) {
        router.push(`/equipment/${itemId}`);
        router.refresh();
      }
      return result;
    },
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FieldGroup>
        <Field>
          <FieldLabel htmlFor="toLocationId">Received into</FieldLabel>
          <select
            id="toLocationId"
            name="toLocationId"
            required
            className={selectClass}
            defaultValue={
              locations.find((location) => location.kind === "warehouse")?.id ??
              locations[0]?.id
            }
          >
            {locations.map((location) => (
              <option key={location.id} value={location.id}>
                {location.name}
                {location.kind === "warehouse" ? " (warehouse)" : ""}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="quantity">Amount received ({unit})</FieldLabel>
          <Input
            id="quantity"
            name="quantity"
            type="number"
            min={1}
            step={1}
            required
            className="h-11"
            defaultValue={1}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="employeeId">Employee (optional)</FieldLabel>
          <select id="employeeId" name="employeeId" className={selectClass} defaultValue="">
            <option value="">No employee</option>
            {employees.map((employee) => (
              <option key={employee.id} value={employee.id}>
                {employee.name}
              </option>
            ))}
          </select>
        </Field>
        <Field>
          <FieldLabel htmlFor="effectiveAt">When it arrived</FieldLabel>
          <Input
            id="effectiveAt"
            name="effectiveAt"
            type="datetime-local"
            className="h-11"
            defaultValue={defaultDateTime}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="note">Note (optional)</FieldLabel>
          <Textarea id="note" name="note" />
        </Field>
      </FieldGroup>
      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}
      <Button type="submit" className="h-11 px-4" disabled={pending}>
        {pending ? "Saving…" : "Receive stock"}
      </Button>
    </form>
  );
}
