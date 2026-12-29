import { betterAuth } from "better-auth";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { admin, twoFactor } from "better-auth/plugins";
import { db } from "@/db";
import { schema } from "@/db/schema";
import { getBetterAuthSecret, getBetterAuthUrl } from "@/lib/env";

export const auth = betterAuth({
  secret: getBetterAuthSecret(),
  baseURL: getBetterAuthUrl(),
  database: drizzleAdapter(db, {
    provider: "mysql",
    schema,
    transaction: true,
  }),
  emailAndPassword: {
    enabled: true,
    disableSignUp: true,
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
  },
  plugins: [
    admin({
      defaultRole: "manager",
      adminRoles: ["admin"],
    }),
    twoFactor(),
  ],
});
