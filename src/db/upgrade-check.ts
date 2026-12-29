import type mysql from "mysql2/promise";
import { dictionaries, type Dictionary } from "../i18n/dictionaries";
import { fill } from "../i18n/text";

type AmountItem = {
  inventoryNumber: string;
  name: string;
  unit: string;
  received: number;
};

const LISTED_ITEMS = 10;

async function hasColumn(
  connection: mysql.Connection,
  table: string,
  column: string,
): Promise<boolean> {
  const [rows] = await connection.query<mysql.RowDataPacket[]>(
    `select 1 from information_schema.columns
     where table_schema = database() and table_name = ? and column_name = ? limit 1`,
    [table, column],
  );
  return rows.length > 0;
}

function toAmountItem(row: mysql.RowDataPacket): AmountItem {
  return {
    inventoryNumber: String(row.inventoryNumber),
    name: String(row.name),
    unit: String(row.unit),
    received: Number(row.received),
  };
}

/** Nobody is signed in when the database is updated, so both languages are shown. */
const DICTIONARIES = [dictionaries.lt, dictionaries.en];

function amountsStopText(t: Dictionary["upgrade"], found: AmountItem[]): string {
  const listed = found
    .slice(0, LISTED_ITEMS)
    .map(({ inventoryNumber, ...item }) => fill(t.amountsItem, { ...item, number: inventoryNumber }));
  if (found.length > LISTED_ITEMS) {
    listed.push(fill(t.amountsMore, { more: found.length - LISTED_ITEMS }));
  }
  return [
    t.amountsStopped,
    "",
    t.amountsReason,
    ...listed.map((line) => `  ${line}`),
    "",
    t.amountsLost,
    "",
    t.amountsLocal,
    "  npm run db:reset",
    "",
    t.amountsReal,
  ].join("\n");
}

/** The upgrade was refused before anything changed. */
export class UpgradeError extends Error {
  readonly code = "amounts_would_be_lost";

  constructor(found: AmountItem[]) {
    super(DICTIONARIES.map((t) => amountsStopText(t.upgrade, found)).join("\n\n---\n\n"));
    this.name = "UpgradeError";
  }
}

/**
 * MariaDB and MySQL cannot undo a table change, so this runs before the first statement.
 * It stops when dropping amounts would lose something, and names units that go away.
 */
export async function checkBeforeUpgrade(
  connection: mysql.Connection,
): Promise<string[]> {
  if (
    !(await hasColumn(connection, "movements", "quantity")) ||
    !(await hasColumn(connection, "items", "kind"))
  ) {
    return [];
  }

  const [amountRows] = await connection.query<mysql.RowDataPacket[]>(
    `select i.inventory_number as inventoryNumber, i.name as name, i.unit as unit,
            sum(case when m.type = 'receive' then m.quantity else 0 end) as received
     from items i
     inner join movements m on m.item_id = i.id
     group by i.id, i.kind, i.inventory_number, i.name, i.unit
     having max(m.quantity) > 1
         or (i.kind = 'quantity' and sum(case when m.type = 'receive' then 1 else 0 end) > 1)
     order by i.inventory_number`,
  );
  if (amountRows.length > 0) {
    throw new UpgradeError(amountRows.map(toAmountItem));
  }

  const [unitRows] = await connection.query<mysql.RowDataPacket[]>(
    `select inventory_number as inventoryNumber, name, unit, 1 as received
     from items where unit <> 'pcs' order by inventory_number`,
  );
  return unitRows
    .map(toAmountItem)
    .flatMap(({ inventoryNumber, name, unit }) =>
      DICTIONARIES.map((t) => fill(t.upgrade.unitRemoved, { number: inventoryNumber, name, unit })),
    );
}
