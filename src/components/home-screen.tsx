import Link from "next/link";
import { connection } from "next/server";
import { HomeFilters } from "@/components/home-filters";
import { ListPager } from "@/components/records/list-pager";
import { PageHeading, RecordsEmpty } from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import { SectionPanel } from "@/components/section-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { buttonVariants } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import { movementTypeLabel, routeLabel } from "@/lib/format";
import { chosenHomeSite, loadHomeSite, sortHomePlaces } from "@/lib/home-filter";
import { parsePage, recordsHref } from "@/lib/paging";
import { hasPermission } from "@/lib/permissions";
import { listPlacements, listRecentMovements, type PlacedRow } from "@/lib/placements";
import { listPlaceOptions, type PlaceOption } from "@/lib/records";
import { requireAppPage } from "@/lib/session";
import { subjectHref, SUBJECTS, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

const RESULTS_PER_SUBJECT = 20;
const RECENT_MOVES = 12;

type Found = { subject: Subject; rows: PlacedRow[]; more: boolean };

function SiteGroup({
  title,
  emptyTitle,
  emptyText,
  subject,
  result,
  hrefFor,
}: {
  title: string;
  emptyTitle: string;
  emptyText: string;
  subject: Subject;
  result: { rows: PlacedRow[]; total: number; page: number; pageCount: number };
  hrefFor: (page: number) => string;
}) {
  return (
    <SectionPanel title={title}>
      <div className="flex flex-col gap-3">
        {result.total === 0 ? (
          <RecordsEmpty title={emptyTitle} description={emptyText} />
        ) : (
          <>
            <PlacementList subject={subject} rows={result.rows} hide="site" />
            <ListPager result={result} hrefFor={hrefFor} />
          </>
        )}
      </div>
    </SectionPanel>
  );
}

async function searchSubjects(search: string): Promise<Found[]> {
  const found = await Promise.all(
    SUBJECTS.map(async (subject) => {
      const rows = await listPlacements(
        subject,
        { search },
        { limit: RESULTS_PER_SUBJECT + 1, offset: 0 },
      );
      return {
        subject,
        rows: rows.slice(0, RESULTS_PER_SUBJECT),
        more: rows.length > RESULTS_PER_SUBJECT,
      };
    }),
  );
  return found.filter((group) => group.rows.length > 0);
}

export async function HomeScreen({
  query,
  site: requestedSite,
  equipmentPage,
  employeePage,
}: {
  query: string;
  site: string;
  equipmentPage: string;
  employeePage: string;
}) {
  const user = await requireAppPage();
  await connection();

  const { locale, t, dateTime } = await getI18n();
  const words = t.home;
  const search = query.trim();
  let places: PlaceOption[];
  let site: string | null;
  let results: Found[] | null;
  let atSite: Awaited<ReturnType<typeof loadHomeSite>> | null;
  let recent: Awaited<ReturnType<typeof listRecentMovements>>;
  try {
    places = sortHomePlaces(await listPlaceOptions(), locale);
    site = chosenHomeSite(requestedSite, places);
    [results, atSite, recent] = await Promise.all([
      !site && search ? searchSubjects(search) : Promise.resolve(null),
      site
        ? loadHomeSite(site, search, {
            equipment: parsePage(equipmentPage),
            employees: parsePage(employeePage),
          })
        : Promise.resolve(null),
      listRecentMovements(RECENT_MOVES),
    ]);
  } catch (error) {
    console.error(error);
    return (
      <Alert variant="destructive">
        <AlertTitle>{words.failedTitle}</AlertTitle>
        <AlertDescription>{words.failedText}</AlertDescription>
      </Alert>
    );
  }

  const siteName = places.find((place) => place.id === site)?.name ?? "";

  return (
    <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-8">
      <PageHeading title={words.title} intro={words.intro} />

      {hasPermission(user.role, "movements.record") ? (
        <div className="grid grid-cols-2 gap-2 md:max-w-md">
          <Link
            href="/move?for=equipment"
            className={cn(buttonVariants(), "h-14 text-base")}
          >
            {words.moveEquipment}
          </Link>
          <Link
            href="/move?for=employee"
            className={cn(buttonVariants({ variant: "outline" }), "h-14 text-base")}
          >
            {words.moveEmployee}
          </Link>
        </div>
      ) : null}

      <HomeFilters search={search} site={site} places={places} />

      {atSite && site ? (
        <>
          <SiteGroup
            title={fill(words.siteEquipment, { site: siteName })}
            emptyTitle={words.noSiteEquipmentTitle}
            emptyText={words.noSiteEquipmentText}
            subject="equipment"
            result={atSite.equipment}
            hrefFor={(page) =>
              recordsHref("/", {
                q: search,
                site,
                equipmentPage: page,
                employeePage: atSite.employees.page,
              })
            }
          />
          <SiteGroup
            title={fill(words.siteEmployees, { site: siteName })}
            emptyTitle={words.noSiteEmployeesTitle}
            emptyText={words.noSiteEmployeesText}
            subject="employee"
            result={atSite.employees}
            hrefFor={(page) =>
              recordsHref("/", {
                q: search,
                site,
                equipmentPage: atSite.equipment.page,
                employeePage: page,
              })
            }
          />
        </>
      ) : null}

      {results?.length === 0 ? (
        <SectionPanel>
          <RecordsEmpty title={words.noResultsTitle} description={words.noResultsText} />
        </SectionPanel>
      ) : null}
      {results?.map(({ subject, rows, more }) => (
        <SectionPanel key={subject} title={t.subjects[subject].title}>
          <div className="flex flex-col gap-3">
            <PlacementList subject={subject} rows={rows} />
            {more ? (
              <p className="text-sm text-muted-foreground">
                {fill(words.moreResults, { shown: RESULTS_PER_SUBJECT })}
              </p>
            ) : null}
          </div>
        </SectionPanel>
      ))}

      <SectionPanel title={words.recent}>
        {recent.length === 0 ? (
          <RecordsEmpty title={words.noRecentTitle} description={words.noRecentText} />
        ) : (
          <ul className="flex min-w-0 flex-col gap-2">
            {recent.map((movement) => (
              <li key={movement.id} className="min-w-0">
                <Link
                  href={subjectHref(movement.subject, movement.subjectId)}
                  className="flex min-h-14 min-w-0 flex-col rounded-xl border bg-background px-4 py-3 text-sm hover:bg-muted"
                >
                  <span className="text-base font-medium break-words">
                    {movement.subjectName}
                  </span>
                  <span className="break-words">
                    {movementTypeLabel(t, movement.subject, movement.type)}:{" "}
                    {routeLabel(t, movement)}
                    {movement.employeeName
                      ? ` · ${fill(t.records.hasIt, { name: movement.employeeName })}`
                      : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {dateTime(movement.effectiveAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </SectionPanel>
    </div>
  );
}
