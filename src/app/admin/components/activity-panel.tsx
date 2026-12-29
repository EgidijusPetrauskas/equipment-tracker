"use client";

import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Card, CardContent } from "@/components/ui/card";
import { useI18n } from "@/i18n/client";

type ActivityView = {
  id: string;
  createdLabel: string;
  sentence: string;
};

export function ActivityPanel({
  people,
  types,
  rows,
  total,
  page,
  pageSize,
  filters,
}: {
  people: { id: string; name: string }[];
  types: { value: string; label: string }[];
  rows: ActivityView[];
  total: number;
  page: number;
  pageSize: number;
  filters: { person: string; type: string; from: string; to: string };
}) {
  const router = useRouter();
  const { t, plural } = useI18n();
  const pageCount = Math.max(1, Math.ceil(total / pageSize));

  function go(next: Partial<typeof filters> & { page?: number }) {
    const params = new URLSearchParams();
    const person = next.person ?? filters.person;
    const type = next.type ?? filters.type;
    const from = next.from ?? filters.from;
    const to = next.to ?? filters.to;
    const nextPage = next.page ?? 1;
    if (person) params.set("person", person);
    if (type && type !== "all") params.set("type", type);
    if (from) params.set("from", from);
    if (to) params.set("to", to);
    if (nextPage > 1) params.set("page", String(nextPage));
    const query = params.toString();
    router.push(query ? `/admin/activity?${query}` : "/admin/activity");
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h2 className="font-heading text-xl font-semibold">{t.activity.title}</h2>
        <p className="text-sm text-muted-foreground">
          {t.activity.description}
        </p>
      </div>

      <form
        className="grid gap-3 rounded-xl border p-3 md:grid-cols-5"
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          go({
            person: String(data.get("person") ?? ""),
            type: String(data.get("type") ?? "all"),
            from: String(data.get("from") ?? ""),
            to: String(data.get("to") ?? ""),
            page: 1,
          });
        }}
      >
        <div className="grid gap-1.5">
          <Label htmlFor="activity-person">{t.activity.person}</Label>
          <select
            id="activity-person"
            name="person"
            defaultValue={filters.person}
            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          >
            <option value="">{t.activity.everyone}</option>
            {people.map((person) => (
              <option key={person.id} value={person.id}>
                {person.name}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="activity-type">{t.activity.type}</Label>
          <select
            id="activity-type"
            name="type"
            defaultValue={filters.type || "all"}
            className="h-8 rounded-lg border border-input bg-transparent px-2.5 text-sm"
          >
            <option value="all">{t.activity.allTypes}</option>
            {types.map((type) => (
              <option key={type.value} value={type.value}>
                {type.label}
              </option>
            ))}
          </select>
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="activity-from">{t.activity.from}</Label>
          <Input id="activity-from" name="from" type="date" defaultValue={filters.from} />
        </div>
        <div className="grid gap-1.5">
          <Label htmlFor="activity-to">{t.activity.to}</Label>
          <Input id="activity-to" name="to" type="date" defaultValue={filters.to} />
        </div>
        <div className="flex items-end">
          <Button type="submit" className="w-full">
            {t.common.filter}
          </Button>
        </div>
      </form>

      {rows.length === 0 ? (
        <Empty className="border">
          <EmptyHeader>
            <EmptyTitle>{t.activity.emptyTitle}</EmptyTitle>
            <EmptyDescription>
              {total === 0 && !filters.person && filters.type === "all" && !filters.from && !filters.to
                ? t.activity.empty
                : t.activity.emptyFiltered}
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      ) : (
        <>
          <div className="grid gap-3 md:hidden">
            {rows.map((row) => (
              <Card key={row.id}>
                <CardContent className="grid gap-1 pt-4">
                  <p className="text-sm">{row.sentence}</p>
                  <p className="text-xs text-muted-foreground">
                    {row.createdLabel}
                  </p>
                </CardContent>
              </Card>
            ))}
          </div>
          <div className="hidden md:block">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>{t.activity.when}</TableHead>
                  <TableHead>{t.activity.what}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="whitespace-nowrap">
                      {row.createdLabel}
                    </TableCell>
                    <TableCell>{row.sentence}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        </>
      )}

      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground">
          {plural(t.counts.entries, total)}
        </p>
        <div className="flex gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={page <= 1}
            onClick={() => go({ page: page - 1 })}
          >
            {t.common.previous}
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={page >= pageCount}
            onClick={() => go({ page: page + 1 })}
          >
            {t.common.next}
          </Button>
        </div>
      </div>
    </div>
  );
}
