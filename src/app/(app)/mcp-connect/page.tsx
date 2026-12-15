"use client";

import { useEffect, useState } from "react";
import { apiFetch, useAuth } from "@/lib/auth/AuthContext";
import { Button } from "@/components/ui/Button";

export default function ConnectMcp() {
  const { status, user, workspace } = useAuth();
  const [request, setRequest] = useState("");
  const [host, setHost] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    const id = new URLSearchParams(window.location.search).get("request");
    if (!id || !/^pms_request_[a-f0-9]{64}$/.test(id)) {
      setError("Invalid connection link. Start again in your connector.");
      return;
    }
    if (status === "unauthenticated") {
      window.location.replace("/login?mcp=" + id);
      return;
    }
    if (!user) return;
    let active = true;
    void apiFetch("/auth/mcp/consent?request=" + id).then(async res => {
      if (!res.ok) throw new Error();
      const info = await res.json();
      if (info.userId !== user.id) throw new Error();
      if (active) { setHost(info.host); setRequest(id); }
    }).catch(() => {
      if (active) setError("This request expired or your account changed. Start again in your connector.");
    });
    return () => { active = false; };
  }, [status, user]);

  async function decide(allow: boolean) {
    setBusy(true);
    try {
      const res = await apiFetch("/auth/mcp/consent", {
        method: "POST", body: JSON.stringify({ request, allow, userId: user?.id }),
      });
      if (!res.ok) throw new Error();
      window.location.replace((await res.json()).redirect);
    } catch {
      setError("Could not complete the request. Check your workspace access and start again.");
    }
  }

  return (
    <main style={{ maxWidth: 480, margin: "15vh auto", padding: 28, lineHeight: 1.6 }}>
      <h1 style={{ fontSize: 24, marginBottom: 16 }}>Connect to Ninehawk PMS</h1>
      {error ? <p role="alert">{error}</p> : !host || !user ? <p>Checking your connection…</p> : <>
        <p>Allow <strong>{host}</strong> to use MCP as <strong>{user.email}</strong>?</p>
        <p style={{ margin: "16px 0 24px" }}>This app can read and change data with your permissions across all active workspaces, starting in {workspace?.name}. You can disconnect it in Security &amp; access.</p>
        <div style={{ display: "flex", gap: 12 }}>
          <Button size={32} variant="secondary" disabled={busy} onClick={() => void decide(false)}>Cancel</Button>
          <Button size={32} variant="primary" disabled={busy} onClick={() => void decide(true)}>Authorize</Button>
        </div>
      </>}
    </main>
  );
}
