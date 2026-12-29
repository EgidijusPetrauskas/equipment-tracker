import { sql } from "drizzle-orm";
import type { Database } from "./index";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Lock one item row for the current transaction.
 * Use plain FOR UPDATE so the same SQL works on MariaDB and MySQL 8.
 */
export async function lockItemForUpdate(
  tx: Transaction,
  itemId: string,
): Promise<void> {
  await tx.execute(sql`select id from items where id = ${itemId} for update`);
}
