import { createHash, timingSafeEqual } from "node:crypto";
import type { IncomingMessage } from "node:http";
import type { Config } from "./config.ts";
import type { Logger } from "./log.ts";

export interface Principal {
  userId: string;
  email: string;
  name: string;
  workspaceId: string;
  workspaceSlug: string;
  role: string | undefined;
  permissions: string[];
  isAdmin: boolean;
  canUse: boolean;
  canAudit: boolean;
  via: "session" | "bootstrap";
}

type FetchLike = (url: string, init: { headers: Record<string, string>; signal: AbortSignal }) => Promise<Response>;

interface MeResponse {
  data?: {
    user?: { id?: string; email?: string; name?: string; displayName?: string; role?: string };
    workspace?: { id?: string; slug?: string };
    permissions?: string[];
    membershipStatus?: string;
  };
}

const sha = (s: string): string => createHash("sha256").update(s).digest("hex");

function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/**
 * Works out who is calling the console. The PMS backend does not expose a token-introspection
 * endpoint, so the gateway forwards the caller's session cookie to PMS `GET /auth/me`, the same
 * call the web app makes, and trusts the answer for a few seconds. A revoked session therefore
 * stops working here within `ttlMs`.
 */
export class Identity {
  private cache = new Map<string, { exp: number; principal: Principal | null }>();

  constructor(
    private readonly cfg: Config,
    private readonly log: Logger,
    private readonly fetchImpl: FetchLike = (url, init) => fetch(url, init),
    private readonly now: () => number = Date.now,
    private readonly ttlMs = 15_000,
  ) {}

  async fromRequest(req: IncomingMessage): Promise<Principal | null> {
    const bootstrap = req.headers["x-gateway-admin-token"];
    if (typeof bootstrap === "string" && this.cfg.adminBootstrapToken && safeEqual(bootstrap, this.cfg.adminBootstrapToken)) {
      return {
        userId: "bootstrap",
        email: "bootstrap@gateway.local",
        name: "Bootstrap admin",
        workspaceId: this.cfg.allowedWorkspaces[0] ?? "bootstrap",
        workspaceSlug: this.cfg.allowedWorkspaces[0] ?? "bootstrap",
        role: "admin",
        permissions: [],
        isAdmin: true,
        canUse: true,
        canAudit: true,
        via: "bootstrap",
      };
    }
    if (!this.cfg.pmsOrigin) return null;
    const cookie = typeof req.headers.cookie === "string" ? req.headers.cookie : "";
    const authorization = typeof req.headers.authorization === "string" ? req.headers.authorization : "";
    if (!cookie && !authorization) return null;

    const cacheKey = sha(cookie + "\n" + authorization);
    const t = this.now();
    const hit = this.cache.get(cacheKey);
    if (hit && hit.exp > t) return hit.principal;

    const principal = await this.lookup(cookie, authorization);
    if (this.cache.size > 2000) this.cache.clear();
    this.cache.set(cacheKey, { exp: t + (principal ? this.ttlMs : 5_000), principal });
    return principal;
  }

  private async lookup(cookie: string, authorization: string): Promise<Principal | null> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (cookie) headers.cookie = cookie;
    if (authorization) headers.authorization = authorization;
    try {
      const res = await this.fetchImpl(`${this.cfg.pmsOrigin}/auth/me`, { headers, signal: AbortSignal.timeout(5000) });
      if (!res.ok) return null;
      const body = (await res.json()) as MeResponse;
      const user = body.data?.user;
      const workspace = body.data?.workspace;
      if (!user?.id || !workspace?.id) return null;
      if (body.data?.membershipStatus !== undefined && body.data.membershipStatus !== "active") return null;
      if (
        !this.cfg.allowedWorkspaces.includes("*") &&
        !this.cfg.allowedWorkspaces.includes(workspace.id) &&
        !(workspace.slug !== undefined && this.cfg.allowedWorkspaces.includes(workspace.slug))
      ) {
        return null;
      }
      const permissions = Array.isArray(body.data?.permissions) ? body.data.permissions.filter((p) => typeof p === "string") : [];
      const role = user.role;
      const isAdmin = permissions.includes(this.cfg.adminAttribute) || (role !== undefined && this.cfg.adminRoles.includes(role));
      return {
        userId: user.id,
        email: user.email ?? "",
        name: user.displayName ?? user.name ?? user.email ?? user.id,
        workspaceId: workspace.id,
        workspaceSlug: workspace.slug ?? workspace.id,
        role,
        permissions,
        isAdmin,
        canUse: isAdmin || !this.cfg.requireUseAttribute || permissions.includes(this.cfg.useAttribute),
        canAudit: isAdmin || permissions.includes(this.cfg.auditAttribute),
        via: "session",
      };
    } catch (error) {
      this.log.warn("session lookup failed", { error: error instanceof Error ? error.message : String(error) });
      return null;
    }
  }
}
