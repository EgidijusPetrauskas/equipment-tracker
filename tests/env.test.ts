import { spawnSync } from "node:child_process";
import path from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import {
  getBetterAuthSecret,
  getBetterAuthUrl,
  getDatabaseUrl,
} from "@/lib/env";

const ORIGINAL = {
  DATABASE_URL: process.env.DATABASE_URL,
  BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET,
  BETTER_AUTH_URL: process.env.BETTER_AUTH_URL,
};

afterEach(() => {
  for (const [name, value] of Object.entries(ORIGINAL)) {
    if (value === undefined) {
      delete process.env[name];
    } else {
      process.env[name] = value;
    }
  }
});

describe("required environment", () => {
  it("refuses a missing BETTER_AUTH_URL instead of using localhost", () => {
    delete process.env.BETTER_AUTH_URL;
    expect(() => getBetterAuthUrl()).toThrow("BETTER_AUTH_URL is not set");
  });

  it("refuses a missing BETTER_AUTH_SECRET", () => {
    delete process.env.BETTER_AUTH_SECRET;
    expect(() => getBetterAuthSecret()).toThrow("BETTER_AUTH_SECRET is not set");
  });

  it("refuses a missing DATABASE_URL", () => {
    delete process.env.DATABASE_URL;
    expect(() => getDatabaseUrl()).toThrow("DATABASE_URL is not set");
  });

  it("stops the production env check when a required value is missing", () => {
    const result = spawnSync(
      process.execPath,
      [path.join(process.cwd(), "scripts/require-env.mjs"), "--database", "--auth"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          DATABASE_URL: "",
          BETTER_AUTH_SECRET: "",
          BETTER_AUTH_URL: "",
        },
      },
    );
    expect(result.status).toBe(1);
    expect(result.stderr).toContain("DATABASE_URL");
    expect(result.stderr).toContain("BETTER_AUTH_SECRET");
    expect(result.stderr).toContain("BETTER_AUTH_URL");
    expect(result.stderr).not.toContain("127.0.0.1:43147");
  });

  it("lets the app-only env check run without a database URL", () => {
    const result = spawnSync(
      process.execPath,
      [path.join(process.cwd(), "scripts/require-env.mjs"), "--auth"],
      {
        encoding: "utf8",
        env: {
          ...process.env,
          DATABASE_URL: "",
          BETTER_AUTH_SECRET: "test-secret-test-secret-test-secret-12",
          BETTER_AUTH_URL: "http://127.0.0.1:43147",
        },
      },
    );
    expect(result.status).toBe(0);
  });
});
