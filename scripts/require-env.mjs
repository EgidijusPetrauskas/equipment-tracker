import { config } from "dotenv";
import path from "node:path";

config({ path: path.join(process.cwd(), ".env") });

const args = new Set(process.argv.slice(2));
const required = [];

if (args.has("--database") || args.size === 0) {
  required.push("DATABASE_URL");
}
if (args.has("--auth") || args.size === 0) {
  required.push("BETTER_AUTH_SECRET", "BETTER_AUTH_URL");
}

const missing = required.filter((name) => !process.env[name]?.trim());
if (missing.length > 0) {
  const label = missing.length === 1 ? "variable" : "variables";
  console.error(`Missing required environment ${label}: ${missing.join(", ")}`);
  process.exit(1);
}

if (required.includes("BETTER_AUTH_URL")) {
  try {
    new URL(process.env.BETTER_AUTH_URL);
  } catch {
    console.error("BETTER_AUTH_URL is not a valid URL");
    process.exit(1);
  }
}
