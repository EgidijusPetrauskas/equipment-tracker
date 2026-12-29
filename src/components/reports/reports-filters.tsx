"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ReportFilterOptions } from "@/app/reports/data";
import {
  reportsExportHref,
  reportsPageHref,
  type ReportQuery,
  type ReportView,
} from "@/app/reports/params";
import { NativeSelect } from "@/components/native-select";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/client";
import { fill } from "@/i18n/text";

function FilterField({
  id,
  label,
  children,
}: {
  id: string;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="grid content-start gap-1.5">
      <Label htmlFor={id}>{label}</Label>
      {children}
    </div>
  );
}

export function ReportsFilters({
  query,
  options,
}: {
  query: ReportQuery;
  options: ReportFilterOptions;
}) {
  const router = useRouter();
  const { t } = useI18n();
  const words = t.reports;
  const [draft, setDraft] = useState(query);
  const update = (patch: Partial<ReportQuery>) =>
    setDraft((current) => ({ ...current, ...patch }));
  const ready = { ...draft, equipment: draft.equipment.trim() };

  return (
    <form
      className="grid min-w-0 gap-4 rounded-xl border bg-card p-4 md:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(reportsPageHref(ready));
      }}
    >
      <FilterField id="report-month" label={words.month}>
        <Input
          id="report-month"
          type="month"
          className="h-11"
          value={draft.month}
          onChange={(event) => update({ month: event.target.value })}
          required
        />
        <p className="text-xs text-muted-foreground">{words.monthHelp}</p>
      </FilterField>
      <FilterField id="report-view" label={words.view}>
        <NativeSelect
          id="report-view"
          value={draft.view}
          onChange={(event) => update({ view: event.target.value as ReportView })}
        >
          <option value="equipment">{words.viewEquipment}</option>
          <option value="repairs">{words.viewRepairs}</option>
          <option value="employees">{words.viewEmployees}</option>
        </NativeSelect>
      </FilterField>
      <FilterField id="report-location" label={words.location}>
        <NativeSelect
          id="report-location"
          value={draft.locationId ?? ""}
          onChange={(event) => update({ locationId: event.target.value || null })}
        >
          <option value="">{words.allLocations}</option>
          {options.locations.map((option) => (
            <option key={option.id} value={option.id}>
              {option.archived ? fill(t.common.archivedOption, { name: option.name }) : option.name}
            </option>
          ))}
        </NativeSelect>
      </FilterField>
      {draft.view === "employees" ? null : (
        <FilterField id="report-equipment" label={words.equipment}>
          <Input
            id="report-equipment"
            className="h-11"
            value={draft.equipment}
            onChange={(event) => update({ equipment: event.target.value })}
            placeholder={words.equipmentPlaceholder}
          />
        </FilterField>
      )}
      <div className="flex flex-col gap-2 sm:flex-row md:col-span-full">
        <Button type="submit" className="h-11 px-4">
          {words.show}
        </Button>
        <Button
          type="button"
          variant="outline"
          className="h-11 px-4"
          onClick={() => {
            window.location.href = reportsExportHref(ready);
          }}
        >
          {words.download}
        </Button>
      </div>
    </form>
  );
}
