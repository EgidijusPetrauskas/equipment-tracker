import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  crossSiteRefusalResponse,
  isForbiddenCrossSiteRequest,
} from "@/lib/csrf";

const PUBLIC_PATHS = new Set([
  "/login",
  "/login/two-factor",
]);

function isPublicPath(pathname: string): boolean {
  if (PUBLIC_PATHS.has(pathname)) {
    return true;
  }
  if (pathname.startsWith("/api/auth")) {
    return true;
  }
  return false;
}

export function proxy(request: NextRequest) {
  if (isForbiddenCrossSiteRequest(request)) {
    return crossSiteRefusalResponse();
  }

  const { pathname } = request.nextUrl;
  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-pathname", pathname);

  if (
    pathname.startsWith("/_next") ||
    pathname.startsWith("/favicon") ||
    pathname.includes(".")
  ) {
    return NextResponse.next({ request: { headers: requestHeaders } });
  }

  const sessionCookie =
    request.cookies.get("better-auth.session_token") ||
    request.cookies.get("__Secure-better-auth.session_token");

  if (!sessionCookie && !isPublicPath(pathname) && pathname !== "/change-password" && pathname !== "/setup-2fa" && pathname !== "/account") {
    const login = new URL("/login", request.url);
    login.searchParams.set("next", pathname);
    return NextResponse.redirect(login);
  }

  if (!sessionCookie && (pathname === "/change-password" || pathname === "/setup-2fa" || pathname === "/account")) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  if (sessionCookie && pathname === "/login") {
    return NextResponse.redirect(new URL("/", request.url));
  }

  return NextResponse.next({ request: { headers: requestHeaders } });
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
