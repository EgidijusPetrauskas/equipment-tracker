/**
 * Client IP for login limits behind Hostinger's proxy.
 * Prefer X-Real-IP, then the first X-Forwarded-For hop. A missing value
 * falls back to a shared bucket so limits still apply.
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
