import Link from "next/link";
import { connection } from "next/server";
import { db } from "@/db";
import { items } from "@/db/schema";
import { getCurrentLocations, getMovementsInPeriod } from "@/lib/balances";
import {
  formatDateTime,
  formatQuantity,
  movementTypeLabel,
} from "@/lib/format";
import { hasPermission } from "@/lib/permissions";
import { requireAppPage } from "@/lib/session";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "@/components/ui/empty";
import { Input } from "@/components/ui/input";

function matchesSearch(
  item: { name: string; inventoryNumber: string; serialNumber: string | null },
  query: string,
) {
  if (!query) return true;
  const needle = query.toLowerCase();
  return [item.name, item.inventoryNumber, item.serialNumber ?? ""]
    .join(" ")
    .toLowerCase()
    .includes(needle);
}

function LoadError({ title, message }: { title: string; message: string }) {
  return (
    <Alert variant="destructive">
      <AlertTitle>{title}</AlertTitle>
      <AlertDescription>{message}</AlertDescription>
    </Alert>
  );
}

export async function HomeScreen({ query }: { query: string }) {
  const user = await requireAppPage();

  await connection();
  const now = new Date();

  let itemRows;
  let balances;
  let recent;
  try {
    [itemRows, balances, recent] = await Promise.all([
      db.select().from(items),
      getCurrentLocations(),
      getMovementsInPeriod(new Date("2020-01-01T00:00:00.000Z"), now),
    ]);
  } catch {
    return (
      <LoadError
        title="Home could not be loaded"
        message="Refresh the page. If this keeps happening, check the database connection."
      />
    );
  }

  const canMove = hasPermission(user.role, "movements.record");
  const trimmed = query.trim();
  const locationsByItem = new Map<string, typeof balances>();
  for (const row of balances) {
    const list = locationsByItem.get(row.itemId) ?? [];
    list.push(row);
    locationsByItem.set(row.itemId, list);
  }

  const results = trimmed
    ? itemRows
        .filter((item) => matchesSearch(item, trimmed))
        .sort((a, b) => a.inventoryNumber.localeCompare(b.inventoryNumber))
    : [];

  const recentMoves = [...recent].reverse().slice(0, 12);

  return (
    <div className="mx-auto flex w-full max-w-5xl min-w-0 flex-col gap-6 overflow-x-hidden">
      <div>
        <h1 className="font-heading text-2xl font-semibold tracking-tight">
          Home
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          Find where equipment is now, then record the next handover.
        </p>
      </div>

      {canMove ? (
        <Link
          href="/move"
          className={cn(
            buttonVariants(),
            "h-14 w-full text-base md:w-auto md:px-8",
          )}
        >
          Move item
        </Link>
      ) : null}

      <form method="get" action="/" className="flex min-w-0 flex-col gap-2">
        <label htmlFor="home-search" className="text-sm font-medium">
          Search equipment
        </label>
        <div className="flex min-w-0 flex-col gap-2 sm:flex-row">
          <Input
            id="home-search"
            name="q"
            defaultValue={query}
            placeholder="Name, inventory number or serial"
            className="h-12 min-w-0 flex-1 text-base"
            autoComplete="off"
          />
          <Button type="submit" variant="outline" className="h-12 px-5 text-base">
            Search
          </Button>
        </div>
      </form>

      {trimmed ? (
        results.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No equipment matches</EmptyTitle>
              <EmptyDescription>
                Try the inventory number, the name, or the serial number.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex min-w-0 flex-col gap-2">
            {results.map((item) => {
              const places = locationsByItem.get(item.id) ?? [];
              return (
                <li key={item.id} className="min-w-0">
                  <Link
                    href={`/equipment/${item.id}`}
                    className="flex min-h-14 min-w-0 flex-col rounded-xl border bg-card px-4 py-3 hover:bg-muted"
                  >
                    <span className="font-medium break-words">{item.name}</span>
                    <span className="text-sm text-muted-foreground">
                      {item.inventoryNumber}
                      {item.serialNumber ? ` · ${item.serialNumber}` : ""}
                      {item.archived ? " · Archived" : ""}
                    </span>
                    <span className="mt-1 text-sm break-words">
                      {places.length === 0
                        ? "Not on hand"
                        : places
                            .map((place) => {
                              const qty =
                                item.kind === "quantity"
                                  ? ` · ${formatQuantity(place.quantity, item.unit)}`
                                  : "";
                              const holder = place.employeeName
                                ? ` · ${place.employeeName}`
                                : "";
                              return `${place.locationName}${qty}${holder}`;
                            })
                            .join("; ")}
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
        )
      ) : null}

      <section className="flex flex-col gap-3">
        <h2 className="font-heading text-lg font-medium">Recent moves</h2>
        {recentMoves.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No moves yet</EmptyTitle>
              <EmptyDescription>
                Saved handovers will show here with the item and the time.
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="flex min-w-0 flex-col gap-2">
            {recentMoves.map((movement) => (
              <li key={movement.id} className="min-w-0">
                <Link
                  href={`/equipment/${movement.itemId}`}
                  className="flex min-h-14 min-w-0 flex-col rounded-xl border px-4 py-3 hover:bg-muted"
                >
                  <span className="font-medium break-words">
                    {movement.itemName}
                  </span>
                  <span className="text-sm text-muted-foreground">
                    {movementTypeLabel(movement.type)}
                    {movement.itemKind === "quantity"
                      ? ` · ${formatQuantity(movement.quantity, movement.unit)}`
                      : ""}
                  </span>
                  <span className="text-sm break-words">
                    {movement.fromLocationName ?? "Received"}
                    {" → "}
                    {movement.toLocationName ??
                      (movement.type === "use" ? "Used" : "—")}
                  </span>
                  <span className="text-xs text-muted-foreground">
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
