"use client";

import { createSiteAction, updateSiteAction } from "@/app/sites/actions";
import { RecordForm, TextField } from "@/components/records/record-form";
import type { SiteRow } from "@/lib/records";
import { text } from "@/lib/text";

export function SiteForm({ site }: { site?: SiteRow }) {
  return (
    <RecordForm
      action={site ? updateSiteAction.bind(null, site.id) : createSiteAction}
      basePath="/sites"
      recordId={site?.id}
      submitLabel={site ? text.common.saveChanges : text.sites.add}
    >
      <TextField label={text.sites.name} name="name" required defaultValue={site?.name} />
      <TextField
        label={text.sites.addressOptional}
        name="address"
        defaultValue={site?.address ?? ""}
      />
    </RecordForm>
  );
}
