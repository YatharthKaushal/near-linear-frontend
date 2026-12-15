"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { SettingsPageHeader, SettingsSection, SettingsSections } from "@/components/settings/SettingsPage";
import { Button } from "@/components/ui/Button";
import { apiFetch, useAuth } from "@/lib/auth/AuthContext";
import { CredentialDialog, GrantTable, type Action, type Grant } from "./Credentials";
import { Setup, agents } from "./Setup";
import s from "./mcp.module.css";

type Capability = { name: string; title: string; access: "Allowed" | "Restricted" | "Denied"; scope: string };

function useList<T>(path: string) {
  const [data, setData] = useState<T[]>();
  const [error, setError] = useState(false);
  const version = useRef(0);
  const load = useCallback(async () => {
    const request = ++version.current;
    try {
      const res = await apiFetch("/auth/mcp/" + path, { cache: "no-store" });
      if (!res.ok) throw new Error();
      const body = await res.json();
      if (!Array.isArray(body.data)) throw new Error();
      if (version.current === request) { setData(body.data); setError(false); }
    } catch {
      if (version.current === request) setError(true);
    }
  }, [path]);
  useEffect(() => {
    void load();
    window.addEventListener("focus", load);
    return () => { version.current++; window.removeEventListener("focus", load); };
  }, [load]);
  return { data: error ? undefined : data, load, fallback: error
    ? <div role="alert" className={s.panel}>Could not load {path === "grants" ? "connections" : "permissions"}. <Button onClick={load}>Retry</Button></div>
    : <div className={s.skeleton} role="status" aria-label="Loading" /> };
}

export default function McpPage() {
  const { user, workspace } = useAuth();
  return user && workspace ? <Management key={user.id + "/" + workspace.id} workspace={workspace.name} />
    : <div className={s.skeleton} role="status" aria-label="Loading account" />;
}

function Management({ workspace }: { workspace: string }) {
  const [url, setUrl] = useState("");
  const [agent, choose] = useState(agents[0]);
  const [action, open] = useState<Action>();
  const grants = useList<Grant>("grants");
  const permissions = useList<Capability>("capabilities");
  useEffect(() => { setUrl(window.location.origin + "/api/mcp"); }, []);
  return <>
    <SettingsPageHeader title="MCP" description="Connect coding agents to Ninehawk with your PMS account. Your permissions follow you across active workspaces." />
    <SettingsSections>
      <SettingsSection id="setup" title="Connect a coding agent">
        <Setup agent={agent} choose={choose} url={url} />
      </SettingsSection>
      <SettingsSection id="keys" title="Personal API keys">
        <div className={s.row}>
          <p className={s.note}>Use a separate key for each client that needs one.</p>
          <Button size={32} variant="primary" disabled={!url} onClick={() => open({ type: "Create" })}>Create API key</Button>
        </div>
        {grants.data ? <GrantTable data={grants.data} kind="key" open={open} /> : grants.fallback}
      </SettingsSection>
      <SettingsSection id="applications" title="Connected applications" description="Manage connections approved with your PMS login.">
        {grants.data ? <GrantTable data={grants.data} kind="oauth" open={open} /> : grants.fallback}
      </SettingsSection>
      <SettingsSection id="permissions" title="Your permissions">
        <div className={s.row}>
          <p className={s.note}>Current access in <strong>{workspace}</strong>. Switch workspaces to check another.</p>
          <Button variant="secondary" onClick={permissions.load}>Refresh</Button>
        </div>
        {permissions.data ? <div className={s.tableWrap}><table className={s.table} aria-label="MCP permissions">
          <thead><tr><th>Action</th><th>Access</th><th>Scope</th></tr></thead>
          <tbody>{permissions.data.map(item => <tr key={item.name}>
            <td><strong>{item.title}</strong><small>{item.name}</small></td>
            <td><span className={s.badge} data-level={item.access}>{item.access}</span></td>
            <td data-label="Scope">{item.scope}</td>
          </tr>)}</tbody>
        </table></div> : permissions.fallback}
      </SettingsSection>
    </SettingsSections>
    {action && <CredentialDialog action={action} close={() => open(undefined)} refresh={grants.load} agent={agent} url={url} />}
  </>;
}
