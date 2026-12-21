"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { gatewayJson } from "@/lib/ai/gatewayApi";
import { PROVIDERS, PROVIDER_LABEL, type Policy, type ProviderId, type Target } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

const lines = (text: string): string[] => text.split("\n").map((l) => l.trim()).filter(Boolean);
const mapToText = (m: Record<string, string>): string => Object.entries(m).map(([a, b]) => `${a} -> ${b}`).join("\n");

function parseMap(text: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const line of lines(text)) {
    const m = /^(.+?)\s*(?:->|→|=>|=)\s*(.+)$/.exec(line);
    if (!m) throw new Error(`“${line}” should look like:  old-model -> new-model`);
    out[m[1]!.trim()] = m[2]!.trim();
  }
  return out;
}

interface AliasDraft { name: string; targets: Target[]; degradeTo: string }

/** Routing aliases for the Flow agent, and the model rules that apply to Claude Code, Codex and other coding clients. */
export function Routing({ policy, reload }: { policy: Policy; reload: () => Promise<void> }) {
  const [aliases, setAliases] = useState<AliasDraft[]>(() =>
    Object.entries(policy.agent.aliases).map(([name, a]) => ({ name, targets: a.targets.map((t) => ({ ...t })), degradeTo: policy.agent.degrade[name] ?? "" })),
  );
  const [defaultAlias, setDefaultAlias] = useState(policy.agent.defaultAlias);
  const [strategy, setStrategy] = useState(policy.agent.strategy);
  const [allowed, setAllowed] = useState(policy.allowedModels.join("\n"));
  const [denied, setDenied] = useState(policy.deniedModels.join("\n"));
  const [rewrites, setRewrites] = useState(mapToText(policy.rewrites));
  const [degradeRewrites, setDegradeRewrites] = useState(mapToText(policy.degradeRewrites));
  const [newAlias, setNewAlias] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const patchAlias = (i: number, patch: Partial<AliasDraft>) => setAliases((list) => list.map((a, j) => (j === i ? { ...a, ...patch } : a)));
  const patchTarget = (i: number, k: number, patch: Partial<Target>) =>
    patchAlias(i, { targets: aliases[i]!.targets.map((t, j) => (j === k ? { ...t, ...patch } : t)) });

  async function save() {
    setBusy(true);
    setError("");
    try {
      const names = aliases.map((a) => a.name);
      if (!names.includes(defaultAlias)) throw new Error("Pick a default alias that exists.");
      const aliasMap: Policy["agent"]["aliases"] = {};
      const degrade: Record<string, string> = {};
      for (const a of aliases) {
        if (a.targets.length === 0 || a.targets.some((t) => !t.model.trim())) throw new Error(`Alias “${a.name}” needs at least one model, and no empty model names.`);
        aliasMap[a.name] = { targets: a.targets.map((t) => ({ provider: t.provider, model: t.model.trim() })) };
        if (a.degradeTo) degrade[a.name] = a.degradeTo;
      }
      const next: Policy = {
        ...policy,
        allowedModels: lines(allowed),
        deniedModels: lines(denied),
        rewrites: parseMap(rewrites),
        degradeRewrites: parseMap(degradeRewrites),
        agent: { defaultAlias, strategy, aliases: aliasMap, degrade },
      };
      await gatewayJson("PUT", "/policy", next);
      showToast("Routing saved");
      await reload();
    } catch (e) {
      setError(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }

  function addAlias() {
    const name = newAlias.trim();
    if (!name) return;
    if (aliases.some((a) => a.name === name)) {
      setError(`There is already an alias called “${name}”.`);
      return;
    }
    setError("");
    setAliases((list) => [...list, { name, targets: [{ provider: "anthropic", model: "" }], degradeTo: "" }]);
    setNewAlias("");
  }

  return (
    <div className={s.stack}>
      <div className={s.panel}>
        <strong>Flow agent models</strong>
        <p className={s.note}>
          People pick an alias (for example <code>flow/balanced</code>) and the gateway chooses the model. Targets are tried in order, or cheapest first, and a failure before any text appears moves to the next one, including across providers. Model names are whatever your provider currently calls them.
        </p>
        <div className={s.fields}>
          <div className={s.field}>
            <label>Default alias</label>
            <Select label="Default alias" value={defaultAlias} onValueChange={setDefaultAlias} options={aliases.map((a) => ({ value: a.name, label: a.name }))} />
          </div>
          <div className={s.field}>
            <label>Order of models</label>
            <Select label="Order of models" value={strategy} onValueChange={(v) => setStrategy(v as "priority" | "cost")} options={[{ value: "priority", label: "As listed" }, { value: "cost", label: "Cheapest priced first" }]} />
          </div>
        </div>
        {aliases.map((a, i) => (
          <div className={s.alias} key={a.name}>
            <div className={s.row}>
              <strong>{a.name}</strong>
              <Button size={24} disabled={a.name === defaultAlias} onClick={() => setAliases((list) => list.filter((_, j) => j !== i))}>Remove alias</Button>
            </div>
            {a.targets.map((t, k) => (
              <div className={s.target} key={k}>
                <Select label="Provider" value={t.provider} onValueChange={(v) => patchTarget(i, k, { provider: v as ProviderId })} options={PROVIDERS.map((id) => ({ value: id, label: PROVIDER_LABEL[id] }))} />
                <Input inputSize="sm" aria-label="Model name" value={t.model} placeholder="model name" onChange={(e) => patchTarget(i, k, { model: e.target.value })} />
                <Button size={24} aria-label="Remove model" disabled={a.targets.length === 1} onClick={() => patchAlias(i, { targets: a.targets.filter((_, j) => j !== k) })}>✕</Button>
              </div>
            ))}
            <div className={s.row}>
              <Button size={24} variant="secondary" onClick={() => patchAlias(i, { targets: [...a.targets, { provider: "anthropic", model: "" }] })}>Add fallback model</Button>
              <div className={s.buttons}>
                <span className={s.note}>Past a soft budget, use:</span>
                <Select label={`Cheaper alias for ${a.name}`} value={a.degradeTo || "none"} onValueChange={(v) => patchAlias(i, { degradeTo: v === "none" ? "" : v })}
                  options={[{ value: "none", label: "No change" }, ...aliases.filter((o) => o.name !== a.name).map((o) => ({ value: o.name, label: o.name }))]} />
              </div>
            </div>
          </div>
        ))}
        <div className={s.buttons}>
          <Input inputSize="sm" aria-label="New alias name" value={newAlias} placeholder="flow/review" onChange={(e) => setNewAlias(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addAlias(); } }} style={{ flex: "1 1 200px" }} />
          <Button variant="secondary" disabled={!newAlias.trim()} onClick={addAlias}>Add alias</Button>
        </div>
      </div>

      <div className={s.panel}>
        <strong>Rules for coding clients</strong>
        <p className={s.note}>Apply to Claude Code, Codex and any tool using a personal key. One model name or prefix per line (<code>claude-opus</code> matches every model starting with it). If a rule is set and a request does not say which model it is for, it is refused. A rewrite sends the request to a different model, which can fail if that model lacks a feature the client asked for.</p>
        <div className={s.fields}>
          <div className={s.field}><label htmlFor="r-allowed">Only allow (empty = all)</label><textarea id="r-allowed" className={s.textarea} value={allowed} onChange={(e) => setAllowed(e.target.value)} spellCheck={false} /></div>
          <div className={s.field}><label htmlFor="r-denied">Always block</label><textarea id="r-denied" className={s.textarea} value={denied} onChange={(e) => setDenied(e.target.value)} spellCheck={false} /></div>
        </div>
        <div className={s.fields}>
          <div className={s.field}><label htmlFor="r-rewrites">Rewrite  (old -&gt; new)</label><textarea id="r-rewrites" className={s.textarea} value={rewrites} onChange={(e) => setRewrites(e.target.value)} spellCheck={false} placeholder="claude-opus-5-5 -> claude-sonnet-5-5" /></div>
          <div className={s.field}><label htmlFor="r-degrade">Rewrite past a soft budget</label><textarea id="r-degrade" className={s.textarea} value={degradeRewrites} onChange={(e) => setDegradeRewrites(e.target.value)} spellCheck={false} placeholder="claude-sonnet-5-5 -> claude-haiku-5-5" /></div>
        </div>
      </div>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <div className={s.buttons}>
        <Button variant="primary" size={32} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save routing"}</Button>
      </div>
    </div>
  );
}
