/**
 * Client IP for the extra per-address login limit.
 * Prefer X-Real-IP, then the first X-Forwarded-For hop. A visitor can change
 * these headers if the proxy does not overwrite them, so the account limit
 * does not use this value. A missing value falls back to a shared bucket.
 */
export function getClientIp(headers: Headers): string {
  const realIp = headers.get("x-real-ip")?.trim();
  if (realIp) {
    return realIp;
  }
  const forwarded = headers.get("x-forwarded-for");
  if (forwarded) {
    const first = forwarded.split(",")[0]?.trim();
    if (first) {
      return first;
    }
  }
  return "unknown";
}
