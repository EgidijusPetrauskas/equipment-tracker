import "server-only";

import { headers } from "next/headers";
import { LocalizedError } from "@/i18n/errors";
import { isForbiddenCrossSiteRequest } from "@/lib/csrf";

export class CrossSiteRequestError extends LocalizedError {
  constructor() {
    super("crossSite");
    this.name = "CrossSiteRequestError";
  }
}

/** Same Sec-Fetch-Site rule as src/lib/csrf.ts and the auth proxy. */
export async function assertSameOriginRequest(): Promise<void> {
  const requestHeaders = await headers();
  const request = new Request("http://equipment-tracker.local/move", {
    method: "POST",
    headers: requestHeaders,
  });
  if (isForbiddenCrossSiteRequest(request)) {
    throw new CrossSiteRequestError();
  }
}
