"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { recordHandover } from "@/app/move/actions";
import type { MoveCatalog, MoveCatalogItem } from "@/app/move/catalog";
import { formatDateTimeLocal } from "@/app/move/datetime";
import { SearchPicker } from "@/components/search-picker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatQuantity, movementTypeLabel } from "@/lib/format";

type HandoverType = "move" | "return" | "use";

type Draft = {
  type: HandoverType;
  itemId: string | null;
  fromLocationId: string | null;
  quantity: string;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAtLocal: string;
  note: string;
  amountConfirmed: boolean;
};

function locationSummary(item: MoveCatalogItem) {
  return item.locations
    .map((location) => {
      const qty =
        item.kind === "quantity"
          ? ` · ${formatQuantity(location.quantity, item.unit)}`
          : "";
      const holder = location.employeeName ? ` · ${location.employeeName}` : "";
      return `${location.locationName}${qty}${holder}`;
    })
    .join("; ");
}

function availableAt(item: MoveCatalogItem, locationId: string | null) {
  if (!locationId) return 0;
  return item.locations.find((row) => row.locationId === locationId)?.quantity ?? 0;
}

function destinationsFor(
  catalog: MoveCatalog,
  type: HandoverType,
  fromLocationId: string | null,
) {
  if (type === "use") return [];
  if (type === "return") {
    return catalog.warehouse ? [catalog.warehouse] : [];
  }
  return catalog.locations.filter((location) => location.id !== fromLocationId);
}

function sourcesFor(item: MoveCatalogItem, type: HandoverType) {
  if (type === "return") {
    return item.locations.filter((location) => location.locationKind === "site");
  }
  return item.locations;
}

function applyAutomaticAnswers(
  catalog: MoveCatalog,
  draft: Draft,
): Draft {
  const next = { ...draft };
  const item = catalog.items.find((row) => row.id === next.itemId);
  if (!item) return next;

  const sources = sourcesFor(item, next.type);
  if (!next.fromLocationId && sources.length === 1) {
    next.fromLocationId = sources[0].locationId;
  }
  if (
    next.fromLocationId &&
    !sources.some((row) => row.locationId === next.fromLocationId)
  ) {
    next.fromLocationId = sources.length === 1 ? sources[0].locationId : null;
  }

  if (item.kind === "individual") {
    next.quantity = "1";
  }

  const destinations = destinationsFor(catalog, next.type, next.fromLocationId);
  if (next.type === "use") {
    next.toLocationId = null;
  } else if (next.type === "return") {
    next.toLocationId = catalog.warehouse?.id ?? null;
  } else if (
    next.fromLocationId &&
    !next.toLocationId &&
    destinations.length === 1
  ) {
    next.toLocationId = destinations[0].id;
  } else if (
    next.toLocationId &&
    !destinations.some((row) => row.id === next.toLocationId)
  ) {
    next.toLocationId = destinations.length === 1 ? destinations[0].id : null;
  }

  return next;
}

function currentStep(catalog: MoveCatalog, draft: Draft) {
  if (!draft.itemId) return "item" as const;
  const item = catalog.items.find((row) => row.id === draft.itemId);
  if (!item) return "item" as const;
  const filled = applyAutomaticAnswers(catalog, draft);
  if (!filled.fromLocationId) return "source" as const;
  if (item.kind === "quantity" && !filled.amountConfirmed) {
    return "amount" as const;
  }
  if (filled.type === "move" && !filled.toLocationId) return "destination" as const;
  return "confirm" as const;
}

export function MoveFlow({
  catalog,
  initialItemId,
  initialType,
}: {
  catalog: MoveCatalog;
  initialItemId?: string;
  initialType?: HandoverType;
}) {
  const startItem = catalog.items.find((item) => item.id === initialItemId);
  const [draft, setDraft] = useState<Draft>(() =>
    applyAutomaticAnswers(catalog, {
      type: initialType ?? "move",
      itemId: startItem?.id ?? null,
      fromLocationId: null,
      quantity: startItem?.kind === "individual" ? "1" : "",
      toLocationId: null,
      employeeId: null,
      effectiveAtLocal: formatDateTimeLocal(new Date(), catalog.timeZone),
      note: "",
      amountConfirmed: startItem?.kind === "individual",
    }),
  );
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [pickingEmployee, setPickingEmployee] = useState(false);
  const submitting = useRef(false);
  const requestId = useRef(crypto.randomUUID());

  const item = catalog.items.find((row) => row.id === draft.itemId) ?? null;
  const filled = useMemo(
    () => applyAutomaticAnswers(catalog, draft),
    [catalog, draft],
  );
  const step = currentStep(catalog, draft);

  function update(patch: Partial<Draft>) {
    setError(null);
    setDraft((current) => applyAutomaticAnswers(catalog, { ...current, ...patch }));
  }

  function resetFlow() {
    submitting.current = false;
    requestId.current = crypto.randomUUID();
    setPending(false);
    setError(null);
    setSuccess(null);
    setPickingEmployee(false);
    setDraft(
      applyAutomaticAnswers(catalog, {
        type: "move",
        itemId: null,
        fromLocationId: null,
        quantity: "",
        toLocationId: null,
        employeeId: null,
        effectiveAtLocal: formatDateTimeLocal(new Date(), catalog.timeZone),
        note: "",
        amountConfirmed: false,
      }),
    );
  }

  async function confirm() {
    if (submitting.current || pending) return;
    const ready = applyAutomaticAnswers(catalog, draft);
    if (!ready.itemId || !ready.fromLocationId) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    try {
      const result = await recordHandover({
        requestId: requestId.current,
        type: ready.type,
        itemId: ready.itemId,
        quantity: ready.quantity,
        fromLocationId: ready.fromLocationId,
        toLocationId: ready.toLocationId,
        employeeId: ready.employeeId,
        effectiveAtLocal: ready.effectiveAtLocal,
        note: ready.note,
      });
      if (!result.ok) {
        setError(result.message);
        submitting.current = false;
        setPending(false);
        return;
      }
      const savedItem = catalog.items.find((row) => row.id === ready.itemId);
      setSuccess(
        `${movementTypeLabel(ready.type)} ${savedItem?.name ?? "item"}.`,
      );
    } catch {
      setError("The handover could not be saved. Try again.");
      submitting.current = false;
      setPending(false);
    }
  }

  if (success) {
    return (
      <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Handover saved
        </h1>
        <p className="text-sm text-muted-foreground">{success}</p>
        <Button className="h-12 text-base" onClick={resetFlow}>
          Move another
        </Button>
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "outline" }), "h-12 text-base")}
        >
          Back to home
        </Link>
      </div>
    );
  }

  const sources = item ? sourcesFor(item, filled.type) : [];
  const destinations = destinationsFor(catalog, filled.type, filled.fromLocationId);
  const available = item ? availableAt(item, filled.fromLocationId) : 0;
  const fromLocation = item?.locations.find(
    (row) => row.locationId === filled.fromLocationId,
  );
  const toLocation = catalog.locations.find((row) => row.id === filled.toLocationId);
  const employee = catalog.employees.find((row) => row.id === filled.employeeId);

  return (
    <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col gap-4 overflow-x-hidden pb-20">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Move item
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Record a handover, a return to the warehouse, or stock that was used.
        </p>
      </div>

      {item ? (
        <div className="rounded-xl border bg-card px-4 py-3">
          <p className="font-medium">{item.name}</p>
          <p className="text-sm text-muted-foreground">
            {item.inventoryNumber}
            {item.serialNumber ? ` · ${item.serialNumber}` : ""}
          </p>
          <p className="mt-1 text-sm break-words">{locationSummary(item)}</p>
        </div>
      ) : null}

      {item ? (
        <div className="grid grid-cols-3 gap-2">
          {(
            [
              ["move", "Move"],
              ["return", "Return"],
              ["use", "Used"],
            ] as const
          ).map(([value, label]) => (
            <Button
              key={value}
              type="button"
              variant={filled.type === value ? "default" : "outline"}
              className="h-12 text-sm"
              onClick={() =>
                update({
                  type: value,
                  fromLocationId: null,
                  toLocationId: null,
                })
              }
            >
              {label}
            </Button>
          ))}
        </div>
      ) : null}

      {error ? (
        <Alert variant="destructive">
          <AlertTitle>Could not save</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      ) : null}

      {step === "item" ? (
        catalog.items.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
            No equipment is on hand to move. Receive stock first.
          </p>
        ) : (
          <SearchPicker
            label="Which item?"
            placeholder="Search name, inventory or serial"
            empty="No matching equipment is on hand."
            options={catalog.items.map((row) => ({
              id: row.id,
              title: row.name,
              subtitle: [row.inventoryNumber, row.serialNumber]
                .filter(Boolean)
                .join(" · "),
              detail: locationSummary(row),
              keywords: `${row.inventoryNumber} ${row.serialNumber ?? ""}`,
            }))}
            onPick={(id) => {
              const picked = catalog.items.find((row) => row.id === id);
              update({
                itemId: id,
                fromLocationId: null,
                toLocationId: null,
                quantity: picked?.kind === "individual" ? "1" : "",
                amountConfirmed: picked?.kind === "individual",
              });
            }}
          />
        )
      ) : null}

      {step === "source" && item ? (
        sources.length === 0 ? (
          <Alert>
            <AlertTitle>Nothing to return</AlertTitle>
            <AlertDescription>
              This item is not at a site, so it cannot go back to the warehouse.
            </AlertDescription>
          </Alert>
        ) : (
          <SearchPicker
            label="Where is it now?"
            placeholder="Search locations"
            empty="No matching location holds this item."
            options={sources.map((row) => ({
              id: row.locationId,
              title: row.locationName,
              subtitle:
                item.kind === "quantity"
                  ? `${formatQuantity(row.quantity, item.unit)} available`
                  : (row.employeeName ?? "On site"),
            }))}
            onPick={(id) => update({ fromLocationId: id, toLocationId: null })}
          />
        )
      ) : null}

      {step === "amount" && item ? (
        <form
          className="flex flex-col gap-3"
          onSubmit={(event) => {
            event.preventDefault();
            const quantity = Number(draft.quantity);
            if (!Number.isInteger(quantity) || quantity <= 0) {
              setError("Quantity must be a whole number greater than zero.");
              return;
            }
            update({ quantity: String(quantity), amountConfirmed: true });
          }}
        >
          <Label htmlFor="move-quantity">How many?</Label>
          <p className="text-sm text-muted-foreground">
            {formatQuantity(available, item.unit)} available
            {fromLocation ? ` at ${fromLocation.locationName}` : ""}.
          </p>
          <Input
            id="move-quantity"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            value={draft.quantity}
            onChange={(event) =>
              setDraft((current) => ({
                ...current,
                quantity: event.target.value.replace(/[^\d]/g, ""),
              }))
            }
            className="h-12 text-base"
          />
          <Button type="submit" className="h-12 text-base">
            Continue
          </Button>
        </form>
      ) : null}

      {step === "destination" ? (
        <SearchPicker
          label="Where is it going?"
          placeholder="Search locations"
          empty="No matching destination."
          options={destinations.map((row) => ({
            id: row.id,
            title: row.name,
            subtitle: row.kind === "warehouse" ? "Warehouse" : "Site",
          }))}
          onPick={(id) => update({ toLocationId: id })}
        />
      ) : null}

      {step === "confirm" && item ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border px-4 py-3 text-sm">
            <p>
              <span className="text-muted-foreground">Action: </span>
              {movementTypeLabel(filled.type)}
            </p>
            <p>
              <span className="text-muted-foreground">From: </span>
              {fromLocation?.locationName ?? "—"}
            </p>
            {filled.type !== "use" ? (
              <p>
                <span className="text-muted-foreground">To: </span>
                {filled.type === "return"
                  ? (catalog.warehouse?.name ?? "Warehouse")
                  : (toLocation?.name ?? "—")}
              </p>
            ) : (
              <p>
                <span className="text-muted-foreground">To: </span>
                Installed or written off
              </p>
            )}
            {item.kind === "quantity" ? (
              <p>
                <span className="text-muted-foreground">Amount: </span>
                {formatQuantity(Number(filled.quantity), item.unit)}
              </p>
            ) : null}
          </div>

          {catalog.employees.length > 0 ? (
            <div className="flex flex-col gap-2">
              <Label>Employee (optional)</Label>
              <Button
                type="button"
                variant="outline"
                className="h-12 justify-start text-base"
                onClick={() => setPickingEmployee((open) => !open)}
              >
                {employee ? employee.name : "No employee"}
              </Button>
              {pickingEmployee ? (
                <>
                  <Button
                    type="button"
                    variant="secondary"
                    className="h-12 justify-start text-base"
                    onClick={() => {
                      update({ employeeId: null });
                      setPickingEmployee(false);
                    }}
                  >
                    No employee
                  </Button>
                  <SearchPicker
                    label="Handed to"
                    placeholder="Search employees"
                    empty="No matching employee."
                    options={catalog.employees.map((row) => ({
                      id: row.id,
                      title: row.name,
                    }))}
                    onPick={(id) => {
                      update({ employeeId: id });
                      setPickingEmployee(false);
                    }}
                  />
                </>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor="move-when">Date and time</Label>
            <Input
              id="move-when"
              type="datetime-local"
              value={filled.effectiveAtLocal}
              onChange={(event) =>
                update({ effectiveAtLocal: event.target.value })
              }
              className="h-12 text-base"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="move-note">Note (optional)</Label>
            <Textarea
              id="move-note"
              value={draft.note}
              onChange={(event) =>
                setDraft((current) => ({ ...current, note: event.target.value }))
              }
              className="min-h-20 text-base"
            />
          </div>

          <div className="sticky bottom-32 z-10 bg-background/95 py-2 backdrop-blur md:bottom-4">
            <Button
              type="button"
              className="h-12 w-full text-base"
              disabled={pending}
              onClick={() => {
                void confirm();
              }}
            >
              {pending ? "Saving…" : "Confirm handover"}
            </Button>
          </div>
        </div>
      ) : null}

      {draft.itemId && step !== "item" ? (
        <Button
          type="button"
          variant="ghost"
          className="h-12"
          disabled={pending}
          onClick={() => {
            if (step === "confirm") {
              if (filled.type === "move" && destinations.length > 1) {
                update({ toLocationId: null });
                return;
              }
              if (item?.kind === "quantity") {
                update({ quantity: "", amountConfirmed: false });
                return;
              }
              if (sources.length > 1) {
                update({
                  fromLocationId: null,
                  quantity: item?.kind === "individual" ? "1" : "",
                  amountConfirmed: item?.kind === "individual",
                });
                return;
              }
              update({
                itemId: initialItemId && startItem ? startItem.id : null,
                fromLocationId: null,
                toLocationId: null,
                quantity: "",
                amountConfirmed: false,
              });
              return;
            }
            if (step === "destination") {
              if (item?.kind === "quantity") {
                update({ quantity: "", amountConfirmed: false, toLocationId: null });
                return;
              }
              if (sources.length > 1) {
                update({ fromLocationId: null, toLocationId: null });
                return;
              }
            }
            if (step === "amount" && sources.length > 1) {
              update({ fromLocationId: null, quantity: "", amountConfirmed: false });
              return;
            }
            update({
              itemId: initialItemId && startItem ? startItem.id : null,
              fromLocationId: null,
              toLocationId: null,
              quantity: startItem?.kind === "individual" ? "1" : "",
              amountConfirmed: startItem?.kind === "individual",
            });
          }}
        >
          Back
        </Button>
      ) : null}
    </div>
  );
}
