"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Toggle } from "@/components/ui/Toggle";
import { compact, gatewayJson, usd } from "@/lib/ai/gatewayApi";
import { PROVIDERS, PROVIDER_LABEL, type EgressReport, type GatewayStatus, type KillSwitch, type ProviderId } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

/** Spend so far, provider health, the egress address and the kill switches. */
export function StatusPanel({ status, reload }: { status: GatewayStatus; reload: () => Promise<void> }) {
  const [egress, setEgress] = useState<EgressReport>();
  const [checking, setChecking] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState(status.killSwitch.message ?? "");

  const unpriced = status.month.unpricedRequests;
  const noPrices = status.pricesConfigured === 0;

  async function checkEgress() {
    setChecking(true);
    setError("");
    try {
      setEgress(await gatewayJson<EgressReport>("POST", "/egress-check"));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setChecking(false);
    }
  }

  async function saveKill(next: KillSwitch) {
    setBusy(true);
    setError("");
    try {
      await gatewayJson("PUT", "/killswitch", { global: next.global, message: next.message?.trim() || undefined, providers: next.providers, users: next.users });
      showToast(next.global ? "All AI access is paused" : "Kill switch updated");
      await reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const kill = status.killSwitch;
  return (
    <div className={s.stack}>
      {(noPrices || unpriced > 0) && (
        <div className={s.warn} role="note">
          {noPrices
            ? "No model prices are set, so requests are counted but not costed and dollar budgets cannot stop anything yet. Add prices under “Model prices” below."
            : `${unpriced} request${unpriced === 1 ? "" : "s"} this month had no price or reported no usage, so spend is understated. Add the missing model prices, or check the Usage page for which models.`}
        </div>
      )}
      <div className={s.stats}>
        <div className={s.stat}><span>Spend today</span><strong>{usd(status.today.costUsd)}</strong><small>{status.today.requests} requests · {compact(status.today.tokens)} tokens</small></div>
        <div className={s.stat}><span>Spend this month</span><strong>{usd(status.month.costUsd)}</strong><small>{status.month.requests} requests · {compact(status.month.tokens)} tokens</small></div>
        <div className={s.stat}><span>Gateway</span><strong>v{status.version}</strong><small>{status.publicBaseUrl ?? "Public URL not set"}</small></div>
      </div>

      <div className={s.tableWrap}>
        <table className={s.table} aria-label="Providers">
          <thead><tr><th>Provider</th><th className={s.num}>Keys</th><th className={s.num}>Healthy</th><th className={s.num}>Cooling down</th><th className={s.num}>Rejected</th></tr></thead>
          <tbody>
            {PROVIDERS.map((id) => {
              const p = status.providers[id];
              return (
                <tr key={id}>
                  <td><strong>{PROVIDER_LABEL[id]}</strong></td>
                  <td className={s.num} data-label="Keys">{p.keys}</td>
                  <td className={s.num} data-label="Healthy"><span className={s.badge} data-tone={p.keys === 0 ? "idle" : p.healthy > 0 ? "good" : "bad"}>{p.keys === 0 ? "No key" : p.healthy}</span></td>
                  <td className={s.num} data-label="Cooling down">{p.coolingDown}</td>
                  <td className={s.num} data-label="Rejected">{p.authFailed}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <div className={s.panel}>
        <div className={s.row}>
          <div>
            <strong>Static egress address</strong>
            <p className={s.note}>
              {status.egress.proxyConfigured ? "Provider traffic leaves through the configured egress proxy." : "No egress proxy is configured: providers see the address this gateway runs from."}
              {status.egress.expectedIp ? ` Expected address: ${status.egress.expectedIp}.` : ""}
            </p>
          </div>
          <Button variant="secondary" disabled={checking} onClick={() => void checkEgress()}>{checking ? "Checking…" : "Check egress IP"}</Button>
        </div>
        {egress && (
          <p className={s.note} role="status">
            {egress.error
              ? `Could not determine the address: ${egress.error}`
              : <>Providers would see <strong>{egress.observedIp}</strong>. {egress.matches === true ? <span className={s.badge} data-tone="good">Matches expected</span> : egress.matches === false ? <span className={s.badge} data-tone="bad">Does not match {egress.expectedIp}</span> : "No expected address is configured to compare against."}</>}
          </p>
        )}
      </div>

      <div className={s.panel}>
        <strong>Kill switches</strong>
        <p className={s.note}>Stops requests immediately. People see your message instead of a model answer.</p>
        <div className={s.toggleRow}>
          <label>Pause all AI access</label>
          <Toggle aria-label="Pause all AI access" checked={kill.global} disabled={busy} onChange={(v) => void saveKill({ ...kill, message, global: v })} />
        </div>
        {PROVIDERS.map((id: ProviderId) => (
          <div className={s.toggleRow} key={id}>
            <label>Pause {PROVIDER_LABEL[id]}</label>
            <Toggle aria-label={`Pause ${PROVIDER_LABEL[id]}`} checked={kill.providers[id] === true} disabled={busy} onChange={(v) => void saveKill({ ...kill, message, providers: { ...kill.providers, [id]: v } })} />
          </div>
        ))}
        <div className={s.field}>
          <label htmlFor="kill-message">Message shown to people (optional)</label>
          <div className={s.buttons}>
            <Input id="kill-message" inputSize="sm" maxLength={300} value={message} placeholder="Paused for maintenance. Back at 14:00." onChange={(e) => setMessage(e.target.value)} style={{ flex: "1 1 260px" }} />
            <Button variant="secondary" disabled={busy || message === (kill.message ?? "")} onClick={() => void saveKill({ ...kill, message })}>Save message</Button>
          </div>
        </div>
        {kill.users.length > 0 && <p className={s.note}>{kill.users.length} {kill.users.length === 1 ? "person is" : "people are"} suspended. Manage them under “People & keys”.</p>}
      </div>
      {error && <p role="alert" className={s.error}>{error}</p>}
    </div>
  );
}
