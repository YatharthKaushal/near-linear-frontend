"use client";

import { useEffect, useState } from "react";
import { apiFetch, useAuth } from "@/lib/auth/AuthContext";
import { ProductMark } from "../login/glyphs";
import s from "../[workspace]/settings/mcp/mcp.module.css";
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
    <main className={s.consent}>
      <article className={s.form}>
        <ProductMark size={32} />
        <h1>Connect to Ninehawk PMS</h1>
        {error ? <>
          <p role="alert">{error}</p>
          <div className={s.end}><Button variant="secondary" onClick={() => window.location.replace("/app")}>Return to PMS</Button></div>
        </> : !host || !user ? <p role="status">Checking your connection…</p> : <>
          <p>Connect <strong>{host}</strong> as <strong>{user.email}</strong>?</p>
          <p>This agent can read workspace data and make changes you’re allowed to make, including creating issues and posting comments.</p>
          <p>Access covers <strong>all your active workspaces</strong>, starting in <strong>{workspace?.name}</strong>. Changes to your permissions apply automatically.</p>
          <p>Only approve a connection you started. Disconnect it anytime in Settings → MCP.</p>
          <div className={s.end}>
            <Button size={32} variant="secondary" disabled={busy} onClick={() => void decide(false)}>Cancel</Button>
            <Button size={32} variant="primary" disabled={busy} onClick={() => void decide(true)}>Authorize</Button>
          </div>
        </>}
      </article>
    </main>
  );
}
