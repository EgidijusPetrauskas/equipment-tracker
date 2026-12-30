import Link from "next/link";
import { Suspense } from "react";
import { ListPager } from "@/components/records/list-pager";
import { ListToolbar } from "@/components/records/list-toolbar";
import {
  PageHeading,
  RecordsEmpty,
  RecordsLoading,
} from "@/components/records/page-states";
import { SectionPanel } from "@/components/section-panel";
import { getI18n } from "@/i18n/server";
import { firstValue, parsePage, recordsHref, type SearchParams } from "@/lib/paging";
import { listSites } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";

async function SitesList({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const viewer = await loadRecordsViewer();
  const params = await searchParams;
  const search = firstValue(params.q).trim();
  const archived = firstValue(params.view) === "archived";
  const result = await listSites({ search, archived, page: parsePage(params.page) });
  const { t } = await getI18n();
  const words = t.sites;
  const addLabel = viewer.canWrite.site && !archived ? words.add : undefined;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeading title={words.title} intro={words.intro} />
      <ListToolbar
        basePath="/sites"
        search={search}
        searchPlaceholder={words.searchPlaceholder}
        archived={archived}
        addLabel={addLabel}
      />
      {result.total === 0 ? (
        <SectionPanel>
          <RecordsEmpty
            title={archived ? words.emptyArchivedTitle : words.emptyTitle}
            description={archived ? words.emptyArchivedText : words.emptyText}
            actionHref={addLabel ? "/sites/new" : undefined}
            actionLabel={addLabel}
          />
        </SectionPanel>
      ) : (
        <SectionPanel>
          <div className="flex flex-col gap-3">
            <ul className="flex flex-col gap-2">
              {result.rows.map((site) => (
                <li key={site.id}>
                  <Link
                    href={`/sites/${site.id}`}
                    className="flex min-h-14 flex-col justify-center rounded-xl border bg-background px-4 py-3 hover:bg-muted"
                  >
                    <span className="font-medium break-words">{site.name}</span>
                    {site.address ? (
                      <span className="text-sm break-words text-muted-foreground">
                        {site.address}
                      </span>
                    ) : null}
                  </Link>
                </li>
              ))}
            </ul>
            <ListPager
              result={result}
              hrefFor={(page) =>
                recordsHref("/sites", {
                  q: search,
                  view: archived ? "archived" : undefined,
                  page,
                })
              }
            />
          </div>
        </SectionPanel>
      )}
    </div>
  );
}

export default function SitesPage({
  searchParams,
}: {
  searchParams: Promise<SearchParams>;
}) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SitesList searchParams={searchParams} />
    </Suspense>
  );
}
