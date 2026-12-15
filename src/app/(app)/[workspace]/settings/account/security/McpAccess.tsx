"use client";

import { useCallback, useEffect, useState } from "react";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings/SettingsPage";
import { Button } from "@/components/ui/Button";
import { apiFetch } from "@/lib/auth/AuthContext";
import styles from "@/components/settings/settings.module.css";

interface Grant {
  _id: string;
  name: string;
  kind: "key" | "oauth";
  createdAt: string;
  lastUsedAt?: string;
}

export function McpAccess() {
  const [grants, setGrants] = useState<Grant[]>([]);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [endpoint, setEndpoint] = useState("");
  const load = useCallback(async () => {
    const res = await apiFetch("/auth/mcp/grants");
    if (!res.ok) throw new Error();
    setGrants((await res.json()).data);
  }, []);

  useEffect(() => {
    setEndpoint(window.location.origin + "/api/mcp");
    void load().catch(() => setMessage("Could not load MCP connections."));
  }, [load]);

  async function change(grant?: Grant) {
    const name = grant ? "" : window.prompt("Name this API key", "Claude")?.trim();
    if (grant ? !window.confirm("Revoke access for " + grant.name + "?") : !name) return;
    setBusy(true);
    setKey("");
    setMessage("");
    try {
      const res = grant
        ? await apiFetch("/auth/mcp/grants/" + grant._id, { method: "DELETE" })
        : await apiFetch("/auth/mcp/keys", { method: "POST", body: JSON.stringify({ name }) });
      if (!res.ok) throw new Error();
      if (!grant) setKey((await res.json()).key);
      await load();
    } catch {
      setMessage("Could not update MCP connections. Refresh to check their status.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <SettingsSection id="api" title="MCP access"
      description="Connect with your PMS login or a personal key. Both use your current permissions in all active workspaces.">
      <SettingsCard>
        <SettingsRow label="Server URL" description={endpoint}
          control={<Button variant="secondary" size={32} onClick={() => {
            void navigator.clipboard.writeText(endpoint).then(() => setMessage("URL copied."), () => setMessage("Select the URL to copy it."));
          }}>Copy URL</Button>} />
        <SettingsRow label="Personal API keys" description="Choose API key and send it as Authorization: Bearer. Keep the key private."
          control={<Button variant="secondary" size={32} disabled={busy || !!key} onClick={() => void change()}>Generate API key</Button>} />
        {key && <SettingsRow label="Copy now. This key is shown only once."
          description={<code style={{overflowWrap:"anywhere", userSelect:"all"}}>{key}</code>}
          control={<><Button size={32} variant="secondary" onClick={() => {
            void navigator.clipboard.writeText(key).then(() => setMessage("Key copied."), () => setMessage("Select the key to copy it."));
          }}>Copy</Button><Button size={32} variant="secondary" onClick={() => setKey("")}>Done</Button></>} />}
        {(["key", "oauth"] as const).map(kind => (
          <div key={kind}>
            {kind === "oauth" && <SettingsRow label="Authorized applications"
              description="For browser sign-in, choose OAuth and automatic registration in your connector." control={null} />}
            {grants.filter(g => g.kind === kind).map(g => (
              <SettingsRow key={g._id} label={g.name}
                description={"Created " + new Date(g.createdAt).toLocaleDateString() + (g.lastUsedAt ? " · Last used " + new Date(g.lastUsedAt).toLocaleString() : " · Never used")}
                control={<Button variant="secondary" size={32} disabled={busy} onClick={() => void change(g)}>
                  {kind === "key" ? "Revoke" : "Disconnect"}
                </Button>} />
            ))}
          </div>
        ))}
      </SettingsCard>
      {message && <p role="status" className={styles.rowLabel}>{message}</p>}
    </SettingsSection>
  );
}
