export const DEFAULT_APP_TIMEZONE = "Europe/Vilnius";

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is not set`);
  }
  return value;
}

export function getDatabaseUrl(): string {
  return requiredEnv("DATABASE_URL");
}

export function getAppTimezone(): string {
  return process.env.APP_TIMEZONE || DEFAULT_APP_TIMEZONE;
}

export function getBetterAuthSecret(): string {
  return requiredEnv("BETTER_AUTH_SECRET");
}

export function getBetterAuthUrl(): string {
  const raw = requiredEnv("BETTER_AUTH_URL");
  try {
    new URL(raw);
  } catch {
    throw new Error("BETTER_AUTH_URL is not a valid URL");
  }
  return raw;
}
