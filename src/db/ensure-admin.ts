import "dotenv/config";
import mysql from "mysql2/promise";
import { getDatabaseUrl } from "../lib/env";
import { recoverAdminTwoFactor } from "./admin-recovery";
import { createFirstAdmin } from "./first-admin";

async function main() {
  const email = process.env.ADMIN_EMAIL?.trim();
  const password = process.env.ADMIN_INITIAL_PASSWORD;
  const name = process.env.ADMIN_NAME?.trim() || "Admin";

  const pool = mysql.createPool({
    uri: getDatabaseUrl(),
    timezone: "Z",
    connectionLimit: 2,
  });
  try {
    if (!email || !password) {
      console.log("ADMIN_EMAIL or ADMIN_INITIAL_PASSWORD is not set. Skipping first admin.");
    } else {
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
    }

    const recovery = await recoverAdminTwoFactor(pool, {
      email: process.env.ADMIN_2FA_RESET_EMAIL,
      secret: process.env.ADMIN_2FA_RESET_SECRET,
    });
    if (recovery.status === "reset") {
      console.log(
        `Reset authenticator login for ${recovery.email}. Remove ADMIN_2FA_RESET_EMAIL and ADMIN_2FA_RESET_SECRET after this deploy.`,
      );
    } else if (recovery.status === "already-used") {
      console.log("Admin authenticator recovery secret was already used. Leaving two-factor unchanged.");
    } else if (recovery.status === "not-admin") {
      console.log("ADMIN_2FA_RESET_EMAIL is not an admin. Leaving two-factor unchanged.");
    }
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
