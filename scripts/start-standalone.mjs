import { config } from "dotenv";
import { cpSync, existsSync } from "node:fs";
import { spawn } from "node:child_process";
import path from "node:path";

const root = process.cwd();
config({ path: path.join(root, ".env") });

const missing = ["DATABASE_URL", "BETTER_AUTH_SECRET", "BETTER_AUTH_URL"].filter(
  (name) => !process.env[name]?.trim(),
);
if (missing.length > 0) {
  const label = missing.length === 1 ? "variable" : "variables";
  console.error(`Missing required environment ${label}: ${missing.join(", ")}`);
  process.exit(1);
}

try {
  new URL(process.env.BETTER_AUTH_URL);
} catch {
  console.error("BETTER_AUTH_URL is not a valid URL");
  process.exit(1);
}

const standalone = path.join(root, ".next", "standalone");
const server = path.join(standalone, "server.js");

if (!existsSync(server)) {
  console.error("Standalone server not found. Run npm run build:app first.");
  process.exit(1);
}

if (existsSync(path.join(root, "public"))) {
  cpSync(path.join(root, "public"), path.join(standalone, "public"), {
    recursive: true,
  });
}
cpSync(path.join(root, ".next", "static"), path.join(standalone, ".next", "static"), {
  recursive: true,
});

const child = spawn(process.execPath, [server], {
  cwd: standalone,
  stdio: "inherit",
  env: {
    ...process.env,
    NODE_ENV: "production",
    PORT: process.env.PORT || "43147",
    HOSTNAME: process.env.HOSTNAME || "127.0.0.1",
  },
});

child.on("exit", (code) => {
  process.exit(code ?? 1);
});
