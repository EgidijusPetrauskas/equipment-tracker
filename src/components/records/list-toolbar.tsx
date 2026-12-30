import Link from "next/link";
import { NativeSelect } from "@/components/native-select";
import { SectionPanel } from "@/components/section-panel";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getI18n } from "@/i18n/server";
import { recordsHref } from "@/lib/paging";
import type { PlaceOption } from "@/lib/records";
import { cn } from "@/lib/utils";

export async function ListToolbar({
  basePath,
  search,
  searchPlaceholder,
  archived,
  site,
  places,
  addLabel,
}: {
  basePath: string;
  search: string;
  searchPlaceholder: string;
  archived: boolean;
  site?: string;
  /** Shows the site filter when given. */
  places?: PlaceOption[];
  /** Shows the add button when given. */
  addLabel?: string;
}) {
  const { t } = await getI18n();
  const tabs = [
    { label: t.common.active, current: !archived, view: undefined },
    { label: t.common.archived, current: archived, view: "archived" },
  ];
  return (
    <SectionPanel>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap gap-2">
          {tabs.map((tab) => (
            <Link
              key={tab.label}
              href={recordsHref(basePath, { q: search, site, view: tab.view })}
              aria-current={tab.current ? "page" : undefined}
              className={cn(
                buttonVariants({ variant: tab.current ? "default" : "outline" }),
                "h-11 px-4",
              )}
            >
              {tab.label}
            </Link>
          ))}
          {addLabel ? (
            <Link
              href={`${basePath}/new`}
              className={cn(buttonVariants(), "ml-auto h-11 px-4")}
            >
              {addLabel}
            </Link>
          ) : null}
        </div>
        <form className="flex flex-col gap-2 sm:flex-row" method="get">
          {archived ? <input type="hidden" name="view" value="archived" /> : null}
          <Input
            name="q"
            defaultValue={search}
            placeholder={searchPlaceholder}
            aria-label={t.common.search}
            className="h-11"
          />
          {places ? (
            <NativeSelect
              name="site"
              key={site}
              defaultValue={site ?? ""}
              aria-label={t.records.filterBySite}
              className="sm:max-w-60"
            >
              <option value="">{t.records.allSites}</option>
              {places.map((place) => (
                <option key={place.id} value={place.id}>
                  {place.name}
                </option>
              ))}
              <option value="none">{t.records.noSiteOption}</option>
            </NativeSelect>
          ) : null}
          <Button type="submit" className="h-11 px-4">
            {t.common.search}
          </Button>
        </form>
      </div>
    </SectionPanel>
  );
}
