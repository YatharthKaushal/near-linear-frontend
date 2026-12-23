import type { NextConfig } from "next";

/**
 * Reverse-proxies `/auth/*` and `/api/sync/*` to the real backend (docs/IMPLEMENTATION_PLAN.md
 * Phases 3/3b/6) so the browser only ever talks to this Next.js origin — the contract's own
 * recommended deployment path (frontend/BACKEND_API.md §6.5): the backend's httpOnly session
 * cookies then just work with zero CORS/`credentials` complexity, since there is no cross-origin
 * request from the browser's point of view. `BACKEND_ORIGIN` is server-side only (no
 * `NEXT_PUBLIC_` prefix) — it's the address *this Next.js server* reaches the backend at, not
 * something the browser needs to know.
 *
 * `/api/sync/*` MUST be `beforeFiles`: this app also ships its own dev-only mock as filesystem
 * routes under `src/app/api/sync/`. Plain-array (or `afterFiles`) rewrites only apply *after*
 * filesystem routes fail to match, so without `beforeFiles` the local mock would always win and
 * this rewrite would silently never fire — only relevant once `NEXT_PUBLIC_SYNC_TRANSPORT=http`
 * is actually set (see `.env.local`); with the default `local` transport neither route is ever
 * requested from the browser at all.
 */
const BACKEND_ORIGIN = process.env.BACKEND_ORIGIN ?? "http://localhost:4000";

/**
 * Where this Next.js server reaches the AI gateway (near-linear-backend: services/ai-gateway), server-side
 * only. When it is unset the `/api/ai/*` rewrite is not registered at all (a reverse proxy in front of
 * both apps can route `/api/ai/` to the gateway instead, as it does for the backend), so a deployment that does not run the
 * gateway is unaffected, and the AI settings pages say the gateway is not connected.
 * `/api/ai/*` (not `/ai/*`) is deliberate: src/proxy.ts skips `api`, so a signed-out call to the
 * gateway gets a 401 JSON answer instead of a redirect to the login page.
 */
const AI_GATEWAY_ORIGIN = process.env.AI_GATEWAY_ORIGIN?.replace(/\/+$/, "");

const nextConfig: NextConfig = {
  async headers() {
    return [{ source: "/mcp-connect", headers: [
      { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
      { key: "Referrer-Policy", value: "no-referrer" },
    ] }];
  },
  async rewrites() {
    return {
      beforeFiles: [
        ...["/.well-known/oauth-authorization-server", "/.well-known/oauth-protected-resource", "/.well-known/oauth-protected-resource/api/mcp", "/api/mcp"].map(source => ({ source, destination: BACKEND_ORIGIN + source })),
        { source: "/auth/:path*", destination: `${BACKEND_ORIGIN}/auth/:path*` },
        { source: "/api/sync/:path*", destination: `${BACKEND_ORIGIN}/api/sync/:path*` },
        // Phase 11's admin module — no colliding filesystem route (the Settings screens live
        // under /:workspace/settings/admin/*, an entirely different path).
        { source: "/admin/:path*", destination: `${BACKEND_ORIGIN}/admin/:path*` },
        // Phase 11's invite-accept API is namespaced under /api/invites/* (not bare /invites/*)
        // specifically to avoid colliding with the real Next.js PAGE at /invites/:token/accept —
        // a plain rewrite can't distinguish that page's GET from the API's POST on the same path.
        { source: "/api/invites/:path*", destination: `${BACKEND_ORIGIN}/invites/:path*` },
        // Phase 19's access administration (project people, member teams).
        // Project files (the raw file is the request body) and pasted attachments. nginx sends these
        // straight to the backend; the rewrites are the fallback when only Next is reachable.
        { source: "/api/projects/:projectId/files", destination: `${BACKEND_ORIGIN}/projects/:projectId/files` },
        { source: "/api/projects/:projectId/files/:path*", destination: `${BACKEND_ORIGIN}/projects/:projectId/files/:path*` },
        { source: "/api/uploads", destination: `${BACKEND_ORIGIN}/uploads` },
        { source: "/api/uploads/:path*", destination: `${BACKEND_ORIGIN}/uploads/:path*` },
        { source: "/api/access/:path*", destination: `${BACKEND_ORIGIN}/access/:path*` },
        ...(AI_GATEWAY_ORIGIN ? [{ source: "/api/ai/:path*", destination: `${AI_GATEWAY_ORIGIN}/console/:path*` }] : []),
      ],
      afterFiles: [],
      fallback: [],
    };
  },
};

export default nextConfig;
