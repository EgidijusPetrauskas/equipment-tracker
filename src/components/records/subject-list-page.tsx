import { Suspense } from "react";
import { ListPager } from "@/components/records/list-pager";
import { ListToolbar } from "@/components/records/list-toolbar";
import {
  PageHeading,
  RecordsEmpty,
  RecordsLoading,
} from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import { SectionPanel } from "@/components/section-panel";
import { getI18n } from "@/i18n/server";
import { firstValue, parsePage, recordsHref, type SearchParams } from "@/lib/paging";
import { pagePlacements } from "@/lib/placements";
import { listPlaceOptions } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { SUBJECT_PATHS, type Subject } from "@/lib/subjects";

type Props = { subject: Subject; searchParams: Promise<SearchParams> };

async function SubjectList({ subject, searchParams }: Props) {
  const viewer = await loadRecordsViewer();
  const params = await searchParams;
  const search = firstValue(params.q).trim();
  const site = firstValue(params.site) || undefined;
  const archived = firstValue(params.view) === "archived";
  const [result, places] = await Promise.all([
    pagePlacements(
      subject,
      { search, archived, place: site },
      parsePage(params.page),
    ),
    listPlaceOptions(),
  ]);

  const { t } = await getI18n();
  const words = t.subjects[subject];
  const basePath = SUBJECT_PATHS[subject];
  const addLabel = viewer.canWrite[subject] && !archived ? words.add : undefined;

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-6">
      <PageHeading title={words.title} intro={words.intro} />
      <ListToolbar
        basePath={basePath}
        search={search}
        searchPlaceholder={words.searchPlaceholder}
        archived={archived}
        site={site}
        places={places}
        addLabel={addLabel}
      />
      {result.total === 0 ? (
        <SectionPanel>
          <RecordsEmpty
            title={archived ? words.emptyArchivedTitle : words.emptyTitle}
            description={archived ? words.emptyArchivedText : words.emptyText}
            actionHref={addLabel ? `${basePath}/new` : undefined}
            actionLabel={addLabel}
          />
        </SectionPanel>
      ) : (
        <SectionPanel>
          <div className="flex flex-col gap-3">
            <PlacementList subject={subject} rows={result.rows} />
            <ListPager
              result={result}
              hrefFor={(page) =>
                recordsHref(basePath, {
                  q: search,
                  site,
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

export function SubjectListPage(props: Props) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SubjectList {...props} />
    </Suspense>
  );
}
