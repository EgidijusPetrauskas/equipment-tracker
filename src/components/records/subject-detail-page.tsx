import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { ConfirmAction } from "@/components/records/confirm-action";
import { HistoryList } from "@/components/records/history-list";
import { ListPager } from "@/components/records/list-pager";
import { RecordsLoading } from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import { SectionPanel } from "@/components/section-panel";
import { Badge } from "@/components/ui/badge";
import { buttonVariants } from "@/components/ui/button";
import type { I18n } from "@/i18n";
import type { Dictionary } from "@/i18n/dictionaries";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import { parsePage, recordsHref, type SearchParams } from "@/lib/paging";
import type { PlacedRow } from "@/lib/placements";
import { getSubjectDetail } from "@/lib/records";
import { loadRecordsViewer } from "@/lib/records-view";
import { archiveSubjectAction, restoreSubjectAction } from "@/lib/subject-actions";
import { subjectHref, type RecordedType, type Subject } from "@/lib/subjects";
import { cn } from "@/lib/utils";

type Props = {
  subject: Subject;
  params: Promise<{ id: string }>;
  searchParams: Promise<SearchParams>;
};

function MoveLink({
  row,
  type,
  label,
  primary = false,
}: {
  row: PlacedRow;
  type: RecordedType;
  label: string;
  primary?: boolean;
}) {
  return (
    <Link
      href={recordsHref("/move", { for: row.subject, id: row.id, type })}
      className={cn(
        buttonVariants({ variant: primary ? "default" : "outline" }),
        "h-11 px-4",
      )}
    >
      {label}
    </Link>
  );
}

function MoveLinks({ t, row }: { t: Dictionary; row: PlacedRow }) {
  const labels = t.records;
  if (row.status !== "placed") {
    return <MoveLink row={row} type="receive" label={labels.setSite} primary />;
  }
  return (
    <>
      <MoveLink row={row} type="move" label={labels.move} primary />
      {row.subject === "equipment" && row.locationKind === "site" ? (
        <MoveLink row={row} type="return" label={labels.returnToWarehouse} />
      ) : null}
      {row.subject === "equipment" ? (
        row.inRepair ? (
          <MoveLink row={row} type="repair_done" label={t.subjects.equipment.backFromRepair} />
        ) : (
          <MoveLink row={row} type="repair" label={t.subjects.equipment.sendToRepair} />
        )
      ) : null}
    </>
  );
}

function WhereNow({ i18n: { t, dateTime }, row }: { i18n: I18n; row: PlacedRow }) {
  const words = t.subjects[row.subject];
  if (row.status !== "placed") {
    return (
      <p className="text-sm text-muted-foreground">
        {row.status === "ended" ? words.endedText : words.unsetText}
      </p>
    );
  }
  return (
    <div className="flex flex-col gap-1 rounded-xl border bg-card px-4 py-3 text-sm">
      <Link
        href={`/sites/${row.locationId}`}
        className="w-fit text-base font-medium underline-offset-4 hover:underline"
      >
        {row.locationName}
      </Link>
      {row.holderId ? (
        <p>
          <span className="text-muted-foreground">{t.records.employee}: </span>
          <Link
            href={subjectHref("employee", row.holderId)}
            className="underline-offset-4 hover:underline"
          >
            {row.holderName}
          </Link>
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {fill(t.records.since, { when: dateTime(row.lastMovedAt) })}
      </p>
      {row.inRepair ? (
        <p className="font-medium">
          {fill(t.records.inRepairSince, { when: dateTime(row.repairSince) })}
        </p>
      ) : null}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <SectionPanel title={title}>
      <div className="flex flex-col gap-3">{children}</div>
    </SectionPanel>
  );
}

async function SubjectDetail({ subject, params, searchParams }: Props) {
  const viewer = await loadRecordsViewer();
  const { id } = await params;
  const query = await searchParams;
  const detail = await getSubjectDetail(subject, id, {
    history: parsePage(query.historyPage),
    holdings: parsePage(query.equipmentPage),
    past: parsePage(query.pastPage),
  });
  if (!detail) notFound();

  const { row, history, holdings, pastHoldings } = detail;
  const i18n = await getI18n();
  const { t } = i18n;
  const labels = t.records;
  const words = t.subjects[subject];
  const canWrite = viewer.canWrite[subject];
  const basePath = subjectHref(subject, id);
  const hrefWith = (key: string) => (page: number) =>
    recordsHref(basePath, {
      historyPage: history.page,
      equipmentPage: holdings?.page,
      pastPage: pastHoldings?.page,
      [key]: page,
    });
  const facts =
    subject === "equipment"
      ? [
          row.inventoryNumber,
          row.serialNumber ? fill(labels.serial, { value: row.serialNumber }) : null,
          row.purchaseValue ? i18n.euro(row.purchaseValue) : null,
        ]
      : [row.phone];

  return (
    <div className="mx-auto flex w-full max-w-5xl flex-col gap-8">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <h1 className="font-heading text-2xl font-semibold tracking-tight">{row.name}</h1>
          {row.archived ? <Badge variant="outline">{t.common.archivedBadge}</Badge> : null}
          {row.status === "ended" ? (
            <Badge variant="secondary">{t.status[subject].ended}</Badge>
          ) : null}
          {row.inRepair ? <Badge variant="secondary">{labels.inRepair}</Badge> : null}
        </div>
        <p className="text-sm text-muted-foreground">{facts.filter(Boolean).join(" · ")}</p>
      </div>

      <div className="flex flex-wrap gap-2 empty:hidden">
        {viewer.canRecordMovements && !row.archived ? <MoveLinks t={t} row={row} /> : null}
        {canWrite && !row.archived ? (
          <>
            <Link
              href={`${basePath}/edit`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11 px-4")}
            >
              {t.common.edit}
            </Link>
            <ConfirmAction
              label={t.common.archive}
              title={words.archiveTitle}
              description={words.archiveText}
              action={archiveSubjectAction.bind(null, subject, id)}
            />
          </>
        ) : null}
        {canWrite && row.archived ? (
          <ConfirmAction
            label={t.common.restore}
            title={words.restoreTitle}
            description={words.restoreText}
            action={restoreSubjectAction.bind(null, subject, id)}
          />
        ) : null}
      </div>

      <Section title={labels.whereNow[subject]}>
        <WhereNow i18n={i18n} row={row} />
      </Section>

      {holdings ? (
        <Section title={labels.equipmentNow}>
          {holdings.total === 0 ? (
            <p className="text-sm text-muted-foreground">{labels.noEquipmentNow}</p>
          ) : (
            <PlacementList subject="equipment" rows={holdings.rows} hide="holder" />
          )}
          <ListPager result={holdings} hrefFor={hrefWith("equipmentPage")} />
        </Section>
      ) : null}

      {pastHoldings ? (
        <Section title={labels.equipmentBefore}>
          {pastHoldings.total === 0 ? (
            <p className="text-sm text-muted-foreground">{labels.noEquipmentBefore}</p>
          ) : (
            <ul className="flex flex-col divide-y rounded-xl border text-sm">
              {pastHoldings.rows.map((held) => (
                <li key={`${held.itemId}-${held.from.getTime()}`}>
                  <Link
                    href={subjectHref("equipment", held.itemId)}
                    className="flex min-h-11 flex-wrap items-center justify-between gap-x-4 px-4 py-2 hover:bg-muted"
                  >
                    <span className="font-medium">
                      {held.inventoryNumber} {held.name}
                    </span>
                    <span className="text-muted-foreground">
                      {fill(labels.period, {
                        from: i18n.date(held.from),
                        until: i18n.date(held.until),
                      })}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <ListPager result={pastHoldings} hrefFor={hrefWith("pastPage")} />
        </Section>
      ) : null}

      <Section title={labels.history}>
        <HistoryList
          rows={history.rows}
          canCorrect={viewer.canCorrectMovements && !row.archived}
        />
        <ListPager result={history} hrefFor={hrefWith("historyPage")} />
      </Section>
    </div>
  );
}

export function SubjectDetailPage(props: Props) {
  return (
    <Suspense fallback={<RecordsLoading />}>
      <SubjectDetail {...props} />
    </Suspense>
  );
}
