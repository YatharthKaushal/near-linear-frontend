"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Input } from "@/components/ui/Input";
import { Menu } from "@/components/ui/Menu";
import { Select } from "@/components/ui/Select";
import { compact, gatewayJson, usd, when } from "@/lib/ai/gatewayApi";
import { PROVIDERS, PROVIDER_LABEL, type CredentialView, type ProviderId } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

type Action = { type: "add" } | { type: "edit" | "delete"; cred: CredentialView };

function state(c: CredentialView): { label: string; tone: "good" | "bad" | "idle" | "warn" } {
  if (c.status === "disabled") return { label: "Disabled", tone: "idle" };
  if (c.health === "auth_failed") return { label: "Rejected by provider", tone: "bad" };
  if (c.coolingDownUntil) return { label: `Cooling down until ${new Date(c.coolingDownUntil).toLocaleTimeString(undefined, { timeStyle: "short" })}`, tone: "warn" };
  return { label: "Healthy", tone: "good" };
}

export function ProviderKeys({ credentials, reload }: { credentials: CredentialView[]; reload: () => Promise<void> }) {
  const [action, setAction] = useState<Action>();

  async function test(c: CredentialView) {
    try {
      const r = await gatewayJson<{ ok: boolean; message: string }>("POST", `/credentials/${c.id}/test`);
      showToast(r.ok ? `${c.label}: working` : `${c.label}: ${r.message}`);
      await reload();
    } catch (e) {
      showToast(describeError(e));
    }
  }
  async function toggle(c: CredentialView) {
    try {
      await gatewayJson("PATCH", `/credentials/${c.id}`, { status: c.status === "active" ? "disabled" : "active" });
      showToast(c.status === "active" ? "Key disabled" : "Key enabled");
      await reload();
    } catch (e) {
      showToast(describeError(e));
    }
  }

  return (
    <div className={s.stack}>
      <div className={s.row}>
        <p className={s.note}>Company API keys from each provider's console. Add at least two per provider so a rate-limited key falls over to another. Keys are encrypted and can never be read back.</p>
        <Button size={32} variant="primary" onClick={() => setAction({ type: "add" })}>Add provider key</Button>
      </div>
      {credentials.length === 0 ? (
        <p className={s.empty}>No provider keys yet. Add an Anthropic, OpenAI or Google API key to start routing requests.</p>
      ) : (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Provider keys">
            <thead><tr><th>Key</th><th>Status</th><th className={s.num}>This month</th><th className={s.num}>Monthly cap</th><th>Last used</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {credentials.map((c) => {
                const st = state(c);
                return (
                  <tr key={c.id}>
                    <td><strong>{c.label}</strong><small>{PROVIDER_LABEL[c.provider]} · •••• {c.last4}</small></td>
                    <td data-label="Status"><span className={s.badge} data-tone={st.tone === "warn" ? undefined : st.tone}>{st.label}</span></td>
                    <td className={s.num} data-label="This month">{usd(c.month.costUsd)} · {compact(c.month.tokens)} tok</td>
                    <td className={s.num} data-label="Monthly cap">{c.spendCapUsd !== null ? usd(c.spendCapUsd) : c.tokenCap !== null ? `${compact(c.tokenCap)} tok` : "None"}</td>
                    <td data-label="Last used">{when(c.lastUsedAt)}</td>
                    <td>
                      <Menu align="end" trigger={<Button aria-label={`Manage ${c.label}`} size={28}>•••</Button>} items={[
                        { label: "Test key", onSelect: () => void test(c) },
                        { label: "Edit or rotate…", onSelect: () => setAction({ type: "edit", cred: c }) },
                        { label: c.status === "active" ? "Disable" : "Enable", onSelect: () => void toggle(c) },
                        { type: "separator" },
                        { label: "Delete…", onSelect: () => setAction({ type: "delete", cred: c }) },
                      ]} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {action && <KeyDialog action={action} close={() => setAction(undefined)} done={reload} />}
    </div>
  );
}

function KeyDialog({ action, close, done }: { action: Action; close: () => void; done: () => Promise<void> }) {
  const cred = action.type === "add" ? undefined : action.cred;
  const [provider, setProvider] = useState<ProviderId>("anthropic");
  const [label, setLabel] = useState(cred?.label ?? "");
  const [secret, setSecret] = useState("");
  const [spend, setSpend] = useState(cred?.spendCapUsd != null ? String(cred.spendCapUsd) : "");
  const [tokens, setTokens] = useState(cred?.tokenCap != null ? String(cred.tokenCap) : "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError("");
    try {
      if (action.type === "delete") {
        await gatewayJson("DELETE", `/credentials/${action.cred.id}`);
        showToast("Provider key deleted");
      } else {
        if (!label.trim()) throw new Error("Enter a name for this key, such as “Claude team key 1”.");
        const caps = {
          spendCapUsd: spend.trim() === "" ? null : Number(spend),
          tokenCap: tokens.trim() === "" ? null : Math.round(Number(tokens)),
        };
        if ((caps.spendCapUsd !== null && !(caps.spendCapUsd >= 0)) || (caps.tokenCap !== null && !(caps.tokenCap >= 0))) throw new Error("Caps must be positive numbers, or empty for no cap.");
        if (action.type === "add") {
          if (!secret.trim()) throw new Error("Paste the API key.");
          await gatewayJson("POST", "/credentials", { provider, label: label.trim(), secret: secret.trim(), ...caps });
          showToast("Provider key added");
        } else {
          await gatewayJson("PATCH", `/credentials/${action.cred.id}`, { label: label.trim(), ...caps, ...(secret.trim() ? { secret: secret.trim() } : {}) });
          showToast(secret.trim() ? "Key rotated" : "Key updated");
        }
      }
      await done();
      close();
    } catch (e) {
      setError(e instanceof Error ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const title = action.type === "add" ? "Add provider key" : action.type === "edit" ? "Edit provider key" : "Delete provider key";
  return (
    <Dialog width={480} open label={title} onOpenChange={(next) => { if (!next && !busy) close(); }}>
      <form className={s.form} onSubmit={(e) => void submit(e)}>
        <h2>{title}</h2>
        {action.type === "delete" ? (
          <p><strong>{action.cred.label}</strong> ({PROVIDER_LABEL[action.cred.provider]}, •••• {action.cred.last4}) will stop being used immediately. Revoke it at the provider as well if it should not work anywhere.</p>
        ) : (
          <>
            {action.type === "add" && (
              <div className={s.field}>
                <label>Provider</label>
                <Select label="Provider" value={provider} onValueChange={(v) => setProvider(v as ProviderId)} options={PROVIDERS.map((id) => ({ value: id, label: PROVIDER_LABEL[id] }))} />
              </div>
            )}
            <div className={s.field}>
              <label htmlFor="pk-label">Name</label>
              <Input id="pk-label" autoFocus autoComplete="off" maxLength={80} value={label} placeholder="Claude team key 1" onChange={(e) => setLabel(e.target.value)} />
            </div>
            <div className={s.field}>
              <label htmlFor="pk-secret">{action.type === "add" ? "API key" : "New API key (leave empty to keep the current one)"}</label>
              <Input id="pk-secret" type="password" autoComplete="new-password" spellCheck={false} value={secret} placeholder={action.type === "add" ? "sk-ant-…  /  sk-…  /  AIza…" : "Paste to rotate"} onChange={(e) => setSecret(e.target.value)} />
              <p>Use an API key from the provider's console. Subscription logins (Claude Pro/Max, ChatGPT, Antigravity) are not accepted and cannot be shared through the gateway.</p>
            </div>
            <div className={s.fields}>
              <div className={s.field}><label htmlFor="pk-spend">Monthly spend cap (USD)</label><Input id="pk-spend" inputMode="decimal" value={spend} placeholder="No cap" onChange={(e) => setSpend(e.target.value)} /></div>
              <div className={s.field}><label htmlFor="pk-tokens">Monthly token cap</label><Input id="pk-tokens" inputMode="numeric" value={tokens} placeholder="No cap" onChange={(e) => setTokens(e.target.value)} /></div>
            </div>
          </>
        )}
        {error && <p role="alert">{error}</p>}
        <div className={s.end}>
          <Button size={32} disabled={busy} onClick={close}>Cancel</Button>
          <Button size={32} type="submit" variant="primary" disabled={busy}>{busy ? "Saving…" : action.type === "add" ? "Add key" : action.type === "edit" ? "Save" : "Delete"}</Button>
        </div>
      </form>
    </Dialog>
  );
}
