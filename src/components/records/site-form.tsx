"use client";

import { createSiteAction, updateSiteAction } from "@/app/sites/actions";
import { RecordForm, TextField } from "@/components/records/record-form";
import { useI18n } from "@/i18n/client";
import type { SiteRow } from "@/lib/records";

export function SiteForm({ site }: { site?: SiteRow }) {
  const { t } = useI18n();
  return (
    <RecordForm
      action={site ? updateSiteAction.bind(null, site.id) : createSiteAction}
      basePath="/sites"
      recordId={site?.id}
      submitLabel={site ? t.common.saveChanges : t.sites.add}
    >
      <TextField label={t.sites.name} name="name" required defaultValue={site?.name} />
      <TextField
        label={t.sites.addressOptional}
        name="address"
        defaultValue={site?.address ?? ""}
      />
    </RecordForm>
  );
}
