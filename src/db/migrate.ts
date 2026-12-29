import "dotenv/config";
import { drizzle } from "drizzle-orm/mysql2";
import { migrate } from "drizzle-orm/mysql2/migrator";
import mysql from "mysql2/promise";
import path from "node:path";
import { getDatabaseUrl } from "../lib/env";

async function main() {
  const connection = await mysql.createConnection({
    uri: getDatabaseUrl(),
    timezone: "Z",
    multipleStatements: true,
  });
  try {
    const db = drizzle({ client: connection });
    await migrate(db, {
      migrationsFolder: path.join(process.cwd(), "drizzle"),
    });
    console.log("Migrations applied.");
  } finally {
    await connection.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
