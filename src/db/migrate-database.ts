import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import path from "node:path";
import { checkBeforeUpgrade } from "./upgrade-check";

export async function migrateDatabase(uri: string): Promise<void> {
  const connection = await mysql.createConnection({
    uri,
    timezone: "Z",
    multipleStatements: true,
  });
  try {
    const notes = await checkBeforeUpgrade(connection);
    await migrate(drizzle({ client: connection }), {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
    for (const note of notes) console.log(note);
    console.log("Migrations applied.");
  } finally {
    await connection.end();
  }
}
