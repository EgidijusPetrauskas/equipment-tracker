const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Cross-site protection for state-changing requests.
 *
 * Behind Hostinger's proxy, Origin and Host can disagree even for the app's
 * own pages, so this check does not compare those headers. If the browser
 * sends Sec-Fetch-Site, only same-origin and none are allowed. A missing
 * header is left alone so non-browser clients still work.
 */
export function isForbiddenCrossSiteRequest(request: Request): boolean {
  if (SAFE_METHODS.has(request.method.toUpperCase())) {
    return false;
  }
  const site = request.headers.get("sec-fetch-site");
  if (!site) {
    return false;
  }
  return site !== "same-origin" && site !== "none";
}

export function crossSiteRefusalResponse(): Response {
  return Response.json(
    { code: "CROSS_SITE_REQUEST", message: "Cross-site request refused." },
    { status: 403 },
  );
}
