import { hashPassword } from "better-auth/crypto";
import { and, eq, sql } from "drizzle-orm";
import { db } from "@/db";
import { account, session, user } from "@/db/schema";
import { logActivity } from "@/lib/activity";
import { AuthError } from "@/lib/auth-errors";
import { requirePermission } from "@/lib/session";
import { isAppRole, type AppRole } from "@/lib/roles";

const MIN_PASSWORD_LENGTH = 8;

export type ManagedUser = {
  id: string;
  name: string;
  email: string;
  role: AppRole;
  banned: boolean;
  mustChangePassword: boolean;
  twoFactorEnabled: boolean;
};

function assertPassword(password: string) {
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(
      "FORBIDDEN",
      `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`,
    );
  }
}

async function countActiveAdmins(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
): Promise<number> {
  const rows = await tx
    .select({ id: user.id })
    .from(user)
    .where(and(eq(user.role, "admin"), eq(user.banned, false)))
    .for("update");
  return rows.length;
}

async function loadManagedUser(userId: string): Promise<ManagedUser> {
  const [row] = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      mustChangePassword: user.mustChangePassword,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(user)
    .where(eq(user.id, userId))
    .limit(1);
  if (!row || !isAppRole(row.role)) {
    throw new AuthError("FORBIDDEN", "User not found.");
  }
  return {
    id: row.id,
    name: row.name,
    email: row.email,
    role: row.role,
    banned: Boolean(row.banned),
    mustChangePassword: Boolean(row.mustChangePassword),
    twoFactorEnabled: Boolean(row.twoFactorEnabled),
  };
}

export async function createUserWithTemporaryPassword(input: {
  name: string;
  email: string;
  role: AppRole;
  temporaryPassword: string;
}): Promise<ManagedUser> {
  const actor = await requirePermission("users.manage");
  const name = input.name.trim();
  const email = input.email.trim().toLowerCase();
  if (!name || !email) {
    throw new AuthError("FORBIDDEN", "Name and email are required.");
  }
  if (!isAppRole(input.role)) {
    throw new AuthError("FORBIDDEN", "Unknown role.");
  }
  assertPassword(input.temporaryPassword);

  const userId = crypto.randomUUID();
  const now = new Date();
  const passwordHash = await hashPassword(input.temporaryPassword);

  await db.transaction(async (tx) => {
    const [existing] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.email, email))
      .limit(1);
    if (existing) {
      throw new AuthError("FORBIDDEN", "A user with that email already exists.");
    }

    await tx.insert(user).values({
      id: userId,
      name,
      email,
      emailVerified: true,
      createdAt: now,
      updatedAt: now,
      role: input.role,
      banned: false,
      twoFactorEnabled: false,
      mustChangePassword: true,
    });
    await tx.insert(account).values({
      id: crypto.randomUUID(),
      accountId: userId,
      providerId: "credential",
      userId,
      password: passwordHash,
      createdAt: now,
      updatedAt: now,
    });
    await logActivity(tx, {
      actorUserId: actor.id,
      action: "user.create",
      entityType: "user",
      entityId: userId,
      details: { email, role: input.role },
    });
  });

  return loadManagedUser(userId);
}

export async function changeUserRole(input: {
  userId: string;
  role: AppRole;
}): Promise<ManagedUser> {
  const actor = await requirePermission("users.manage");
  if (!isAppRole(input.role)) {
    throw new AuthError("FORBIDDEN", "Unknown role.");
  }

  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({
        id: user.id,
        role: user.role,
        banned: user.banned,
      })
      .from(user)
      .where(eq(user.id, input.userId))
      .limit(1)
      .for("update");
    if (!target) {
      throw new AuthError("FORBIDDEN", "User not found.");
    }
    if (target.role === "admin" && input.role !== "admin" && !target.banned) {
      const activeAdmins = await countActiveAdmins(tx);
      if (activeAdmins <= 1) {
        throw new AuthError(
          "FORBIDDEN",
          "The last active admin cannot be removed.",
        );
      }
    }
    await tx
      .update(user)
      .set({ role: input.role, updatedAt: new Date() })
      .where(eq(user.id, input.userId));
    await logActivity(tx, {
      actorUserId: actor.id,
      action: "user.role",
      entityType: "user",
      entityId: input.userId,
      details: { from: target.role, to: input.role },
    });
  });

  return loadManagedUser(input.userId);
}

export async function disableUser(input: {
  userId: string;
  reason?: string;
}): Promise<ManagedUser> {
  const actor = await requirePermission("users.manage");

  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({
        id: user.id,
        role: user.role,
        banned: user.banned,
      })
      .from(user)
      .where(eq(user.id, input.userId))
      .limit(1)
      .for("update");
    if (!target) {
      throw new AuthError("FORBIDDEN", "User not found.");
    }
    if (target.role === "admin" && !target.banned) {
      const activeAdmins = await countActiveAdmins(tx);
      if (activeAdmins <= 1) {
        throw new AuthError(
          "FORBIDDEN",
          "The last active admin cannot be disabled.",
        );
      }
    }
    await tx
      .update(user)
      .set({
        banned: true,
        banReason: input.reason?.trim() || "Access disabled",
        updatedAt: new Date(),
      })
      .where(eq(user.id, input.userId));
    await tx.delete(session).where(eq(session.userId, input.userId));
    await logActivity(tx, {
      actorUserId: actor.id,
      action: "user.disable",
      entityType: "user",
      entityId: input.userId,
      details: { reason: input.reason ?? null },
    });
  });

  return loadManagedUser(input.userId);
}

export async function enableUser(input: { userId: string }): Promise<ManagedUser> {
  const actor = await requirePermission("users.manage");

  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .limit(1);
    if (!target) {
      throw new AuthError("FORBIDDEN", "User not found.");
    }
    await tx
      .update(user)
      .set({
        banned: false,
        banReason: null,
        banExpires: null,
        updatedAt: new Date(),
      })
      .where(eq(user.id, input.userId));
    await logActivity(tx, {
      actorUserId: actor.id,
      action: "user.enable",
      entityType: "user",
      entityId: input.userId,
    });
  });

  return loadManagedUser(input.userId);
}

export async function resetUserPassword(input: {
  userId: string;
  temporaryPassword: string;
}): Promise<ManagedUser> {
  const actor = await requirePermission("users.manage");
  assertPassword(input.temporaryPassword);
  const passwordHash = await hashPassword(input.temporaryPassword);
  const now = new Date();

  await db.transaction(async (tx) => {
    const [target] = await tx
      .select({ id: user.id })
      .from(user)
      .where(eq(user.id, input.userId))
      .limit(1);
    if (!target) {
      throw new AuthError("FORBIDDEN", "User not found.");
    }
    await tx
      .update(account)
      .set({ password: passwordHash, updatedAt: now })
      .where(
        and(eq(account.userId, input.userId), eq(account.providerId, "credential")),
      );
    await tx
      .update(user)
      .set({ mustChangePassword: true, updatedAt: now })
      .where(eq(user.id, input.userId));
    await tx.delete(session).where(eq(session.userId, input.userId));
    await logActivity(tx, {
      actorUserId: actor.id,
      action: "user.reset_password",
      entityType: "user",
      entityId: input.userId,
    });
  });

  return loadManagedUser(input.userId);
}

export async function listUsers(): Promise<ManagedUser[]> {
  await requirePermission("users.manage");
  const rows = await db
    .select({
      id: user.id,
      name: user.name,
      email: user.email,
      role: user.role,
      banned: user.banned,
      mustChangePassword: user.mustChangePassword,
      twoFactorEnabled: user.twoFactorEnabled,
    })
    .from(user)
    .orderBy(sql`${user.name} asc`);
  return rows
    .filter((row) => isAppRole(row.role))
    .map((row) => ({
      id: row.id,
      name: row.name,
      email: row.email,
      role: row.role as AppRole,
      banned: Boolean(row.banned),
      mustChangePassword: Boolean(row.mustChangePassword),
      twoFactorEnabled: Boolean(row.twoFactorEnabled),
    }));
}
