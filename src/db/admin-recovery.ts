import { createHash } from "node:crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";

export type AdminRecoveryResult =
  | { status: "skipped" }
  | { status: "reset"; email: string }
  | { status: "already-used" }
  | { status: "not-admin" };

function hashSecret(secret: string) {
  return createHash("sha256").update(secret).digest("hex");
}

/**
 * One-time authenticator reset for the only admin, driven by hosting env vars.
 * The same secret cannot be reused on a later deploy.
 */
export async function recoverAdminTwoFactor(
  pool: Pool,
  input: { email?: string; secret?: string },
): Promise<AdminRecoveryResult> {
  const email = input.email?.trim().toLowerCase();
  const secret = input.secret?.trim();
  if (!email || !secret) {
    return { status: "skipped" };
  }
  if (secret.length < 16) {
    throw new Error("ADMIN_2FA_RESET_SECRET must be at least 16 characters.");
  }

  const secretHash = hashSecret(secret);
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [used] = await connection.query<RowDataPacket[]>(
      "select id from verification where identifier = ? and value = ? limit 1 for update",
      ["admin-2fa-reset", secretHash],
    );
    if (used.length > 0) {
      await connection.rollback();
      return { status: "already-used" };
    }

    const [users] = await connection.query<RowDataPacket[]>(
      "select id, email, role from `user` where email = ? limit 1 for update",
      [email],
    );
    const target = users[0];
    if (!target || target.role !== "admin") {
      await connection.rollback();
      return { status: "not-admin" };
    }

    const now = new Date();
    await connection.query("delete from two_factor where user_id = ?", [target.id]);
    await connection.query(
      "update `user` set two_factor_enabled = 0, updated_at = ? where id = ?",
      [now, target.id],
    );
    await connection.query("delete from session where user_id = ?", [target.id]);
    await connection.query<ResultSetHeader>(
      `insert into verification (id, identifier, value, expires_at, created_at, updated_at)
       values (?, 'admin-2fa-reset', ?, ?, ?, ?)`,
      [
        crypto.randomUUID(),
        secretHash,
        new Date("2099-01-01T00:00:00.000Z"),
        now,
        now,
      ],
    );
    await connection.query<ResultSetHeader>(
      `insert into activity_log
        (id, actor_user_id, action, entity_type, entity_id, details, created_at)
       values (?, ?, 'admin.2fa_recovery', 'user', ?, ?, ?)`,
      [
        crypto.randomUUID(),
        target.id,
        target.id,
        JSON.stringify({ email, source: "hosting-env" }),
        now,
      ],
    );
    await connection.commit();
    return { status: "reset", email };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}
