"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { FilterOption } from "@/app/reports/data";
import type { ReportQuery } from "@/app/reports/params";
import { reportsExportHref, reportsPageHref } from "@/app/reports/params";

export function ReportsFilters({
  query,
  locations,
  employees,
}: {
  query: ReportQuery;
  locations: FilterOption[];
  employees: FilterOption[];
}) {
  const router = useRouter();
  const [date, setDate] = useState(query.date);
  const [from, setFrom] = useState(query.from);
  const [to, setTo] = useState(query.to);
  const [locationId, setLocationId] = useState(query.locationId ?? "");
  const [employeeId, setEmployeeId] = useState(query.employeeId ?? "");
  const [kind, setKind] = useState(query.kind ?? "");
  const [search, setSearch] = useState(query.search);

  function currentQuery(): ReportQuery {
    return {
      date,
      from,
      to,
      locationId: locationId || null,
      employeeId: employeeId || null,
      kind: kind === "individual" || kind === "quantity" ? kind : null,
      search: search.trim(),
    };
  }

  return (
    <form
      className="grid gap-3 rounded-xl border bg-card p-4 md:grid-cols-2 lg:grid-cols-4"
      onSubmit={(event) => {
        event.preventDefault();
        router.push(reportsPageHref(currentQuery()));
      }}
    >
      <div className="grid gap-1.5">
        <Label htmlFor="report-date">Locations on date</Label>
        <Input
          id="report-date"
          type="date"
          value={date}
          onChange={(event) => setDate(event.target.value)}
          required
        />
        <p className="text-xs text-muted-foreground">
          Shows where everything was at the end of this day.
        </p>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-from">Movements from</Label>
        <Input
          id="report-from"
          type="date"
          value={from}
          onChange={(event) => setFrom(event.target.value)}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-to">Movements to</Label>
        <Input
          id="report-to"
          type="date"
          value={to}
          onChange={(event) => setTo(event.target.value)}
          required
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-search">Search</Label>
        <Input
          id="report-search"
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Name, number, serial"
        />
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-location">Location</Label>
        <select
          id="report-location"
          className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={locationId}
          onChange={(event) => setLocationId(event.target.value)}
        >
          <option value="">All locations</option>
          {locations.map((location) => (
            <option key={location.id} value={location.id}>
              {location.name}
              {location.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-employee">Employee</Label>
        <select
          id="report-employee"
          className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={employeeId}
          onChange={(event) => setEmployeeId(event.target.value)}
        >
          <option value="">All employees</option>
          {employees.map((employee) => (
            <option key={employee.id} value={employee.id}>
              {employee.name}
              {employee.archived ? " (archived)" : ""}
            </option>
          ))}
        </select>
      </div>
      <div className="grid gap-1.5">
        <Label htmlFor="report-kind">Item kind</Label>
        <select
          id="report-kind"
          className="h-8 w-full rounded-lg border border-input bg-transparent px-2.5 text-sm"
          value={kind}
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="">All items</option>
          <option value="individual">Individual items</option>
          <option value="quantity">Quantity items</option>
        </select>
      </div>
      <div className="flex flex-col justify-end gap-2 sm:flex-row lg:col-span-1">
        <Button type="submit" className="w-full sm:w-auto">
          Show report
        </Button>
        <Button
          type="button"
          variant="outline"
          className="w-full sm:w-auto"
          onClick={() => {
            window.location.href = reportsExportHref(currentQuery());
          }}
        >
          Download Excel
        </Button>
      </div>
    </form>
  );
}
