import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { CorrectMovementDialog } from "@/components/records/correct-movement-dialog";
import type { MovementHistoryRow } from "@/lib/balances";
import {
  formatDateTime,
  formatQuantity,
  movementTypeLabel,
} from "@/lib/format";

function groupHistory(rows: MovementHistoryRow[]): Array<{
  original: MovementHistoryRow;
  corrections: MovementHistoryRow[];
}> {
  const byOriginal = new Map<string, MovementHistoryRow>();
  for (const row of rows) {
    if (row.correctsMovementId) {
      byOriginal.set(row.correctsMovementId, row);
    }
  }

  return rows
    .filter((row) => row.type !== "correction")
    .map((original) => {
      const corrections: MovementHistoryRow[] = [];
      let current = original;
      while (true) {
        const next = byOriginal.get(current.id);
        if (!next) break;
        corrections.push(next);
        current = next;
      }
      return { original, corrections };
    })
    .sort((a, b) => {
      const byEffective =
        b.original.effectiveAt.getTime() - a.original.effectiveAt.getTime();
      if (byEffective !== 0) return byEffective;
      const byRecorded =
        b.original.recordedAt.getTime() - a.original.recordedAt.getTime();
      if (byRecorded !== 0) return byRecorded;
      return b.original.id.localeCompare(a.original.id);
    });
}

function MovementFacts({
  row,
  showItem,
}: {
  row: MovementHistoryRow;
  showItem: boolean;
}) {
  return (
    <div className="flex flex-col gap-1 text-sm">
      {showItem ? (
        <p className="font-medium">
          {row.inventoryNumber} · {row.itemName}
        </p>
      ) : null}
      <p>
        {formatQuantity(row.quantity, row.unit)}
        {row.fromLocationName ? ` from ${row.fromLocationName}` : ""}
        {row.toLocationName ? ` to ${row.toLocationName}` : ""}
      </p>
      {row.employeeName ? <p>Employee: {row.employeeName}</p> : null}
      <p>Happened: {formatDateTime(row.effectiveAt)}</p>
      <p>Entered: {formatDateTime(row.recordedAt)}</p>
      {row.recordedByName ? <p>Entered by {row.recordedByName}</p> : null}
      {row.note ? <p className="text-muted-foreground">{row.note}</p> : null}
    </div>
  );
}

export function HistoryList({
  rows,
  canCorrect,
  showItem = false,
  itemId,
  locationId,
  employeeId,
}: {
  rows: MovementHistoryRow[];
  canCorrect: boolean;
  showItem?: boolean;
  itemId?: string;
  locationId?: string;
  employeeId?: string;
}) {
  const groups = groupHistory(rows);
  if (groups.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        No movements have been recorded yet.
      </p>
    );
  }

  return (
    <div className="flex flex-col gap-3">
      {groups.map(({ original, corrections }) => {
        const latest = corrections[corrections.length - 1] ?? original;
        return (
          <Card key={original.id}>
            <CardHeader className="gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle>{movementTypeLabel(original.type)}</CardTitle>
                {corrections.length > 0 ? (
                  <Badge variant="secondary">Corrected</Badge>
                ) : null}
              </div>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <MovementFacts row={original} showItem={showItem} />
              <div className="flex flex-col gap-3">
                {corrections.map((correction) => (
                  <div key={correction.id} className="rounded-lg border bg-muted/40 p-3">
                    <p className="mb-2 text-sm font-medium">Correction</p>
                    <MovementFacts row={correction} showItem={showItem} />
                  </div>
                ))}
                {canCorrect ? (
                  <div className="flex items-start md:justify-end">
                    <CorrectMovementDialog
                      movementId={latest.id}
                      itemId={itemId ?? original.itemId}
                      locationId={locationId}
                      employeeId={employeeId}
                      summary={`${movementTypeLabel(latest.type)} · ${formatQuantity(latest.quantity, latest.unit)}`}
                    />
                  </div>
                ) : null}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
