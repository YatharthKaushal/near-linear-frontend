"use client";

import { useState } from "react";
import { observer } from "mobx-react-lite";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { gatewayJson, usd } from "@/lib/ai/gatewayApi";
import type { AutoRoute, RoutingGroup } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { useDirectory } from "./directory";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

const ROUTE_LABEL: Record<string, string> = {
  openai: "Answered by OpenAI",
  shadow: "Would have gone to OpenAI",
  claude: "Kept on Claude",
  fallback: "OpenAI failed, Claude answered",
  classifier: "Reading the prompt",
};

/** The prompt router: which simple prompts typed in Claude Code an OpenAI model may answer, and what that saved. */
function AutoRoutingInner({ config, results, reload }: { config: AutoRoute; results: RoutingGroup[]; reload: () => Promise<void> }) {
  const dir = useDirectory();
  const [draft, setDraft] = useState(config);
  const [context, setContext] = useState(String(config.maxContextTokens));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (p: Partial<AutoRoute>) => setDraft((d) => ({ ...d, ...p }));
  const outsiders = dir.people.filter((p) => !draft.users.includes(p.id));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const classifier = draft.classifier?.model.trim() ? { ...draft.classifier, model: draft.classifier.model.trim() } : null;
      await gatewayJson("PUT", "/autoroute", { ...draft, model: draft.model.trim(), classifier, maxContextTokens: Number(context) });
      showToast("Automatic routing saved");
      await reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const sum = (route: string, field: "comparedCostUsd" | "altCostUsd" | "costUsd") => results.filter((r) => r.route === route).reduce((n, r) => n + r[field], 0);
  const saved = sum("openai", "altCostUsd") - sum("openai", "comparedCostUsd");
  const wouldSave = sum("shadow", "comparedCostUsd") - sum("shadow", "altCostUsd");
  const reading = sum("classifier", "costUsd");

  return (
    <div className={s.stack}>
      <div className={s.panel}>
        <strong>Send simple prompts to OpenAI</strong>
        <p className={s.note}>
          People keep typing in Claude Code. The gateway reads each prompt, and a simple one can be answered by a cheaper OpenAI model; everything else stays on Claude, and so does anything that fails. A routed prompt sends that conversation, including code in it, to OpenAI. Start a prompt with <code>codex:</code> or <code>claude:</code> to choose yourself.
        </p>
        <div className={s.fields}>
          <div className={s.field}><label>Mode</label><Select label="Mode" value={draft.mode} onValueChange={(v) => patch({ mode: v as AutoRoute["mode"] })} options={[{ value: "off", label: "Off" }, { value: "shadow", label: "Measure only (Claude still answers)" }, { value: "on", label: "On" }]} /></div>
          <div className={s.field}><label htmlFor="ar-model">OpenAI model for simple prompts</label><Input id="ar-model" inputSize="sm" value={draft.model} placeholder="needs a price under Model prices" onChange={(e) => patch({ model: e.target.value })} /></div>
          <div className={s.field}><label>Its reasoning effort</label><Select label="Reasoning effort" value={draft.reasoningEffort ?? "none"} onValueChange={(v) => patch({ reasoningEffort: v === "none" ? null : (v as AutoRoute["reasoningEffort"]) })} options={[{ value: "minimal", label: "Minimal" }, { value: "low", label: "Low" }, { value: "medium", label: "Medium" }, { value: "high", label: "High" }, { value: "none", label: "Not a reasoning model" }]} /></div>
        </div>
        <div className={s.fields}>
          <div className={s.field}><label>Who reads the prompt</label><Select label="Who reads the prompt" value={draft.classifier?.provider ?? "rules"} onValueChange={(v) => patch({ classifier: v === "rules" ? null : { provider: v as "anthropic" | "openai", model: draft.classifier?.model ?? "" } })} options={[{ value: "rules", label: "Keyword rules (free)" }, { value: "anthropic", label: "A small Claude model" }, { value: "openai", label: "A small OpenAI model" }]} /></div>
          {draft.classifier && <div className={s.field}><label htmlFor="ar-reader">Small model</label><Input id="ar-reader" inputSize="sm" value={draft.classifier.model} onChange={(e) => patch({ classifier: { provider: draft.classifier!.provider, model: e.target.value } })} /></div>}
          <div className={s.field}><label htmlFor="ar-context">Keep on Claude above (tokens)</label><Input id="ar-context" inputSize="sm" inputMode="numeric" value={context} onChange={(e) => setContext(e.target.value)} /></div>
        </div>
        <div className={s.fields}>
          <div className={s.field}><label>Applies to</label><Select label="Applies to" value={draft.everyone ? "all" : "some"} onValueChange={(v) => patch({ everyone: v === "all" })} options={[{ value: "some", label: "Chosen people" }, { value: "all", label: "Everyone" }]} /></div>
          {!draft.everyone && outsiders.length > 0 && <div className={s.field}><label>Add a person</label><Select label="Add a person" placeholder="Choose a person" value="" onValueChange={(id) => patch({ users: [...draft.users, id] })} options={outsiders.map((p) => ({ value: p.id, label: p.displayName }))} /></div>}
        </div>
        {!draft.everyone && (
          <div className={s.buttons}>
            {draft.users.length === 0 ? <span className={s.note}>Nobody yet, so nothing is routed.</span> : draft.users.map((id) => (
              <Button key={id} size={24} aria-label={`Remove ${dir.personName(id)}`} onClick={() => patch({ users: draft.users.filter((u) => u !== id) })}>{dir.personName(id)} ✕</Button>
            ))}
          </div>
        )}
        {error && <p role="alert" className={s.error}>{error}</p>}
        <div className={s.buttons}><Button variant="primary" size={32} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save automatic routing"}</Button></div>
      </div>
      {results.length > 0 && (
        <>
          <div className={s.stats}>
            <div className={s.stat}><span>Estimated saving, 30 days</span><strong>{usd(saved)}</strong><small>on prompts OpenAI answered</small></div>
            <div className={s.stat}><span>Would have saved</span><strong>{usd(wouldSave)}</strong><small>while measuring only</small></div>
            <div className={s.stat}><span>Cost of reading prompts</span><strong>{usd(reading)}</strong><small>not taken off the savings</small></div>
          </div>
          <p className={s.note}>An estimate: it prices the same tokens on the other model. If the cheaper model needs more steps or a redo, the real saving is smaller.</p>
          <div className={s.tableWrap}>
            <table className={s.table} aria-label="Routing results">
              <thead><tr><th>What happened</th><th>Why</th><th className={s.num}>Requests</th><th className={s.num}>Cost</th><th className={s.num}>On the other model</th></tr></thead>
              <tbody>{results.map((r) => (
                <tr key={`${r.route} ${r.reason}`}>
                  <td><strong>{ROUTE_LABEL[r.route] ?? r.route}</strong></td>
                  <td data-label="Why"><small>{r.reason}</small></td>
                  <td className={s.num} data-label="Requests">{r.requests.toLocaleString()}</td>
                  <td className={s.num} data-label="Cost">{usd(r.costUsd)}</td>
                  <td className={s.num} data-label="On the other model">{r.compared > 0 ? usd(r.altCostUsd) : "–"}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}
export const AutoRouting = observer(AutoRoutingInner);
