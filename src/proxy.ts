import { NextResponse, type NextRequest } from "next/server";

/**
 * Route guard (docs/IMPLEMENTATION_PLAN.md Phase 4, task 3). Coarse on purpose: it only checks
 * that an auth cookie exists, never verifies the JWT — that would need this frontend to hold the
 * backend's signing secret, which it must never have. Real enforcement stays server-side (every
 * `/auth/*` route already requires a valid, unrevoked session). This is a UX nicety so a signed-out
 * visitor lands on `/login` instead of a broken app shell.
 */
// `/invites/:token/accept` (docs/IMPLEMENTATION_PLAN.md Phase 11, task 2) is public for the same
// reason `/login` is — the invitee isn't a member yet, so this coarse cookie check must not send
// them to /login before the page ever renders.
const PUBLIC_PATHS = ["/login", "/invites", "/mcp-connect", "/.well-known"];

export function proxy(request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((path) => pathname === path || pathname.startsWith(`${path}/`))) {
    return NextResponse.next();
  }

  const hasSessionCookie =
    request.cookies.has("access_token") || request.cookies.has("refresh_token");
  if (!hasSessionCookie) {
    return NextResponse.redirect(new URL("/login", request.url));
  }

  return NextResponse.next();
}

export const config = {
  // Skip static assets, Next internals, the /auth/* proxy (Phase 4's next.config.ts rewrite —
  // these are fetch() calls, not page navigations, and must never be redirected), and any Next.js
  // API route under /api/*.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|auth|api).*)"],
};
