import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { nextCookies } from "better-auth/next-js";
import { admin, twoFactor } from "better-auth/plugins";
import { eq } from "drizzle-orm";
import { db } from "@/db";
import { schema, user } from "@/db/schema";
import { getBetterAuthSecret, getBetterAuthUrl } from "@/lib/env";

const GATED_PREFIXES = [
  "/admin",
  "/update-user",
  "/change-email",
  "/delete-user",
];

function pathNeedsReadyUser(path: string | undefined): boolean {
  if (!path) {
    return false;
  }
  if (path === "/change-password") {
    return false;
  }
  if (path.startsWith("/two-factor")) {
    return false;
  }
  if (path.startsWith("/sign-in") || path === "/sign-out" || path === "/get-session") {
    return false;
  }
  return GATED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`))
    || path.startsWith("/two-factor/disable");
}

export const auth = betterAuth({
  secret: getBetterAuthSecret(),
  baseURL: getBetterAuthUrl(),
  trustedOrigins: [getBetterAuthUrl()],
  database: drizzleAdapter(db, {
    provider: "mysql",
    schema,
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
    minPasswordLength: 8,
  },
  user: {
    additionalFields: {
      mustChangePassword: {
        type: "boolean",
        defaultValue: false,
        input: false,
      },
    },
  },
  rateLimit: {
    enabled: true,
    storage: "database",
    modelName: "rateLimit",
    customRules: {
      "/sign-in/email": { window: 900, max: 20 },
      "/two-factor/verify-totp": { window: 900, max: 20 },
      "/two-factor/verify-backup-code": { window: 900, max: 20 },
    },
  },
  advanced: {
    ipAddress: {
      ipAddressHeaders: ["x-real-ip", "x-forwarded-for"],
    },
  },
  disabledPaths: ["/sign-up/email", "/sign-up"],
  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      const requestHeaders = ctx.request?.headers;
      const session = requestHeaders
        ? await auth.api.getSession({ headers: requestHeaders })
        : ctx.context.session;
      const sessionUser = session?.user as { id?: string } | undefined;

      if (ctx.path === "/two-factor/disable" && sessionUser?.id) {
        const [disableRow] = await db
          .select({ role: user.role })
          .from(user)
          .where(eq(user.id, sessionUser.id))
          .limit(1);
        if (disableRow?.role === "admin") {
          throw APIError.fromStatus("FORBIDDEN", {
            code: "ADMIN_TWO_FACTOR_REQUIRED",
            message: "Admins cannot turn off authenticator-app login.",
          });
        }
      }

      if (!pathNeedsReadyUser(ctx.path)) {
        return;
      }

      if (!sessionUser?.id) {
        return;
      }

      const [row] = await db
        .select({
          role: user.role,
          banned: user.banned,
          twoFactorEnabled: user.twoFactorEnabled,
          mustChangePassword: user.mustChangePassword,
        })
        .from(user)
        .where(eq(user.id, sessionUser.id))
        .limit(1);

      if (!row || row.banned) {
        throw APIError.fromStatus("FORBIDDEN", {
          code: "ACCOUNT_DISABLED",
          message: "This account is disabled.",
        });
      }
      if (row.mustChangePassword) {
        throw APIError.fromStatus("FORBIDDEN", {
          code: "PASSWORD_CHANGE_REQUIRED",
          message: "Change the temporary password before continuing.",
        });
      }
      if (row.role === "admin" && !row.twoFactorEnabled) {
        throw APIError.fromStatus("FORBIDDEN", {
          code: "TWO_FACTOR_SETUP_REQUIRED",
          message: "Admins must set up an authenticator app first.",
        });
      }
    }),
    after: createAuthMiddleware(async (ctx) => {
      if (ctx.path !== "/change-password") {
        return;
      }
      const sessionUser = ctx.context.session?.user as { id?: string } | undefined;
      if (!sessionUser?.id) {
        return;
      }
      await db
        .update(user)
        .set({ mustChangePassword: false, updatedAt: new Date() })
        .where(eq(user.id, sessionUser.id));
    }),
  },
  plugins: [
    admin({
      defaultRole: "manager",
      adminRoles: ["admin"],
    }),
    twoFactor({
      issuer: "Equipment Tracker",
      accountLockout: {
        enabled: true,
        // Our own account limit stops attempts first, with a 5 minute wait.
        // Keep this backup lock above that threshold and no longer than that wait.
        maxFailedAttempts: 30,
        durationSeconds: 300,
      },
    }),
    nextCookies(),
  ],
});
