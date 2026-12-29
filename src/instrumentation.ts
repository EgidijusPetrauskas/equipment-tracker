export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") {
    return;
  }
  // `next build` may load instrumentation. The app-only build must still work
  // without a database. A running production server must have every required value.
  if (process.env.NEXT_PHASE === "phase-production-build") {
    return;
  }
  if (process.env.NODE_ENV !== "production") {
    return;
  }

  try {
    const { getBetterAuthSecret, getBetterAuthUrl, getDatabaseUrl } = await import(
      "./lib/env"
    );
    getDatabaseUrl();
    getBetterAuthSecret();
    getBetterAuthUrl();
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    console.error(message);
    process.exit(1);
  }
}
