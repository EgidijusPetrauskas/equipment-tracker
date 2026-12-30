import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { archiveSiteAction, restoreSiteAction } from "@/app/sites/actions";
import { ConfirmAction } from "@/components/records/confirm-action";
import { ListPager } from "@/components/records/list-pager";
import { RecordsLoading } from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import { SectionPanel } from "@/components/section-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import { getI18n } from "@/i18n/server";
import { parsePage, recordsHref, type SearchParams } from "@/lib/paging";
import { getSiteDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { cn } from "@/lib/utils";

type Props = {
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
};

async function SiteDetail({ params, searchParams }: Props) {
  const viewer = await loadRecordsViewer();
  const { id } = await params;
  const query = await searchParams;
  const detail = await getSiteDetail(id, {
    equipment: parsePage(query.equipmentPage),
    employees: parsePage(query.employeesPage),
  });
  if (!detail) notFound();

  const { site, equipment, employees } = detail;
  const { t } = await getI18n();
  const words = t.sites;
  const sections = [
    {
      subject: "equipment" as const,
      title: words.equipmentHere,
      empty: words.noEquipmentHere,
      result: equipment,
      pageKey: "equipmentPage",
    },
    {
      subject: "employee" as const,
      title: words.employeesHere,
      empty: words.noEmployeesHere,
      result: employees,
      pageKey: "employeesPage",
    },
  ];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{site.name}</h1>
          {site.archived ? <Badge variant="outline">{t.common.archivedBadge}</Badge> : null}
        </div>
        {site.address ? (
          <p className="text-sm text-muted-foreground">{site.address}</p>
        ) : null}
      </div>

      {viewer.canWrite.site ? (
        <div className="flex flex-wrap gap-2">
          {site.archived ? (
            <ConfirmAction
              label={t.common.restore}
              title={words.restoreTitle}
              description={words.restoreText}
              action={restoreSiteAction.bind(null, site.id)}
            />
          ) : (
            <>
              <Link
                href={`/sites/${site.id}/edit`}
                className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
              >
                {t.common.edit}
              </Link>
              {site.kind === "site" ? (
                <ConfirmAction
                  label={t.common.archive}
                  title={words.archiveTitle}
                  description={words.archiveText}
                  action={archiveSiteAction.bind(null, site.id)}
                />
              ) : null}
            </>
          )}
        </div>
      ) : null}

      {sections.map(({ subject, title, empty, result, pageKey }) => (
        <SectionPanel key={subject} title={title}>
          <div className="flex flex-col gap-3">
            {result.total === 0 ? (
              <p className="text-sm text-muted-foreground">{empty}</p>
            ) : (
              <PlacementList subject={subject} rows={result.rows} hide="site" />
            )}
            <ListPager
              result={result}
              hrefFor={(page) =>
                recordsHref(`/sites/${site.id}`, {
                  equipmentPage: equipment.page,
                  employeesPage: employees.page,
                  [pageKey]: page,
                })
              }
            />
          </div>
        </SectionPanel>
      ))}
    </div>
  );
}

export default function SiteDetailPage(props: Props) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SiteDetail {...props} />
    </Suspense>
  );
}
