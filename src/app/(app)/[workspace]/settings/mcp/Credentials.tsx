"use client";

import { useState } from "react";
import { apiFetch } from "@/lib/auth/AuthContext";
import { copyToClipboard, showToast } from "@/lib/toast";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Menu } from "@/components/ui/Menu";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { configuration } from "./Setup";
import s from "./mcp.module.css";

export interface Grant {
  _id: string;
  kind: "key" | "oauth";
  name: string;
  suffix?: string;
  createdAt: string;
  expiresAt?: string;
  lastUsedAt?: string;
}

type Action = { type: "Create" } | { type: "Rename" | "Revoke" | "Rotate" | "Disconnect"; grant: Grant };
type Open = (action: Action) => void;

function date(value?: string) {
  if (!value) return "Never";
  const d = new Date(value);
  return <time dateTime={value} title={d.toLocaleString()}>{d.toLocaleDateString(undefined, { dateStyle: "medium" })}</time>;
}

export function GrantTable({ data, kind, open }: { data: Grant[]; kind: Grant["kind"]; open: Open }) {
  const keys = kind === "key";
  const rows = data.filter(g => g.kind === kind);
  if (!rows.length) return <p className={s.empty}>{keys
    ? "No personal keys. Create one if your agent needs a bearer token."
    : "No connected apps. Apps appear here after you approve browser sign-in."}</p>;
  return <div className={s.tableWrap}><table className={s.table} aria-label={keys ? "Personal API keys" : "Connected applications"}>
    <thead><tr><th>{keys ? "Key" : "Application"}</th><th>{keys ? "Created" : "Connected"}</th>
      <th>Last used</th><th>Expires</th><th>Status</th><th aria-label="Actions" /></tr></thead>
    <tbody>{rows.map(grant => {
      const expired = Boolean(grant.expiresAt && Date.parse(grant.expiresAt) <= Date.now());
      return <tr key={grant._id}>
        <td><strong>{grant.name}</strong>{keys && <small>{grant.suffix ? "•••• " + grant.suffix : "ID · " + grant._id.slice(-6)}</small>}</td>
        <td data-label={keys ? "Created" : "Connected"}>{date(grant.createdAt)}</td>
        <td data-label="Last used">{date(grant.lastUsedAt)}</td>
        <td data-label="Expires">{date(grant.expiresAt)}</td>
        <td><span className={s.badge} data-level={expired ? "Denied" : "Allowed"}>{expired ? "Expired" : "Active"}</span></td>
        <td><Menu align="end" trigger={<Button aria-label={"Manage " + grant.name} size={28}>•••</Button>}
          items={keys ? [
            { label: "Rename", onSelect: () => open({ type: "Rename", grant }) },
            { label: "Rotate", disabled: expired, onSelect: () => open({ type: "Rotate", grant }) },
            { type: "separator" },
            { label: "Revoke", onSelect: () => open({ type: "Revoke", grant }) },
          ] : [{ label: "Disconnect", onSelect: () => open({ type: "Disconnect", grant }) }]} /></td>
      </tr>;
    })}</tbody>
  </table></div>;
}

export function CredentialDialog({ action, close, refresh, agent, url }: {
  action: Action; close: () => void; refresh: () => void; agent: string; url: string;
}) {
  const { type } = action;
  const grant = action.type === "Create" ? undefined : action.grant;
  const [name, setName] = useState(grant?.name ?? (agent === "Other" ? "" : agent));
  const [days, setDays] = useState("0");
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const editing = type === "Create" || type === "Rename";
  const title = key ? "Save your API key" : type === "Disconnect" ? "Disconnect application" : type + " API key";
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || key) return;
    if (editing && !name.trim()) { setError("Enter a name for this key."); return; }
    setBusy(true);
    setError("");
    const id = grant?._id;
    const removing = type === "Revoke" || type === "Disconnect";
    const path = removing ? "/grants/" + id : type === "Create" ? "/keys" : "/keys/" + id + (type === "Rotate" ? "/rotate" : "");
    try {
      const res = await apiFetch("/auth/mcp" + path, {
        method: removing ? "DELETE" : type === "Rename" ? "PATCH" : "POST",
        body: editing ? JSON.stringify({ name: name.trim(), days: Number(days) || undefined }) : undefined,
      });
      if (!res.ok) {
        setError(res.status === 404 ? "This connection is no longer available. Close and refresh."
          : res.status === 403 ? "Check your workspace access before trying again." : "Could not save this change. Please try again.");
        return;
      }
      if (type === "Create" || type === "Rotate") {
        setKey((await res.json()).key);
      } else {
        showToast(type === "Rename" ? "Key renamed" : removing && type === "Revoke" ? "Access revoked" : "Application disconnected");
        close();
      }
      refresh();
    } catch {
      setError("Could not confirm the change. Refresh the list before retrying.");
    } finally { setBusy(false); }
  }
  return <Dialog width={460} open label={title} onOpenChange={next => { if (!next && !busy && !key) close(); }}>
    <form className={s.form} onSubmit={submit}>
      <h2>{title}</h2>
      {key ? <>
        <p>This is the only time you’ll see the key for <strong>{name.trim()}</strong>. Store it privately. Anyone with it can act as you.</p>
        <pre className={s.code} tabIndex={0}>{key}</pre>
        <div className={s.buttons}>
          <Button variant="secondary" onClick={() => copyToClipboard(key, "Key copied")}>Copy key</Button>
          {agent !== "Claude Desktop" && <Button variant="secondary" onClick={() =>
            copyToClipboard(configuration(agent, url, key), "Configuration copied")}>Copy {agent === "Other" ? "JSON" : agent} config</Button>}
        </div>
        {agent === "Codex" ? <p>Set NINEHAWK_API_KEY privately in your environment. The TOML references that variable.</p>
          : agent !== "Claude Desktop" && <p>The configuration includes your key. Keep it out of chat and source control.</p>}
        <div className={s.end}><Button variant="primary" size={32} onClick={close}>Done</Button></div>
      </> : <>
        {editing ? <>
          <label htmlFor="mcp-key-name">Key name</label>
          <Input id="mcp-key-name" autoFocus autoComplete="off" maxLength={80} value={name}
            placeholder="e.g. Work laptop" onChange={e => { setName(e.target.value); setError(""); }} />
          {type === "Create" && <>
            <div className={s.row}>Expiration
              <Select label="Expiration" value={days} onValueChange={setDays}
                options={["0","30","90","365"].map(value => ({ value, label: value === "0" ? "Never" : value + " days" }))} />
            </div>
            <p>This key follows your current permissions in all active workspaces, including future role changes.</p>
          </>}
        </> : <p><strong>{name}</strong> will lose access immediately. {type === "Rotate"
          ? "Replace the old key in your agent. The expiration date stays the same."
          : type === "Disconnect" ? "You can authorize the app again later." : "To reconnect, you’ll need a new key."}</p>}
        {error && <p role="alert">{error}</p>}
        <div className={s.end}>
          <Button size={32} disabled={busy} onClick={close}>Cancel</Button>
          <Button size={32} type="submit" variant="primary" disabled={busy}>
            {busy ? "Saving…" : type === "Create" ? "Create key" : type}
          </Button>
        </div>
      </>}
    </form>
  </Dialog>;
}

export type { Action };
