import { hashPassword } from "better-auth/crypto";
import type { Pool, ResultSetHeader, RowDataPacket } from "mysql2/promise";

export type FirstAdminInput = {
  email: string;
  name: string;
  password: string;
};

export type FirstAdminResult =
  | { status: "created"; userId: string; email: string }
  | { status: "exists" };

function newId() {
  return crypto.randomUUID();
}

export async function adminExists(pool: Pool): Promise<boolean> {
  const [rows] = await pool.query<RowDataPacket[]>(
    "select id from `user` where role = 'admin' limit 1",
  );
  return rows.length > 0;
}

export async function createFirstAdmin(
  pool: Pool,
  input: FirstAdminInput,
  options: { refuseIfExists: boolean },
): Promise<FirstAdminResult> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();
  const password = input.password;

  if (!email || !name || !password) {
    throw new Error("Email, name and password are required.");
  }
  if (password.length < 8) {
    throw new Error("Password must be at least 8 characters.");
  }

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const [existing] = await connection.query<RowDataPacket[]>(
      "select id from `user` where role = 'admin' limit 1 for update",
    );
    if (existing.length > 0) {
      await connection.rollback();
      if (options.refuseIfExists) {
        throw new Error("An admin already exists. The first-admin command will not run again.");
      }
      return { status: "exists" };
    }

    const now = new Date();
    const userId = newId();
    const passwordHash = await hashPassword(password);

    await connection.query<ResultSetHeader>(
      `insert into \`user\`
        (id, name, email, email_verified, created_at, updated_at, role, banned, two_factor_enabled, must_change_password)
       values (?, ?, ?, 1, ?, ?, 'admin', 0, 0, 1)`,
      [userId, name, email, now, now],
    );
    await connection.query<ResultSetHeader>(
      `insert into account
        (id, account_id, provider_id, user_id, password, created_at, updated_at)
       values (?, ?, 'credential', ?, ?, ?, ?)`,
      [newId(), userId, userId, passwordHash, now, now],
    );
    await connection.query<ResultSetHeader>(
      `insert into activity_log
        (id, actor_user_id, action, entity_type, entity_id, details, created_at)
       values (?, ?, 'admin.create', 'user', ?, ?, ?)`,
      [
        newId(),
        userId,
        userId,
        JSON.stringify({ email, source: "first-admin" }),
        now,
      ],
    );
    await connection.commit();
    return { status: "created", userId, email };
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
}

export async function findUserByEmail(pool: Pool, email: string) {
  const [rows] = await pool.query<RowDataPacket[]>(
    "select id, email, role, must_change_password as mustChangePassword from `user` where email = ? limit 1",
    [email.trim().toLowerCase()],
  );
  return rows[0] ?? null;
}
