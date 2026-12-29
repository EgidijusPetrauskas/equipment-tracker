"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { FilterOption, ReportFilterOptions } from "@/app/reports/data";
import { reportsExportHref, reportsPageHref, type ReportQuery } from "@/app/reports/params";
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

function FilterSelect({
  id,
  label,
  all,
  options,
  value,
  onChange,
}: {
  id: string;
  label: string;
  all: string;
  options: FilterOption[];
  value: string | null;
  onChange: (value: string | null) => void;
}) {
  const { t } = useI18n();
  return (
    <FilterField id={id} label={label}>
      <NativeSelect
        id={id}
        value={value ?? ""}
        onChange={(event) => onChange(event.target.value || null)}
      >
        <option value="">{all}</option>
        {options.map((option) => (
          <option key={option.id} value={option.id}>
            {option.archived ? fill(t.common.archivedOption, { name: option.name }) : option.name}
          </option>
        ))}
      </NativeSelect>
    </FilterField>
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
  const ready = { ...draft, search: draft.search.trim() };

  return (
    <form
      className="grid gap-4 rounded-xl border bg-card p-4 md:grid-cols-2 lg:grid-cols-3"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(reportsPageHref(ready));
      }}
    >
      <FilterField id="report-date" label={words.date}>
        <Input
          id="report-date"
          type="date"
          className="h-11"
          value={draft.date}
          onChange={(event) => update({ date: event.target.value })}
          required
        />
        <p className="text-xs text-muted-foreground">{words.dateHelp}</p>
      </FilterField>
      <FilterField id="report-from" label={words.from}>
        <Input
          id="report-from"
          type="date"
          className="h-11"
          value={draft.from}
          onChange={(event) => update({ from: event.target.value })}
          required
        />
      </FilterField>
      <FilterField id="report-to" label={words.to}>
        <Input
          id="report-to"
          type="date"
          className="h-11"
          value={draft.to}
          onChange={(event) => update({ to: event.target.value })}
          required
        />
      </FilterField>
      <FilterField id="report-search" label={t.common.search}>
        <Input
          id="report-search"
          className="h-11"
          value={draft.search}
          onChange={(event) => update({ search: event.target.value })}
          placeholder={words.searchPlaceholder}
        />
      </FilterField>
      <FilterSelect
        id="report-location"
        label={words.location}
        all={words.allLocations}
        options={options.locations}
        value={draft.locationId}
        onChange={(locationId) => update({ locationId })}
      />
      <FilterSelect
        id="report-employee"
        label={words.employee}
        all={words.allEmployees}
        options={options.employees}
        value={draft.employeeId}
        onChange={(employeeId) => update({ employeeId })}
      />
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
