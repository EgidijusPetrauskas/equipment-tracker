"use client";

import { useState } from "react";
import { NativeSelect } from "@/components/native-select";
import { RecordForm, TextField } from "@/components/records/record-form";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field";
import { Textarea } from "@/components/ui/textarea";
import { otherSiteNotice, type NoticePlace } from "@/lib/notices";
import type { PlacedRow } from "@/lib/placements";
import type { PlaceOption } from "@/lib/records";
import { createSubjectAction, updateSubjectAction } from "@/lib/subject-actions";
import { SUBJECT_PATHS, type Subject } from "@/lib/subjects";
import { text } from "@/lib/text";

export type HolderOption = { id: string; name: string; place: NoticePlace };

export type FirstPlacement = {
  places: PlaceOption[];
  /** Who can have the equipment. Not used for employees. */
  holders: HolderOption[];
  defaultDateTime: string;
};

const labels = text.records;

function PlacementFields({
  subject,
  places,
  holders,
  defaultDateTime,
}: FirstPlacement & { subject: Subject }) {
  const [placeId, setPlaceId] = useState("");
  const [holderId, setHolderId] = useState("");
  const place = places.find((option) => option.id === placeId);
  const inWarehouse = place?.kind === "warehouse";
  const notice = inWarehouse
    ? null
    : otherSiteNotice(
        holders.find((option) => option.id === holderId),
        place,
      );

  return (
    <>
      <Field>
        <FieldLabel htmlFor="toLocationId">{labels.site}</FieldLabel>
        <NativeSelect
          id="toLocationId"
          name="toLocationId"
          required
          value={placeId}
          onChange={(event) => setPlaceId(event.target.value)}
        >
          <option value="" disabled>
            {labels.chooseSite}
          </option>
          {places.map((option) => (
            <option key={option.id} value={option.id}>
              {option.name}
            </option>
          ))}
        </NativeSelect>
      </Field>
      {subject === "equipment" ? (
        <Field>
          <FieldLabel htmlFor="employeeId">{labels.employeeOptional}</FieldLabel>
          <NativeSelect
            id="employeeId"
            name="employeeId"
            disabled={inWarehouse}
            value={inWarehouse ? "" : holderId}
            onChange={(event) => setHolderId(event.target.value)}
          >
            <option value="">{labels.noEmployee}</option>
            {holders.map((option) => (
              <option key={option.id} value={option.id}>
                {option.name}
              </option>
            ))}
          </NativeSelect>
          {inWarehouse ? (
            <FieldDescription>{labels.warehouseNoEmployee}</FieldDescription>
          ) : null}
          {notice ? (
            <Alert>
              <AlertDescription>{notice}</AlertDescription>
            </Alert>
          ) : null}
        </Field>
      ) : null}
      <TextField
        label={text.move.when}
        name="effectiveAt"
        type="datetime-local"
        required
        defaultValue={defaultDateTime}
      />
      <Field>
        <FieldLabel htmlFor="note">{text.common.noteOptional}</FieldLabel>
        <Textarea id="note" name="note" />
      </Field>
    </>
  );
}

/** Adds a record with its first site, or edits the details of an existing one. */
export function SubjectForm({
  subject,
  record,
  placement,
}: {
  subject: Subject;
  record?: PlacedRow;
  placement?: FirstPlacement;
}) {
  return (
    <RecordForm
      action={
        record
          ? updateSubjectAction.bind(null, subject, record.id)
          : createSubjectAction.bind(null, subject)
      }
      basePath={SUBJECT_PATHS[subject]}
      recordId={record?.id}
      submitLabel={record ? text.common.saveChanges : text.subjects[subject].add}
    >
      {subject === "equipment" ? (
        <TextField
          label={labels.inventoryNumber}
          name="inventoryNumber"
          required
          defaultValue={record?.inventoryNumber ?? ""}
        />
      ) : null}
      <TextField label={labels.name} name="name" required defaultValue={record?.name} />
      {subject === "equipment" ? (
        <>
          <TextField
            label={labels.serialOptional}
            name="serialNumber"
            defaultValue={record?.serialNumber ?? ""}
          />
          <TextField
            label={labels.purchaseOptional}
            name="purchaseValue"
            inputMode="decimal"
            placeholder="0.00"
            defaultValue={record?.purchaseValue ?? ""}
          />
        </>
      ) : (
        <TextField
          label={labels.phoneOptional}
          name="phone"
          type="tel"
          defaultValue={record?.phone ?? ""}
        />
      )}
      {placement ? <PlacementFields subject={subject} {...placement} /> : null}
    </RecordForm>
  );
}
