import "dotenv/config";
import mysql from "mysql2/promise";
import { getDatabaseUrl } from "../lib/env";
import { createFirstAdmin } from "./first-admin";

function readArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1) {
    return undefined;
  }
  return process.argv[index + 1];
}

async function main() {
  const email = readArg("--email") || process.env.ADMIN_EMAIL;
  const name = readArg("--name") || process.env.ADMIN_NAME || "Admin";
  const password = readArg("--password") || process.env.ADMIN_INITIAL_PASSWORD;

  if (!email || !password) {
    throw new Error(
      "Usage: npm run admin:create -- --email admin@example.com --name \"Site Admin\" --password \"...\"",
    );
  }

  const pool = mysql.createPool({
    uri: getDatabaseUrl(),
    timezone: "Z",
    connectionLimit: 2,
  });
  try {
    const result = await createFirstAdmin(
      pool,
      { email, name, password },
      { refuseIfExists: true },
    );
    if (result.status === "created") {
      console.log(`Created first admin ${result.email}. Password change is required at first login.`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
