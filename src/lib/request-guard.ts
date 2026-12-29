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

/**
 * Same Sec-Fetch-Site rule as the auth proxy: refuse a state-changing
 * request that advertises a cross-site origin. A missing header is allowed.
 */
export async function assertSameSiteRequest(): Promise<void> {
  const requestHeaders = new Headers(await headers());
  const request = new Request("http://local/record-action", {
    method: "POST",
    headers: requestHeaders,
  });
  if (isForbiddenCrossSiteRequest(request)) {
    throw new CrossSiteRequestError();
  }
}
