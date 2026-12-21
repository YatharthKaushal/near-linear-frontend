import { apiFetch } from "@/lib/auth/AuthContext";
import type { ChatEvent, ChatMessage } from "./types";

/**
 * Client for the AI gateway's console API. Requests go to `/api/ai/*` on this app's own origin;
 * next.config.ts rewrites that to the gateway (only when AI_GATEWAY_ORIGIN is set), so the PMS
 * session cookie is what identifies the caller and nothing secret is held in the browser.
 */

const BASE = "/api/ai";

export class GatewayError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "GatewayError";
  }
  /** The gateway is not configured or not running, as opposed to refusing this particular request. */
  get notConnected(): boolean {
    return this.code === "not_connected" || this.code === "unreachable";
  }
}

async function send(path: string, init?: RequestInit): Promise<Response> {
  try {
    return await apiFetch(BASE + path, { cache: "no-store", ...init });
  } catch {
    throw new GatewayError(0, "unreachable", "Could not reach the server. Check your connection and try again.");
  }
}

/** Calls a console endpoint and returns its `data`. Throws GatewayError with the gateway's own message. */
export async function gateway<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await send(path, init);
  if (!(res.headers.get("content-type") ?? "").includes("application/json")) {
    // Next's own 404 page (the rewrite is not registered) or a proxy error page: no gateway answered.
    throw new GatewayError(res.status, "not_connected", "The AI gateway is not connected to this app.");
  }
  const body: unknown = await res.json().catch(() => null);
  const record = body as { data?: T; error?: { code?: string; message?: string } } | null;
  if (!res.ok) {
    throw new GatewayError(res.status, record?.error?.code ?? "error", record?.error?.message ?? `The request failed (${res.status}).`);
  }
  return record?.data as T;
}

export const gatewayJson = <T>(method: "POST" | "PUT" | "PATCH" | "DELETE", path: string, body?: unknown): Promise<T> =>
  gateway<T>(path, { method, body: body === undefined ? undefined : JSON.stringify(body) });

/**
 * Streams a Flow agent reply. Calls `onEvent` for each server-sent event and resolves when the
 * stream ends. A refused request (budget, kill switch, no model available) throws GatewayError
 * before any event is delivered.
 */
export async function streamChat(
  body: { messages: ChatMessage[]; system?: string; alias?: string; maxTokens?: number },
  onEvent: (event: ChatEvent) => void,
  signal?: AbortSignal,
): Promise<void> {
  const res = await send("/chat", { method: "POST", body: JSON.stringify(body), signal: signal ?? null });
  const type = res.headers.get("content-type") ?? "";
  if (!type.includes("text/event-stream")) {
    if (!type.includes("application/json")) throw new GatewayError(res.status, "not_connected", "The AI gateway is not connected to this app.");
    const parsed = (await res.json().catch(() => null)) as { error?: { code?: string; message?: string } } | null;
    throw new GatewayError(res.status, parsed?.error?.code ?? "error", parsed?.error?.message ?? `The request failed (${res.status}).`);
  }
  if (!res.body) return;
  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut: number;
    while ((cut = buffer.indexOf("\n\n")) !== -1) {
      const block = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      for (const line of block.split("\n")) {
        if (!line.startsWith("data: ")) continue;
        try {
          onEvent(JSON.parse(line.slice(6)) as ChatEvent);
        } catch {
          /* ignore a malformed event */
        }
      }
    }
  }
}

export const usd = (n: number | null | undefined): string =>
  n === null || n === undefined ? "–" : n < 0.01 && n > 0 ? "<$0.01" : n.toLocaleString(undefined, { style: "currency", currency: "USD", maximumFractionDigits: n >= 100 ? 0 : 2 });
export const compact = (n: number): string => new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n);
export const when = (ts: number | null): string => (ts === null ? "Never" : new Date(ts).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }));
