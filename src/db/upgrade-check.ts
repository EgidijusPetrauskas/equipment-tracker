import type mysql from "mysql2/promise";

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

export function amountsStopMessage(found: AmountItem[]): string {
  const listed = found
    .slice(0, LISTED_ITEMS)
    .map((item) => `  ${item.inventoryNumber}  ${item.name}  (${item.received} ${item.unit} received)`);
  if (found.length > LISTED_ITEMS) {
    listed.push(`  and ${found.length - LISTED_ITEMS} more`);
  }
  return [
    "The database was not updated. Nothing was changed or deleted.",
    "",
    "In this version every item is one single thing, but this database has items stored as an amount:",
    ...listed,
    "",
    "Updating would lose those amounts, so the update stopped.",
    "",
    "If this is a local copy with sample data, delete it and start again:",
    "  npm run db:reset",
    "",
    "If this is real company data, do not reset it. Keep using the previous version, and ask the",
    "developer to split each amount into single items first.",
  ].join("\n");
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
    throw new Error(amountsStopMessage(amountRows.map(toAmountItem)));
  }

  const [unitRows] = await connection.query<mysql.RowDataPacket[]>(
    `select inventory_number as inventoryNumber, name, unit, 1 as received
     from items where unit <> 'pcs' order by inventory_number`,
  );
  return unitRows
    .map(toAmountItem)
    .map(
      (item) =>
        `${item.inventoryNumber} ${item.name} is now one single item. Its unit "${item.unit}" is no longer stored.`,
    );
}
