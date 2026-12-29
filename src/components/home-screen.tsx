import Link from "next/link";
import { connection } from "next/server";
import { PageHeading, RecordsEmpty } from "@/components/records/page-states";
import { PlacementList } from "@/components/records/placement-list";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime, movementTypeLabel, routeLabel } from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { listPlacements, listRecentMovements, type PlacedRow } from "@/lib/placements";
import { requireAppPage } from "@/lib/session";
import { subjectHref, SUBJECTS, type Subject } from "@/lib/subjects";
import { text } from "@/lib/text";
import { cn } from "@/lib/utils";

const RESULTS_PER_SUBJECT = 20;
const RECENT_MOVES = 12;

type Found = { subject: Subject; rows: PlacedRow[]; more: boolean };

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

export async function HomeScreen({ query }: { query: string }) {
  const user = await requireAppPage();
  await connection();

  const words = text.home;
  const search = query.trim();
  let results;
  let recent;
  try {
    [results, recent] = await Promise.all([
      search ? searchSubjects(search) : null,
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

  return (
    <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6">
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

      <form method="get" action="/" className="flex min-w-0 flex-col gap-2">
        <label htmlFor="home-search" className="text-sm font-medium">
          {words.searchLabel}
        </label>
        <div className="flex min-w-0 gap-2">
          <Input
            id="home-search"
            name="q"
            type="search"
            defaultValue={query}
            placeholder={words.searchPlaceholder}
            className="h-12 min-w-0 flex-1 text-base"
            autoComplete="off"
          />
          <Button type="submit" variant="outline" className="h-12 px-5 text-base">
            {text.common.search}
          </Button>
        </div>
      </form>

      {results?.length === 0 ? (
        <RecordsEmpty title={words.noResultsTitle} description={words.noResultsText} />
      ) : null}
      {results?.map(({ subject, rows, more }) => (
        <section key={subject} className="flex flex-col gap-3">
          <h2 className="font-heading text-lg font-medium">{text.subjects[subject].title}</h2>
          <PlacementList subject={subject} rows={rows} />
          {more ? (
            <p className="text-sm text-muted-foreground">
              {words.moreResults(RESULTS_PER_SUBJECT)}
            </p>
          ) : null}
        </section>
      ))}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">{words.recent}</h2>
        {recent.length === 0 ? (
          <RecordsEmpty title={words.noRecentTitle} description={words.noRecentText} />
        ) : (
          <ul className="flex min-w-0 flex-col gap-2">
            {recent.map((movement) => (
              <li key={movement.id} className="min-w-0">
                <Link
                  href={subjectHref(movement.subject, movement.subjectId)}
                  className="flex min-h-14 min-w-0 flex-col rounded-xl border px-4 py-3 text-sm hover:bg-muted"
                >
                  <span className="text-base font-medium break-words">
                    {movement.subjectName}
                  </span>
                  <span className="break-words">
                    {movementTypeLabel(movement.subject, movement.type)}:{" "}
                    {routeLabel(movement)}
                    {movement.employeeName
                      ? ` · ${text.records.hasIt(movement.employeeName)}`
                      : ""}
                  </span>
                  <span className="text-muted-foreground">
                    {formatDateTime(movement.effectiveAt)}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
