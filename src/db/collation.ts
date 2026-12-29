import { sql, type SQLWrapper } from "drizzle-orm";

/** MariaDB and MySQL collation that sorts č after c, š after s and ž after z. */
export const LITHUANIAN_COLLATION = "utf8mb4_lithuanian_ci";

export function inLithuanianOrder(column: SQLWrapper) {
  return sql`${column} collate ${sql.raw(LITHUANIAN_COLLATION)}`;
}
