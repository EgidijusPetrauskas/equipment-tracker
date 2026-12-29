import "dotenv/config";
import { symmetricDecrypt } from "better-auth/crypto";
import { createOTP } from "@better-auth/utils/otp";
import mysql from "mysql2/promise";
import { getBetterAuthSecret, getDatabaseUrl } from "../src/lib/env";

function readArg(flag: string): string | undefined {
  const index = process.argv.indexOf(flag);
  if (index === -1) {
    return undefined;
  }
  return process.argv[index + 1];
}

async function main() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("auth:totp is for local use only.");
  }
  const email = (readArg("--email") || "admin@example.local").trim().toLowerCase();
  const pool = mysql.createPool({
    uri: getDatabaseUrl(),
    timezone: "Z",
    connectionLimit: 1,
  });
  try {
    const [rows] = await pool.query<mysql.RowDataPacket[]>(
      `select tf.secret as secret
       from two_factor tf
       inner join \`user\` u on u.id = tf.user_id
       where u.email = ?
       limit 1`,
      [email],
    );
    const secretRow = rows[0];
    if (!secretRow) {
      throw new Error(`No authenticator secret found for ${email}.`);
    }
    const secret = await symmetricDecrypt({
      key: getBetterAuthSecret(),
      data: String(secretRow.secret),
    });
    const code = await createOTP(secret).totp();
    console.log(code);
  } finally {
    await pool.end();
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});
