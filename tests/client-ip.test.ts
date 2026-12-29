import { describe, expect, it } from "vitest";
import { getClientIp } from "@/lib/client-ip";

describe("client IP for login limits", () => {
  it("uses the first X-Forwarded-For hop when X-Real-IP is absent", () => {
    const headers = new Headers({
      "x-forwarded-for": "203.0.113.10, 127.0.0.1",
    });
    expect(getClientIp(headers)).toBe("203.0.113.10");
  });

  it("prefers X-Real-IP over X-Forwarded-For", () => {
    const headers = new Headers({
      "x-real-ip": "198.51.100.20",
      "x-forwarded-for": "203.0.113.10",
    });
    expect(getClientIp(headers)).toBe("198.51.100.20");
  });
});
