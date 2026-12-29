import "dotenv/config";
import mysql from "mysql2/promise";
import { createInterface } from "node:readline/promises";
import { getDatabaseUrl } from "../lib/env";
import { migrateDatabase } from "./migrate-database";

const LOCAL_HOSTS = new Set(["127.0.0.1", "localhost", "[::1]"]);
const CONFIRM_FLAG = "--confirm=";

async function confirmedName(databaseName: string): Promise<string> {
  const flag = process.argv.find((value) => value.startsWith(CONFIRM_FLAG));
  if (flag) return flag.slice(CONFIRM_FLAG.length);
  if (!process.stdin.isTTY) return "";
  const prompt = createInterface({ input: process.stdin, output: process.stdout });
  try {
    return await prompt.question(
      `This deletes everything in the local database "${databaseName}", including users.\n` +
        `Type ${databaseName} to continue: `,
    );
  } finally {
    prompt.close();
  }
}

async function dropAllTables(uri: string) {
  const connection = await mysql.createConnection({ uri, timezone: "Z" });
  try {
    await connection.query("set foreign_key_checks = 0");
    const [tables] = await connection.query<mysql.RowDataPacket[]>("show tables");
    for (const row of tables) {
      await connection.query("drop table if exists ??", [Object.values(row)[0]]);
    }
  } finally {
    await connection.end();
  }
}

async function main() {
  const uri = getDatabaseUrl();
  const target = new URL(uri);
  const databaseName = decodeURIComponent(target.pathname.replace(/^\//, ""));

  // A hosted database is often on localhost too, so the typed name is the real safeguard.
  if (process.env.NODE_ENV === "production" || !LOCAL_HOSTS.has(target.hostname)) {
    throw new Error("db:reset only works on a local database. Nothing was deleted.");
  }
  if ((await confirmedName(databaseName)).trim() !== databaseName) {
    throw new Error("The name did not match. Nothing was deleted.");
  }

  await dropAllTables(uri);
  await migrateDatabase(uri);
  console.log("The local database is empty. Load the sample data with: npm run db:seed");
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
