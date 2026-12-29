"use client";

import Link from "next/link";
import { useMemo, useRef, useState } from "react";
import { recordHandover } from "@/app/move/actions";
import type { MoveCatalog } from "@/app/move/catalog";
import { formatDateTimeLocal } from "@/app/move/datetime";
import { unpackEquipment } from "@/app/move/packed-equipment";
import { SearchPicker } from "@/components/search-picker";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { useI18n } from "@/i18n/client";
import type { Dictionary } from "@/i18n/dictionaries";
import { fill } from "@/i18n/text";
import { equipmentKeptNotice, otherSiteNotice } from "@/lib/notices";
import type { PlaceOption } from "@/lib/records";
import {
  isRepairType,
  SUBJECTS,
  type PlacementStatus,
  type RecordedType,
  type Subject,
} from "@/lib/subjects";
import { cn } from "@/lib/utils";

/** An item or an employee, in the one shape the flow works with. */
type Movable = {
  id: string;
  name: string;
  details: string;
  status: PlacementStatus;
  place: PlaceOption | null;
  holderId: string | null;
  holderName: string | null;
  inRepair: boolean;
};

type Draft = {
  id: string | null;
  type: RecordedType;
  toLocationId: string | null;
  employeeId: string | null;
  effectiveAtLocal: string;
  note: string;
};

function whereIs(t: Dictionary, subject: Subject, movable: Movable): string {
  if (!movable.place) {
    return movable.status === "ended"
      ? t.status[subject].ended
      : t.status[subject].unset;
  }
  const place = movable.holderName
    ? `${movable.place.name} · ${fill(t.records.hasIt, { name: movable.holderName })}`
    : movable.place.name;
  return movable.inRepair ? `${place} · ${t.records.inRepair}` : place;
}

/** Something without a place can only be set to a site. Only equipment at a site can be returned. */
function typesFor(subject: Subject, movable: Movable): RecordedType[] {
  if (!movable.place) return ["receive"];
  if (subject === "employee") return ["move", "use"];
  const repair = movable.inRepair ? "repair_done" : "repair";
  return movable.place.kind === "site" ? ["move", "return", repair] : ["move", repair];
}

function typeLabel(words: Dictionary["move"], subject: Subject, type: RecordedType): string {
  return (words.types[subject] as Record<string, string>)[type] ?? type;
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <p className="break-words">
      <span className="text-muted-foreground">{label}: </span>
      {value}
    </p>
  );
}

export function MoveFlow({
  catalog,
  initialId,
  initialType,
}: {
  catalog: MoveCatalog;
  initialId?: string;
  initialType?: RecordedType;
}) {
  const i18n = useI18n();
  const { t } = i18n;
  const words = t.move;
  const { subject, places, employees } = catalog;
  const equipment = useMemo(
    () => unpackEquipment(catalog.equipment, catalog.places, catalog.employees),
    [catalog],
  );

  const movables = useMemo<Movable[]>(() => {
    const placeById = new Map(places.map((place) => [place.id, place]));
    const placeOf = (id: string | null) => (id ? (placeById.get(id) ?? null) : null);
    if (subject === "employee") {
      return employees.map((row) => ({
        id: row.id,
        name: row.name,
        details: row.phone ?? "",
        status: row.status,
        place: placeOf(row.placeId),
        holderId: null,
        holderName: null,
        inRepair: false,
      }));
    }
    const employeeNames = new Map(employees.map((row) => [row.id, row.name]));
    return equipment.map((row) => ({
      id: row.id,
      name: row.name,
      details: [row.inventoryNumber, row.serialNumber].filter(Boolean).join(" · "),
      status: row.status,
      place: placeOf(row.placeId),
      holderId: row.holderId,
      holderName: row.holderId ? (employeeNames.get(row.holderId) ?? null) : null,
      inRepair: row.inRepair,
    }));
  }, [subject, places, employees, equipment]);

  const warehouse = places.find((place) => place.kind === "warehouse") ?? null;

  function draftFor(id: string | null, wantedType: RecordedType = "move"): Draft {
    const movable = movables.find((row) => row.id === id);
    const types = movable ? typesFor(subject, movable) : [];
    return {
      id: movable?.id ?? null,
      type: types.includes(wantedType) ? wantedType : (types[0] ?? "move"),
      toLocationId: null,
      employeeId: null,
      effectiveAtLocal: formatDateTimeLocal(new Date(), catalog.timeZone),
      note: "",
    };
  }

  const [draft, setDraft] = useState<Draft>(() => draftFor(initialId ?? null, initialType));
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [pickingEmployee, setPickingEmployee] = useState(false);
  const submitting = useRef(false);
  const requestId = useRef(crypto.randomUUID());

  const movable = movables.find((row) => row.id === draft.id) ?? null;
  const repair = isRepairType(draft.type);
  const goesSomewhere = draft.type !== "use" && !repair;
  const choosesPlace = draft.type === "move" || draft.type === "receive";
  const destination = repair
    ? (movable?.place ?? null)
    : draft.type === "return"
      ? warehouse
      : choosesPlace
        ? (places.find((place) => place.id === draft.toLocationId) ?? null)
        : null;
  const step = !movable ? "pick" : goesSomewhere && !destination ? "where" : "confirm";

  const canChooseEmployee = subject === "equipment" && destination?.kind === "site" && !repair;
  const employee = canChooseEmployee
    ? (employees.find((row) => row.id === draft.employeeId) ?? null)
    : null;
  const placeName = (id: string | null) => places.find((place) => place.id === id) ?? null;
  const siteNotice = employee
    ? otherSiteNotice(
        t,
        { name: employee.name, place: placeName(employee.placeId) },
        destination ?? undefined,
      )
    : null;
  const losesHolder =
    movable?.holderName && movable.holderId !== employee?.id
      ? fill(t.notices.holderCleared, { name: movable.holderName })
      : null;
  const keptNotice =
    subject === "employee" && movable
      ? equipmentKeptNotice(
          i18n,
          movable.name,
          equipment
            .filter((row) => row.holderId === movable.id)
            .map((row) => ({ ...row, place: placeName(row.placeId) })),
        )
      : null;

  function update(patch: Partial<Draft>) {
    setError(null);
    setDraft((current) => ({ ...current, ...patch }));
  }

  function start(id: string | null) {
    setError(null);
    setPickingEmployee(false);
    setDraft(draftFor(id));
  }

  function moveAnother() {
    submitting.current = false;
    requestId.current = crypto.randomUUID();
    setPending(false);
    setSuccess(null);
    start(null);
  }

  function goBack() {
    setPickingEmployee(false);
    if (step === "confirm" && choosesPlace) {
      update({ toLocationId: null });
    } else {
      start(null);
    }
  }

  async function confirm() {
    if (submitting.current || !movable) return;
    submitting.current = true;
    setPending(true);
    setError(null);
    let message: string;
    try {
      const result = await recordHandover({
        requestId: requestId.current,
        subject,
        subjectId: movable.id,
        type: draft.type,
        fromLocationId: movable.place?.id ?? null,
        toLocationId: destination?.id ?? null,
        employeeId: employee?.id ?? null,
        effectiveAtLocal: draft.effectiveAtLocal,
        note: draft.note,
      });
      if (result.ok) {
        setSuccess(
          repair
            ? fill(words.savedRepair, { name: movable.name, place: destination?.name ?? "" })
            : fill(words.savedText, {
                name: movable.name,
                place: destination?.name ?? t.status[subject].ended,
              }),
        );
        return;
      }
      message = result.message;
    } catch {
      message = t.errors.moveNotSaved;
    }
    setError(message);
    submitting.current = false;
    setPending(false);
  }

  if (success) {
    return (
      <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col gap-4">
        <h1 className="font-heading text-2xl font-semibold tracking-tight">{words.saved}</h1>
        <p className="text-sm text-muted-foreground">{success}</p>
        <Button className="h-12 text-base" onClick={moveAnother}>
          {words.another}
        </Button>
        <Link
          href="/"
          className={cn(buttonVariants({ variant: "outline" }), "h-12 text-base")}
        >
          {t.states.backHome}
        </Link>
      </div>
    );
  }

  const types = movable ? typesFor(subject, movable) : [];
  return (
    <div className="mx-auto flex w-full max-w-lg min-w-0 flex-col gap-4 pb-20">
      <h1 className="font-heading text-2xl font-semibold tracking-tight">
        {words.title[subject]}
      </h1>

      {step === "pick" ? (
        <nav className="grid grid-cols-2 gap-2">
          {SUBJECTS.map((value) => (
            <Link
              key={value}
              href={`/move?for=${value}`}
              aria-current={value === subject ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: value === subject ? "default" : "outline" }),
                "h-11",
              )}
            >
              {t.subjects[value].title}
            </Link>
          ))}
        </nav>
      ) : null}

      {movable ? (
        <div className="rounded-xl border bg-card px-4 py-3">
          <p className="font-medium break-words">{movable.name}</p>
          {movable.details ? (
            <p className="text-sm break-words text-muted-foreground">{movable.details}</p>
          ) : null}
          <p className="mt-1 text-sm break-words">{whereIs(t, subject, movable)}</p>
        </div>
      ) : null}

      {types.length > 1 ? (
        <div className="grid grid-cols-2 gap-2 sm:auto-cols-fr sm:grid-flow-col">
          {types.map((type) => (
            <Button
              key={type}
              type="button"
              variant={draft.type === type ? "default" : "outline"}
              aria-pressed={draft.type === type}
              className="h-12 text-sm"
              disabled={pending}
              onClick={() => update({ type })}
            >
              {typeLabel(words, subject, type)}
            </Button>
          ))}
        </div>
      ) : null}

      {step === "pick" ? (
        movables.length === 0 ? (
          <p className="rounded-xl border border-dashed px-4 py-6 text-sm text-muted-foreground">
            {words.noneYet[subject]}
          </p>
        ) : (
          <SearchPicker
            key="pick"
            label={words.pick[subject]}
            placeholder={words.pickPlaceholder[subject]}
            empty={words.pickEmpty[subject]}
            options={movables.map((row) => ({
              id: row.id,
              title: row.name,
              subtitle: row.details,
              detail: whereIs(t, subject, row),
            }))}
            onPick={start}
          />
        )
      ) : null}

      {step === "where" ? (
        <SearchPicker
          key="where"
          label={words.where}
          placeholder={words.wherePlaceholder}
          empty={words.whereEmpty}
          options={places
            .filter((place) => place.id !== movable?.place?.id)
            .map((place) => ({ id: place.id, title: place.name }))}
          onPick={(id) => update({ toLocationId: id })}
        />
      ) : null}

      {step === "confirm" && movable ? (
        <div className="flex flex-col gap-4">
          <div className="rounded-xl border px-4 py-3 text-sm">
            <Fact label={words.action} value={typeLabel(words, subject, draft.type)} />
            {movable.place && !repair ? <Fact label={words.from} value={movable.place.name} /> : null}
            <Fact
              label={repair ? words.staysAt : words.to}
              value={destination?.name ?? t.status[subject].ended}
            />
            {repair ? <p className="mt-1">{words.repairKeepsPlace}</p> : null}
            {!repair && losesHolder ? <p className="mt-1">{losesHolder}</p> : null}
          </div>

          {keptNotice ? (
            <Alert>
              <AlertTitle>{keptNotice.title}</AlertTitle>
              <AlertDescription>
                <p>{keptNotice.text}</p>
                <ul className="list-disc pl-4">
                  {keptNotice.items.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ul>
              </AlertDescription>
            </Alert>
          ) : null}

          {canChooseEmployee && employees.length > 0 ? (
            <div className="flex flex-col gap-2">
              <Label id="move-employee-label" htmlFor="move-employee">{words.employeeOptional}</Label>
              <Button
                id="move-employee"
                aria-labelledby="move-employee-label move-employee"
                type="button"
                variant="outline"
                className="h-12 justify-start text-base"
                aria-expanded={pickingEmployee}
                onClick={() => setPickingEmployee((open) => !open)}
              >
                {employee?.name ?? t.records.noEmployee}
              </Button>
              {pickingEmployee ? (
                <>
                  {employee ? (
                    <Button
                      type="button"
                      variant="secondary"
                      className="h-12 justify-start text-base"
                      onClick={() => {
                        update({ employeeId: null });
                        setPickingEmployee(false);
                      }}
                    >
                      {t.records.noEmployee}
                    </Button>
                  ) : null}
                  <SearchPicker
                    key="employee"
                    label={words.employeePick}
                    placeholder={words.employeePlaceholder}
                    empty={words.pickEmpty.employee}
                    options={employees.map((row) => ({
                      id: row.id,
                      title: row.name,
                      detail: placeName(row.placeId)?.name,
                    }))}
                    onPick={(id) => {
                      update({ employeeId: id });
                      setPickingEmployee(false);
                    }}
                  />
                </>
              ) : null}
              {siteNotice ? (
                <Alert>
                  <AlertDescription>{siteNotice}</AlertDescription>
                </Alert>
              ) : null}
            </div>
          ) : null}

          <div className="flex flex-col gap-2">
            <Label htmlFor="move-when">{words.when}</Label>
            <Input
              id="move-when"
              type="datetime-local"
              value={draft.effectiveAtLocal}
              onChange={(event) => update({ effectiveAtLocal: event.target.value })}
              className="h-12 text-base"
            />
          </div>

          <div className="flex flex-col gap-2">
            <Label htmlFor="move-note">{t.common.noteOptional}</Label>
            <Textarea
              id="move-note"
              value={draft.note}
              onChange={(event) => update({ note: event.target.value })}
              className="min-h-20 text-base"
            />
          </div>

          <div className="sticky bottom-16 z-10 flex flex-col gap-2 bg-background/95 py-2 backdrop-blur md:bottom-0">
            {error ? (
              <Alert variant="destructive">
                <AlertTitle>{t.common.couldNotSave}</AlertTitle>
                <AlertDescription>{error}</AlertDescription>
              </Alert>
            ) : null}
            <Button
              type="button"
              className="h-12 w-full text-base"
              disabled={pending}
              onClick={() => void confirm()}
            >
              {pending ? t.common.saving : words.confirm}
            </Button>
          </div>
        </div>
      ) : null}

      {movable ? (
        <Button
          type="button"
          variant="ghost"
          className="h-12"
          disabled={pending}
          onClick={goBack}
        >
          {t.common.back}
        </Button>
      ) : null}
    </div>
  );
}
