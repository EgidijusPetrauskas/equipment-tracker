"use client";

import { NativeSelect } from "@/components/native-select";
import { SectionPanel } from "@/components/section-panel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/client";
import type { PlaceOption } from "@/lib/records";

export function HomeFilters({
  search,
  site,
  places,
}: {
  search: string;
  site: string | null;
  places: PlaceOption[];
}) {
  const { t } = useI18n();
  const words = t.home;

  return (
    <form method="get" action="/" className="flex min-w-0 flex-col gap-4">
      <SectionPanel>
        <div className="flex min-w-0 flex-col gap-2">
          <label
            htmlFor="home-site"
            className="font-heading text-lg font-semibold tracking-tight"
          >
            {words.siteLabel}
          </label>
          <NativeSelect
            id="home-site"
            name="site"
            key={site ?? "all"}
            defaultValue={site ?? ""}
            className="h-12 text-base"
            onChange={(event) => event.currentTarget.form?.requestSubmit()}
          >
            <option value="">{words.allSites}</option>
            {places.map((place) => (
              <option key={place.id} value={place.id}>
                {place.name}
              </option>
            ))}
          </NativeSelect>
        </div>
      </SectionPanel>

      <SectionPanel>
        <div className="flex min-w-0 flex-col gap-2">
          <label
            htmlFor="home-search"
            className="font-heading text-lg font-semibold tracking-tight"
          >
            {words.searchLabel}
          </label>
          <div className="flex min-w-0 gap-2">
            <Input
              id="home-search"
              name="q"
              type="search"
              defaultValue={search}
              placeholder={words.searchPlaceholder}
              className="h-12 min-w-0 flex-1 text-base"
              autoComplete="off"
            />
            <Button type="submit" variant="outline" className="h-12 px-5 text-base">
              {t.common.search}
            </Button>
          </div>
        </div>
      </SectionPanel>
    </form>
  );
}
