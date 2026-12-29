import "dotenv/config";
import { getDatabaseUrl } from "../lib/env";
import { migrateDatabase } from "./migrate-database";

migrateDatabase(getDatabaseUrl()).catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
