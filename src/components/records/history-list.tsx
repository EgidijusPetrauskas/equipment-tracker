import { CorrectMovementDialog } from "@/components/records/correct-movement-dialog";
import { Badge } from "@/components/ui/badge";
import { getI18n } from "@/i18n/server";
import { fill } from "@/i18n/text";
import type { I18n } from "@/i18n";
import { movementTypeLabel, routeLabel } from "@/lib/format";
import type { MovementRow } from "@/lib/placements";

type HistoryGroup = { original: MovementRow; corrections: MovementRow[] };

/** Rows arrive newest first, followed by the corrections of the movements on this page. */
function groupHistory(rows: MovementRow[]): HistoryGroup[] {
  const correctionOf = new Map<string, MovementRow>();
  for (const row of rows) {
    if (row.correctsMovementId) correctionOf.set(row.correctsMovementId, row);
  }
  return rows
    .filter((row) => row.type !== "correction")
    .map((original) => {
      const corrections: MovementRow[] = [];
      let next = correctionOf.get(original.id);
      while (next) {
        corrections.push(next);
        next = correctionOf.get(next.id);
      }
      return { original, corrections };
    });
}

function MovementFacts({
  i18n: { t, dateTime },
  row,
  original,
}: {
  i18n: I18n;
  row: MovementRow;
  original: MovementRow;
}) {
  const recorded = { when: dateTime(row.recordedAt) };
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium break-words">{routeLabel(t, row, original.type)}</p>
      {row.employeeName ? (
        <p>
          <span className="text-muted-foreground">{t.records.employee}: </span>
          {row.employeeName}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {fill(t.history.happened, { when: dateTime(row.effectiveAt) })}
      </p>
      <p className="text-muted-foreground">
        {row.recordedByName
          ? fill(t.history.enteredBy, { ...recorded, who: row.recordedByName })
          : fill(t.history.entered, recorded)}
      </p>
      {row.note ? <p className="break-words">{row.note}</p> : null}
    </div>
  );
}

export async function HistoryList({
  rows,
  canCorrect,
}: {
  rows: MovementRow[];
  canCorrect: boolean;
}) {
  const i18n = await getI18n();
  const { t } = i18n;
  const groups = groupHistory(rows);
  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">{t.records.noHistory}</p>;
  }

  return (
    <ul className="flex flex-col gap-3">
      {groups.map(({ original, corrections }) => {
        const latest = corrections.at(-1) ?? original;
        return (
          <li key={original.id} className="flex flex-col gap-3 rounded-xl border bg-card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="flex min-w-0 flex-col gap-2">
                <div className="flex flex-wrap items-center gap-2">
                  <h3 className="font-heading font-medium">
                    {movementTypeLabel(t, original.subject, original.type)}
                  </h3>
                  {corrections.length > 0 ? (
                    <Badge variant="secondary">{t.history.corrected}</Badge>
                  ) : null}
                </div>
                <MovementFacts i18n={i18n} row={original} original={original} />
              </div>
              {canCorrect ? (
                <CorrectMovementDialog
                  movementId={latest.id}
                  undoesCorrection={corrections.length > 0}
                  summary={`${movementTypeLabel(t, latest.subject, latest.type)}: ${routeLabel(t, latest, original.type)}`}
                />
              ) : null}
            </div>
            {corrections.map((correction) => (
              <div key={correction.id} className="rounded-lg border bg-muted/40 p-3">
                <p className="mb-2 text-sm font-medium">{t.history.correction}</p>
                <MovementFacts i18n={i18n} row={correction} original={original} />
              </div>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
