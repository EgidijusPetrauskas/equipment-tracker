"use client";

import { useActionState, useState } from "react";
import { useRouter } from "next/navigation";
import {
  createEquipmentAction,
  updateEquipmentAction,
} from "@/app/equipment/actions";
import type { ActionResult } from "@/lib/action-result";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Field,
  FieldDescription,
  FieldGroup,
  FieldLabel,
} from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

type LocationOption = { id: string; name: string; kind: string };
type EmployeeOption = { id: string; name: string };

const selectClass =
  "h-11 w-full rounded-lg border border-input bg-transparent px-2.5 text-base md:text-sm";

export function EquipmentForm({
  mode,
  itemId,
  locations,
  employees,
  defaultDateTime,
  initial,
}: {
  mode: "create" | "edit";
  itemId?: string;
  locations: LocationOption[];
  employees: EmployeeOption[];
  defaultDateTime: string;
  initial?: {
    kind: "individual" | "quantity";
    inventoryNumber: string;
    name: string;
    serialNumber: string | null;
    unit: string;
    purchaseValue: string | null;
  };
}) {
  const router = useRouter();
  const [kind, setKind] = useState<"individual" | "quantity">(
    initial?.kind ?? "individual",
  );
  const [receiveNow, setReceiveNow] = useState(true);

  const [state, formAction, pending] = useActionState(
    async (_prev: ActionResult | null, formData: FormData) => {
      formData.set("kind", kind);
      if (mode === "create" && receiveNow) {
        formData.set("receiveNow", "on");
      } else {
        formData.delete("receiveNow");
      }
      const result =
        mode === "create"
          ? await createEquipmentAction(formData)
          : await updateEquipmentAction(itemId!, formData);
      if (result.ok) {
        router.push(
          result.id ? `/equipment/${result.id}` : `/equipment/${itemId}`,
        );
      }
      return result;
    },
    null,
  );

  return (
    <form action={formAction} className="flex flex-col gap-5">
      <FieldGroup>
        {mode === "create" ? (
          <Field>
            <FieldLabel htmlFor="kind">What are you adding?</FieldLabel>
            <select
              id="kind"
              className={selectClass}
              value={kind}
              onChange={(event) =>
                setKind(event.target.value as "individual" | "quantity")
              }
            >
              <option value="individual">One individual item</option>
              <option value="quantity">Quantity stock</option>
            </select>
          </Field>
        ) : null}
        <Field>
          <FieldLabel htmlFor="inventoryNumber">Inventory number</FieldLabel>
          <Input
            id="inventoryNumber"
            name="inventoryNumber"
            required
            className="h-11"
            defaultValue={initial?.inventoryNumber}
          />
        </Field>
        <Field>
          <FieldLabel htmlFor="name">Name</FieldLabel>
          <Input
            id="name"
            name="name"
            required
            className="h-11"
            defaultValue={initial?.name}
          />
        </Field>
        {kind === "individual" ? (
          <Field>
            <FieldLabel htmlFor="serialNumber">Serial number (optional)</FieldLabel>
            <Input
              id="serialNumber"
              name="serialNumber"
              className="h-11"
              defaultValue={initial?.serialNumber ?? ""}
            />
          </Field>
        ) : (
          <Field>
            <FieldLabel htmlFor="unit">Unit</FieldLabel>
            <Input
              id="unit"
              name="unit"
              className="h-11"
              defaultValue={initial?.unit ?? "pcs"}
              placeholder="pcs, m, kg"
            />
          </Field>
        )}
        <Field>
          <FieldLabel htmlFor="purchaseValue">Purchase value in euros (optional)</FieldLabel>
          <Input
            id="purchaseValue"
            name="purchaseValue"
            inputMode="decimal"
            className="h-11"
            defaultValue={initial?.purchaseValue ?? ""}
            placeholder="0.00"
          />
        </Field>
      </FieldGroup>

      {mode === "create" ? (
        <div className="flex flex-col gap-4 rounded-xl border p-4">
          <label className="flex min-h-11 items-center gap-3 text-sm font-medium">
            <Checkbox
              checked={receiveNow}
              onCheckedChange={(checked) => setReceiveNow(Boolean(checked))}
            />
            Receive this equipment now
          </label>
          <FieldDescription>
            Leave this on so the item starts with a receiving record. Turn it
            off only if you will receive it later.
          </FieldDescription>
          {receiveNow ? (
            <FieldGroup>
              <Field>
                <FieldLabel htmlFor="toLocationId">Received into</FieldLabel>
                <select
                  id="toLocationId"
                  name="toLocationId"
                  required
                  className={selectClass}
                  defaultValue={
                    locations.find((location) => location.kind === "warehouse")
                      ?.id ?? locations[0]?.id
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
              {kind === "quantity" ? (
                <Field>
                  <FieldLabel htmlFor="quantity">Amount received</FieldLabel>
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
              ) : null}
              <Field>
                <FieldLabel htmlFor="employeeId">Employee (optional)</FieldLabel>
                <select
                  id="employeeId"
                  name="employeeId"
                  className={selectClass}
                  defaultValue=""
                >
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
          ) : null}
        </div>
      ) : null}

      {state && !state.ok ? (
        <Alert variant="destructive">
          <AlertDescription>{state.error}</AlertDescription>
        </Alert>
      ) : null}

      <Button type="submit" className="h-11 px-4" disabled={pending}>
        {pending
          ? "Saving…"
          : mode === "create"
            ? "Save equipment"
            : "Save changes"}
      </Button>
    </form>
  );
}
