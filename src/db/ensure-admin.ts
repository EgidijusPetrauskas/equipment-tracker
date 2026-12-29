import "dotenv/config";
import mysql from "mysql2/promise";
import { getDatabaseUrl } from "../lib/env";
import { createFirstAdmin } from "./first-admin";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_INITIAL_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "Admin";

  if (!email || !password) {
    console.log("ADMIN_EMAIL or ADMIN_INITIAL_PASSWORD is not set. Skipping first admin.");
    return;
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
      { refuseIfExists: false },
    );
    if (result.status === "created") {
      console.log(`Created first admin ${result.email}. Password change is required at first login.`);
    } else {
      console.log("An admin already exists. Leaving the existing admin unchanged.");
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
