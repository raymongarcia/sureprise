import { getSessionCookie } from "better-auth/cookies";
import { NextResponse, type NextRequest } from "next/server";

/**
 * Sends signed-out visitors to the login page before any rendering starts. This only looks for a cookie:
 * the pages themselves verify the session. Public pages never run through here.
 */
export function proxy(request: NextRequest) {
  if (getSessionCookie(request)) return NextResponse.next();
  const login = new URL("/login", request.url);
  login.searchParams.set("next", request.nextUrl.pathname);
  return NextResponse.redirect(login);
}

// Prefetches skip this: they only fetch a static shell, and a prefetched redirect would be remembered after login.
export const config = {
  matcher: [
    { source: "/account", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/checkout", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/seller/:path*", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/admin/:path*", missing: [{ type: "header", key: "next-router-prefetch" }] },
    { source: "/orders/:path*", missing: [{ type: "header", key: "next-router-prefetch" }] },
  ],
};
