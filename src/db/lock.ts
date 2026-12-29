import { sql } from "drizzle-orm";
import type { Subject } from "@/lib/subjects";
import type { Database } from "./index";

export type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

/**
 * Lock the item or employee being moved for the current transaction.
 * Use plain FOR UPDATE so the same SQL works on MariaDB and MySQL 8.
 *
 * Lock order is always subject, then the employee who gets the item, then the location.
 */
export async function lockSubjectForUpdate(
  tx: Transaction,
  subject: Subject,
  subjectId: string,
): Promise<void> {
  if (subject === "equipment") {
    await tx.execute(sql`select id from items where id = ${subjectId} for update`);
  } else {
    await tx.execute(sql`select id from employees where id = ${subjectId} for update`);
  }
}

export type LockedRow = { name: string; archived: boolean; kind?: "warehouse" | "site" };

/**
 * Read an employee or location in its latest state and keep it from being archived
 * until this movement is saved. A plain read could still see it as active.
 */
export async function shareEmployee(
  tx: Transaction,
  employeeId: string,
): Promise<LockedRow | null> {
  return firstRow(
    await tx.execute(
      sql`select name, archived from employees where id = ${employeeId} lock in share mode`,
    ),
  );
}

export async function shareLocation(
  tx: Transaction,
  locationId: string,
): Promise<LockedRow | null> {
  return firstRow(
    await tx.execute(
      sql`select name, archived, kind from locations where id = ${locationId} lock in share mode`,
    ),
  );
}

export async function lockLocationForUpdate(
  tx: Transaction,
  locationId: string,
): Promise<void> {
  await tx.execute(sql`select id from locations where id = ${locationId} for update`);
}

function firstRow(result: unknown): LockedRow | null {
  const rows = (result as [Array<Record<string, unknown>>])[0];
  const row = rows[0];
  if (!row) return null;
  return {
    name: String(row.name),
    archived: Boolean(row.archived),
    kind: row.kind as LockedRow["kind"],
  };
}
