import type { NextConfig } from "next";

function allowedActionOrigins(): string[] {
  const raw = process.env.BETTER_AUTH_URL?.trim();
  if (!raw) {
    return [];
  }
  try {
    return [new URL(raw).host];
  } catch {
    throw new Error("BETTER_AUTH_URL is not a valid URL");
  }
}

const nextConfig: NextConfig = {
  output: "standalone",
  cacheComponents: true,
  partialPrefetching: true,
  experimental: {
    serverActions: {
      allowedOrigins: allowedActionOrigins(),
    },
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
