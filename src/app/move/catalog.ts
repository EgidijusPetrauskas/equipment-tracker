import "server-only";

import { db } from "@/db";
import { employees, items, locations } from "@/db/schema";
import { getCurrentLocations } from "@/lib/balances";
import { getAppTimezone } from "@/lib/env";

export type MoveLocationStock = {
  locationId: string;
  locationName: string;
  locationKind: "warehouse" | "site";
  quantity: number;
  employeeName: string | null;
};

export type MoveCatalogItem = {
  id: string;
  name: string;
  inventoryNumber: string;
  serialNumber: string | null;
  kind: "individual" | "quantity";
  unit: string;
  archived: boolean;
  locations: MoveLocationStock[];
};

export type MoveCatalog = {
  timeZone: string;
  warehouse: { id: string; name: string; kind: "warehouse" } | null;
  items: MoveCatalogItem[];
  locations: { id: string; name: string; kind: "warehouse" | "site" }[];
  employees: { id: string; name: string }[];
};

export async function loadMoveCatalog(): Promise<MoveCatalog> {
  const [itemRows, locationRows, employeeRows, balances] = await Promise.all([
    db.select().from(items),
    db.select().from(locations),
    db.select().from(employees),
    getCurrentLocations({ includeArchivedItems: false }),
  ]);

  const stockByItem = new Map<string, MoveLocationStock[]>();
  for (const row of balances) {
    if (row.archived || row.locationArchived) continue;
    const list = stockByItem.get(row.itemId) ?? [];
    list.push({
      locationId: row.locationId,
      locationName: row.locationName,
      locationKind: row.locationKind,
      quantity: row.quantity,
      employeeName: row.employeeName,
    });
    stockByItem.set(row.itemId, list);
  }

  const activeLocations = locationRows
    .filter((row) => !row.archived)
    .map((row) => ({ id: row.id, name: row.name, kind: row.kind }))
    .sort((a, b) => a.name.localeCompare(b.name));

  const warehouseRow = activeLocations.find((row) => row.kind === "warehouse");
  const warehouse = warehouseRow
    ? { id: warehouseRow.id, name: warehouseRow.name, kind: "warehouse" as const }
    : null;

  const catalogItems = itemRows
    .filter((row) => !row.archived)
    .map((row) => ({
      id: row.id,
      name: row.name,
      inventoryNumber: row.inventoryNumber,
      serialNumber: row.serialNumber,
      kind: row.kind,
      unit: row.unit,
      archived: row.archived,
      locations: (stockByItem.get(row.id) ?? []).sort((a, b) =>
        a.locationName.localeCompare(b.locationName),
      ),
    }))
    .filter((row) => row.locations.length > 0)
    .sort((a, b) => a.inventoryNumber.localeCompare(b.inventoryNumber));

  return {
    timeZone: getAppTimezone(),
    warehouse,
    items: catalogItems,
    locations: activeLocations,
    employees: employeeRows
      .filter((row) => !row.archived)
      .map((row) => ({ id: row.id, name: row.name }))
      .sort((a, b) => a.name.localeCompare(b.name)),
  };
}
