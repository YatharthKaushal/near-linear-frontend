"use client";

import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Button } from "@/components/ui/Button";
import { useAuth } from "@/lib/auth/AuthContext";
import { gateway, GatewayError } from "@/lib/ai/gatewayApi";
import type { GatewayMe } from "@/lib/ai/types";
import s from "./ai.module.css";

export interface Query<T> {
  data: T | undefined;
  error: GatewayError | undefined;
  loading: boolean;
  reload: () => Promise<void>;
}

/** Loads a gateway console endpoint, ignoring answers that arrive after a newer request started. */
export function useGatewayQuery<T>(path: string | null): Query<T> {
  const [state, setState] = useState<{ data?: T; error?: GatewayError; loading: boolean }>({ loading: path !== null });
  const version = useRef(0);
  const load = useCallback(async () => {
    if (path === null) return;
    const request = ++version.current;
    try {
      const data = await gateway<T>(path);
      if (version.current === request) setState({ data, loading: false });
    } catch (error) {
      if (version.current === request) {
        setState((prev) => ({ data: prev.data, error: error instanceof GatewayError ? error : new GatewayError(0, "error", "Something went wrong."), loading: false }));
      }
    }
  }, [path]);
  useEffect(() => {
    void load();
    return () => {
      version.current++;
    };
  }, [load]);
  return { data: state.data, error: state.error, loading: state.loading, reload: load };
}

export function describeError(error: unknown): string {
  return error instanceof GatewayError ? error.message : "Something went wrong. Please try again.";
}

type Need = "admin" | "use" | "audit";

/**
 * Wraps a settings page that talks to the AI gateway. It resolves who the gateway thinks you are,
 * and shows an honest panel instead of the page when the gateway is not connected, you are signed
 * out, or you lack the right. The gateway enforces every one of these again on each call; hiding the
 * page here is only so people do not see controls that would be refused.
 */
export function GatewayGate({ need, children }: { need: Need; children: (me: GatewayMe) => ReactNode }) {
  const { user, workspace } = useAuth();
  const me = useGatewayQuery<GatewayMe>(user && workspace ? "/me" : null);
  if (!user || !workspace) return <div className={s.skeleton} role="status" aria-label="Loading account" />;
  if (me.loading && !me.data) return <div className={s.skeleton} role="status" aria-label="Loading" />;
  if (me.error && !me.data) {
    const e = me.error;
    return (
      <div role="alert" className={s.panel}>
        <strong>{e.notConnected ? "The AI gateway is not connected" : e.status === 401 ? "Sign in again to manage AI access" : "Could not load AI settings"}</strong>
        <p className={s.note}>
          {e.notConnected
            ? "This deployment has no AI gateway wired up yet. An administrator needs to run the gateway service (in the backend repository, under services/ai-gateway) and either set AI_GATEWAY_ORIGIN for this app or route /api/ai/ to it in the reverse proxy."
            : e.message}
        </p>
        <div className={s.buttons}>
          <Button variant="secondary" onClick={() => void me.reload()}>Retry</Button>
        </div>
      </div>
    );
  }
  const info = me.data;
  if (!info) return null;
  const allowed = need === "admin" ? info.isAdmin : need === "audit" ? info.canAudit : info.canUse;
  if (!allowed) {
    return (
      <div className={s.panel}>
        <strong>{need === "admin" ? "AI administrator access required" : need === "audit" ? "You can't view AI usage reports" : "You don't have AI access yet"}</strong>
        <p className={s.note}>
          {need === "admin"
            ? "Only AI administrators can change provider keys, routing, budgets and kill switches. Ask a workspace admin to give you the ai:admin permission."
            : "Ask a workspace admin to enable it for you."}
        </p>
      </div>
    );
  }
  return <>{children(info)}</>;
}
