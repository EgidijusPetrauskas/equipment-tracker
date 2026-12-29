import { CorrectMovementDialog } from "@/components/records/correct-movement-dialog";
import { Badge } from "@/components/ui/badge";
import { formatDateTime, movementTypeLabel, routeLabel } from "@/lib/format";
import type { MovementRow } from "@/lib/placements";
import { text } from "@/lib/text";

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

function MovementFacts({ row, original }: { row: MovementRow; original: MovementRow }) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      <p className="font-medium break-words">{routeLabel(row, original.type)}</p>
      {row.employeeName ? (
        <p>
          <span className="text-muted-foreground">{text.records.employee}: </span>
          {row.employeeName}
        </p>
      ) : null}
      <p className="text-muted-foreground">
        {text.history.happened(formatDateTime(row.effectiveAt))}
      </p>
      <p className="text-muted-foreground">
        {text.history.entered(formatDateTime(row.recordedAt), row.recordedByName)}
      </p>
      {row.note ? <p className="break-words">{row.note}</p> : null}
    </div>
  );
}

export function HistoryList({
  rows,
  canCorrect,
}: {
  rows: MovementRow[];
  canCorrect: boolean;
}) {
  const groups = groupHistory(rows);
  if (groups.length === 0) {
    return <p className="text-sm text-muted-foreground">{text.records.noHistory}</p>;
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
                    {movementTypeLabel(original.subject, original.type)}
                  </h3>
                  {corrections.length > 0 ? (
                    <Badge variant="secondary">{text.history.corrected}</Badge>
                  ) : null}
                </div>
                <MovementFacts row={original} original={original} />
              </div>
              {canCorrect ? (
                <CorrectMovementDialog
                  movementId={latest.id}
                  undoesCorrection={corrections.length > 0}
                  summary={`${movementTypeLabel(latest.subject, latest.type)}: ${routeLabel(latest, original.type)}`}
                />
              ) : null}
            </div>
            {corrections.map((correction) => (
              <div key={correction.id} className="rounded-lg border bg-muted/40 p-3">
                <p className="mb-2 text-sm font-medium">{text.history.correction}</p>
                <MovementFacts row={correction} original={original} />
              </div>
            ))}
          </li>
        );
      })}
    </ul>
  );
}
