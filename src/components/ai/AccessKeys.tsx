"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { compact, gatewayJson, usd, when } from "@/lib/ai/gatewayApi";
import type { CreatedKey, KeyView, MyUsage } from "@/lib/ai/types";
import { copyToClipboard, showToast } from "@/lib/toast";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

export const CLIENTS = ["Claude Code", "Codex", "Gemini CLI"] as const;
export type Client = (typeof CLIENTS)[number];

/** Connection settings for each coding client. `key` is the real key only inside the one-time dialog. */
export function clientConfig(client: Client, baseUrl: string, key: string): string {
  const base = baseUrl.replace(/\/+$/, "");
  if (client === "Claude Code") {
    return [`export ANTHROPIC_BASE_URL=${base}/anthropic`, `export ANTHROPIC_AUTH_TOKEN=${key}`].join("\n");
  }
  if (client === "Codex") {
    return [
      "# ~/.codex/config.toml",
      'model_provider = "ninehawk"',
      "",
      "[model_providers.ninehawk]",
      'name = "Ninehawk AI gateway"',
      `base_url = "${base}/openai/v1"`,
      'env_key = "NINEHAWK_AI_KEY"',
      'wire_api = "responses"',
      "",
      "# and in your shell:",
      `export NINEHAWK_AI_KEY=${key}`,
    ].join("\n");
  }
  return [`export GOOGLE_GEMINI_BASE_URL=${base}/google`, `export GEMINI_API_KEY=${key}`, "# Not yet tested with Gemini CLI."].join("\n");
}

const EXPIRY = [
  { value: "30", label: "30 days" },
  { value: "90", label: "90 days" },
  { value: "180", label: "180 days" },
  { value: "365", label: "1 year" },
];

export function MyKeys({ keys, baseUrl, reload }: { keys: KeyView[]; baseUrl: string | null; reload: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [revoking, setRevoking] = useState<KeyView>();

  return (
    <div className={s.stack}>
      <div className={s.row}>
        <p className={s.note}>One key per tool or machine. A key acts as you and is counted against your budget. It is shown once, so store it in a password manager or your shell profile.</p>
        <Button size={32} variant="primary" onClick={() => setCreating(true)}>Create key</Button>
      </div>
      {keys.length === 0 ? (
        <p className={s.empty}>You have no keys. Create one to use Claude Code or Codex through the company gateway.</p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Your gateway keys">
            <thead><tr><th>Key</th><th>Created</th><th>Last used</th><th>Expires</th><th>Status</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {keys.map((k) => (
                <tr key={k.id}>
                  <td><strong>{k.name}</strong><small>{k.prefix}…{k.last4}</small></td>
                  <td data-label="Created">{when(k.createdAt)}</td>
                  <td data-label="Last used">{when(k.lastUsedAt)}</td>
                  <td data-label="Expires">{k.expiresAt ? when(k.expiresAt) : "Never"}</td>
                  <td data-label="Status"><span className={s.badge} data-tone={k.active ? "good" : "idle"}>{k.revokedAt ? "Revoked" : k.active ? "Active" : "Expired"}</span></td>
                  <td>{k.revokedAt === null && <Button size={24} onClick={() => setRevoking(k)}>Revoke</Button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {creating && <CreateDialog baseUrl={baseUrl} close={() => setCreating(false)} done={reload} />}
      {revoking && <RevokeDialog k={revoking} close={() => setRevoking(undefined)} done={reload} />}
    </div>
  );
}

function CreateDialog({ baseUrl, close, done }: { baseUrl: string | null; close: () => void; done: () => Promise<void> }) {
  const [name, setName] = useState("");
  const [days, setDays] = useState("90");
  const [client, setClient] = useState<Client>("Claude Code");
  const [created, setCreated] = useState<CreatedKey>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy || created) return;
    if (!name.trim()) {
      setError("Give the key a name, such as “Work laptop”.");
      return;
    }
    setBusy(true);
    setError("");
    try {
      setCreated(await gatewayJson<CreatedKey>("POST", "/keys", { name: name.trim(), expiresInDays: Number(days) }));
      await done();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog width={500} open label={created ? "Save your key" : "Create a gateway key"} onOpenChange={(next) => { if (!next && !busy) close(); }}>
      <form className={s.form} onSubmit={(e) => void submit(e)}>
        <h2>{created ? "Save your key" : "Create a gateway key"}</h2>
        {created ? (
          <>
            <p>This is the only time you'll see the key for <strong>{created.name}</strong>. Anyone with it can spend the company's AI budget as you.</p>
            <pre className={s.code} tabIndex={0}>{created.key}</pre>
            <Button variant="secondary" onClick={() => void copyToClipboard(created.key, "Key copied")}>Copy key</Button>
            {baseUrl ? (
              <>
                <div className={s.field}>
                  <label>Set up</label>
                  <Select label="Client" value={client} onValueChange={(v) => setClient(v as Client)} options={CLIENTS.map((c) => ({ value: c, label: c }))} />
                </div>
                <pre className={s.code} tabIndex={0}>{clientConfig(client, baseUrl, created.key)}</pre>
                <Button variant="secondary" onClick={() => void copyToClipboard(clientConfig(client, baseUrl, created.key), "Setup copied")}>Copy {client} setup</Button>
              </>
            ) : (
              <p className={s.warn}>The gateway's public URL is not set yet, so setup snippets are unavailable. Ask an admin to set PUBLIC_BASE_URL on the gateway.</p>
            )}
            <div className={s.end}><Button size={32} variant="primary" onClick={close}>Done</Button></div>
          </>
        ) : (
          <>
            <div className={s.field}>
              <label htmlFor="gk-name">Name</label>
              <Input id="gk-name" autoFocus autoComplete="off" maxLength={80} value={name} placeholder="Work laptop" onChange={(e) => { setName(e.target.value); setError(""); }} />
            </div>
            <div className={s.field}>
              <label>Expires after</label>
              <Select label="Expires after" value={days} onValueChange={setDays} options={EXPIRY} />
            </div>
            {error && <p role="alert">{error}</p>}
            <div className={s.end}>
              <Button size={32} disabled={busy} onClick={close}>Cancel</Button>
              <Button size={32} type="submit" variant="primary" disabled={busy}>{busy ? "Creating…" : "Create key"}</Button>
            </div>
          </>
        )}
      </form>
    </Dialog>
  );
}

function RevokeDialog({ k, close, done }: { k: KeyView; close: () => void; done: () => Promise<void> }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    try {
      await gatewayJson("DELETE", `/keys/${k.id}`);
      showToast("Key revoked");
      await done();
      close();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <Dialog width={440} open label="Revoke key" onOpenChange={(next) => { if (!next && !busy) close(); }}>
      <form className={s.form} onSubmit={(e) => void submit(e)}>
        <h2>Revoke key</h2>
        <p><strong>{k.name}</strong> stops working immediately. Tools using it will need a new key.</p>
        {error && <p role="alert">{error}</p>}
        <div className={s.end}>
          <Button size={32} disabled={busy} onClick={close}>Cancel</Button>
          <Button size={32} type="submit" variant="primary" disabled={busy}>{busy ? "Revoking…" : "Revoke"}</Button>
        </div>
      </form>
    </Dialog>
  );
}

export function ClientSetup({ baseUrl }: { baseUrl: string | null }) {
  const [client, setClient] = useState<Client>("Claude Code");
  if (!baseUrl) return <div className={s.warn}>The gateway's public URL is not set yet, so setup snippets are unavailable. Ask an admin to set PUBLIC_BASE_URL on the gateway.</div>;
  const snippet = clientConfig(client, baseUrl, "<your key>");
  return (
    <div className={s.panel}>
      <div className={s.row}>
        <Select label="Client" value={client} onValueChange={(v) => setClient(v as Client)} options={CLIENTS.map((c) => ({ value: c, label: c }))} />
        <Button size={28} variant="secondary" onClick={() => void copyToClipboard(snippet, "Copied")}>Copy</Button>
      </div>
      <pre className={s.code} tabIndex={0}>{snippet}</pre>
      <p className={s.note}>Replace <code>&lt;your key&gt;</code> with a key from above. Requests then go to the company's provider keys instead of anyone's personal login.</p>
    </div>
  );
}

export function MyUsagePanel({ usage }: { usage: MyUsage }) {
  return (
    <div className={s.stack}>
      <div className={s.stats}>
        <div className={s.stat}><span>Today</span><strong>{usd(usage.today.costUsd)}</strong><small>{usage.today.requests} requests · {compact(usage.today.tokens)} tokens</small></div>
        <div className={s.stat}><span>This month</span><strong>{usd(usage.month.costUsd)}</strong><small>{usage.month.requests} requests · {compact(usage.month.tokens)} tokens</small></div>
      </div>
      {usage.month.unpricedRequests > 0 && <p className={s.note}>{usage.month.unpricedRequests} request{usage.month.unpricedRequests === 1 ? "" : "s"} could not be priced, so the dollar figures may be low.</p>}
      {usage.budgets.map((b) => {
        const ratio = b.limitUsd !== null && b.limitUsd > 0 ? b.usedUsd / b.limitUsd : b.limitTokens !== null && b.limitTokens > 0 ? b.usedTokens / b.limitTokens : 0;
        const level = ratio >= 1 ? "hard" : ratio >= b.softPct / 100 ? "soft" : "ok";
        return (
          <div className={s.panel} key={`${b.scope}-${b.period}`}>
            <div className={s.row}>
              <strong>{b.scope === "user" ? "Your" : b.scope === "team" ? "Team" : "Workspace"} {b.period === "day" ? "daily" : "monthly"} budget</strong>
              <span className={s.note}>{[b.limitUsd !== null ? `${usd(b.usedUsd)} of ${usd(b.limitUsd)}` : "", b.limitTokens !== null ? `${compact(b.usedTokens)} of ${compact(b.limitTokens)} tokens` : ""].filter(Boolean).join(" · ")}</span>
            </div>
            <div className={s.meter} data-level={level} role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(100, Math.round(ratio * 100))}><i style={{ width: `${Math.min(100, ratio * 100)}%` }} /></div>
            {level === "soft" && <p className={s.note}>You're past {b.softPct}%: some requests may be answered by a cheaper model.</p>}
            {level === "hard" && <p className={s.note}>This budget is used up. Ask an admin to raise it.</p>}
          </div>
        );
      })}
      {usage.byModel.length > 0 && (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Your usage by model">
            <thead><tr><th>Model</th><th className={s.num}>Requests</th><th className={s.num}>Tokens</th><th className={s.num}>Cost</th></tr></thead>
            <tbody>{usage.byModel.map((g) => (
              <tr key={g.key}><td><strong>{g.key}</strong></td><td className={s.num} data-label="Requests">{g.requests}</td><td className={s.num} data-label="Tokens">{compact(g.tokens)}</td><td className={s.num} data-label="Cost">{usd(g.costUsd)}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
