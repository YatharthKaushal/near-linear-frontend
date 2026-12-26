/**
 * Shapes returned by the AI gateway's console API (near-linear-backend: services/ai-gateway/src/console.ts).
 * Kept by hand rather than imported: the gateway is a separate service in the backend repository.
 */

export type ProviderId = "anthropic" | "openai" | "google";
export const PROVIDERS: ProviderId[] = ["anthropic", "openai", "google"];
export const PROVIDER_LABEL: Record<ProviderId, string> = { anthropic: "Anthropic (Claude)", openai: "OpenAI (Codex)", google: "Google (Gemini)" };

export interface GatewayMe {
  user: { id: string; email: string; name: string };
  workspace: { id: string; slug: string };
  isAdmin: boolean;
  canUse: boolean;
  canAudit: boolean;
  teamId: string | null;
}

export interface Sum { requests: number; tokens: number; costUsd: number; unpricedRequests: number }

export interface GatewayStatus {
  version: string;
  providers: Record<ProviderId, { keys: number; healthy: number; coolingDown: number; authFailed: number }>;
  killSwitch: KillSwitch;
  egress: { proxyConfigured: boolean; expectedIp: string | null };
  publicBaseUrl: string | null;
  today: Sum;
  month: Sum;
  pricesConfigured: number;
}

export interface KillSwitch { global: boolean; message?: string; providers: Partial<Record<ProviderId, boolean>>; users: string[] }

export interface EgressReport { proxyConfigured: boolean; observedIp: string | null; expectedIp: string | null; matches: boolean | null; error?: string }

export interface CredentialView {
  id: string;
  provider: ProviderId;
  label: string;
  last4: string;
  status: "active" | "disabled";
  health: "ok" | "auth_failed";
  coolingDownUntil: number | null;
  spendCapUsd: number | null;
  tokenCap: number | null;
  lastUsedAt: number | null;
  createdAt: number;
  createdBy: string;
  month: { requests: number; tokens: number; costUsd: number };
}

export interface Target { provider: ProviderId; model: string }
export interface Policy {
  allowedModels: string[];
  deniedModels: string[];
  rewrites: Record<string, string>;
  degradeRewrites: Record<string, string>;
  teamOverrides: Record<string, { deniedModels: string[]; rewrites: Record<string, string> }>;
  agent: {
    defaultAlias: string;
    strategy: "priority" | "cost";
    aliases: Record<string, { targets: Target[] }>;
    degrade: Record<string, string>;
  };
}

/** The prompt router's settings (services/ai-gateway/src/autoroute.ts). */
export interface AutoRoute {
  mode: "off" | "shadow" | "on";
  everyone: boolean;
  users: string[];
  model: string;
  reasoningEffort: "minimal" | "low" | "medium" | "high" | null;
  classifier: { provider: "anthropic" | "openai"; model: string } | null;
  fromModels: string[];
  maxContextTokens: number;
}
export interface RoutingGroup { route: string; reason: string; requests: number; costUsd: number; altCostUsd: number; compared: number; comparedCostUsd: number }

export interface Price { inputPerMTok: number; outputPerMTok: number; cacheReadPerMTok?: number; cacheWritePerMTok?: number }
export type Prices = Record<string, Price>;

export interface Budget {
  id: string;
  scope: "workspace" | "team" | "user";
  scopeId: string;
  period: "day" | "month";
  limitUsd: number | null;
  limitTokens: number | null;
  softPct: number;
}

export interface BudgetStatus {
  scope: Budget["scope"];
  period: Budget["period"];
  limitUsd: number | null;
  limitTokens: number | null;
  softPct: number;
  usedUsd: number;
  usedTokens: number;
}

export interface KeyView {
  id: string;
  name: string;
  userId: string;
  userEmail: string;
  prefix: string;
  last4: string;
  createdAt: number;
  expiresAt: number | null;
  revokedAt: number | null;
  lastUsedAt: number | null;
  active: boolean;
}
export interface CreatedKey extends KeyView { key: string }

export interface UsageGroup extends Sum { key: string; input: number; output: number; cacheRead: number; cacheWrite: number }
export type GroupBy = "user" | "team" | "model" | "provider" | "day" | "surface";
export interface UsageSummary { totals: Sum; groupBy: GroupBy; groups: UsageGroup[] }
export interface UsageEventRow {
  id: number;
  ts: number;
  userId: string;
  surface: string;
  alias: string | null;
  provider: string | null;
  model: string | null;
  status: number;
  outcome: string;
  input: number;
  output: number;
  cacheRead: number;
  cacheWrite: number;
  costUsd: number | null;
  latencyMs: number;
  attempts: number;
}
export interface MyUsage { today: Sum; month: Sum; byModel: UsageGroup[]; budgets: BudgetStatus[] }
export interface AuditRow { id: number; ts: number; actorEmail: string; action: string; target: string; detail: Record<string, unknown> }

export interface ChatMessage { role: "user" | "assistant"; content: string }
export type ChatEvent =
  | { type: "meta"; requestId: string; alias: string; provider: ProviderId; model: string }
  | { type: "delta"; text: string }
  | { type: "done"; usage: { input: number; output: number; cacheRead: number; cacheWrite: number }; costUsd: number | null }
  | { type: "error"; message: string };
