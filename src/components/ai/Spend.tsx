"use client";

import { useState } from "react";
import { observer } from "mobx-react-lite";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { Select } from "@/components/ui/Select";
import { compact, gatewayJson, usd } from "@/lib/ai/gatewayApi";
import type { Budget, Prices } from "@/lib/ai/types";
import { showToast } from "@/lib/toast";
import { fillFromPmsTeams, useDirectory } from "./directory";
import { describeError } from "./GatewayGate";
import s from "./ai.module.css";

interface PriceRow { model: string; input: string; output: string; cacheRead: string; cacheWrite: string }
const num = (t: string): number | undefined => (t.trim() === "" ? undefined : Number(t));

export function PricesEditor({ prices, reload }: { prices: Prices; reload: () => Promise<void> }) {
  const [rows, setRows] = useState<PriceRow[]>(() =>
    Object.entries(prices).map(([model, p]) => ({ model, input: String(p.inputPerMTok), output: String(p.outputPerMTok), cacheRead: p.cacheReadPerMTok === undefined ? "" : String(p.cacheReadPerMTok), cacheWrite: p.cacheWritePerMTok === undefined ? "" : String(p.cacheWritePerMTok) })),
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const patch = (i: number, p: Partial<PriceRow>) => setRows((list) => list.map((r, j) => (j === i ? { ...r, ...p } : r)));

  async function save() {
    setBusy(true);
    setError("");
    try {
      const out: Prices = {};
      for (const r of rows) {
        if (!r.model.trim()) continue;
        const input = num(r.input);
        const output = num(r.output);
        if (input === undefined || output === undefined || !(input >= 0) || !(output >= 0)) throw new Error(`Set an input and an output price for “${r.model}”.`);
        const cacheRead = num(r.cacheRead);
        const cacheWrite = num(r.cacheWrite);
        if ((cacheRead !== undefined && !(cacheRead >= 0)) || (cacheWrite !== undefined && !(cacheWrite >= 0))) throw new Error(`Cache prices for “${r.model}” must be numbers.`);
        out[r.model.trim()] = { inputPerMTok: input, outputPerMTok: output, ...(cacheRead !== undefined ? { cacheReadPerMTok: cacheRead } : {}), ...(cacheWrite !== undefined ? { cacheWritePerMTok: cacheWrite } : {}) };
      }
      await gatewayJson("PUT", "/prices", out);
      showToast("Prices saved");
      await reload();
    } catch (e) {
      setError(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={s.stack}>
      <p className={s.note}>US dollars per million tokens, copied from each provider's pricing page. The gateway ships with none, because list prices change and a wrong number would quietly skew every budget. A model name matches longer names that start with it (<code>claude-sonnet-5-5</code> also prices dated versions). Leave a cache price empty to charge cached tokens at the input price.</p>
      <div className={s.tableWrap}>
        <table className={s.table} aria-label="Model prices">
          <thead><tr><th>Model</th><th>Input</th><th>Output</th><th>Cache read</th><th>Cache write</th><th aria-label="Remove" /></tr></thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td><Input inputSize="sm" aria-label="Model" value={r.model} placeholder="model name" onChange={(e) => patch(i, { model: e.target.value })} /></td>
                {(["input", "output", "cacheRead", "cacheWrite"] as const).map((f) => (
                  <td key={f} data-label={f}><Input inputSize="sm" aria-label={f} inputMode="decimal" value={r[f]} onChange={(e) => patch(i, { [f]: e.target.value })} style={{ minWidth: 70 }} /></td>
                ))}
                <td><Button size={24} aria-label="Remove price" onClick={() => setRows((list) => list.filter((_, j) => j !== i))}>✕</Button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {error && <p role="alert" className={s.error}>{error}</p>}
      <div className={s.buttons}>
        <Button variant="secondary" onClick={() => setRows((list) => [...list, { model: "", input: "", output: "", cacheRead: "", cacheWrite: "" }])}>Add model price</Button>
        <Button variant="primary" size={32} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save prices"}</Button>
      </div>
    </div>
  );
}

function BudgetsEditorInner({ budgets, pricesConfigured, reload }: { budgets: Budget[]; pricesConfigured: number; reload: () => Promise<void> }) {
  const dir = useDirectory();
  const [scope, setScope] = useState<Budget["scope"]>("workspace");
  const [scopeId, setScopeId] = useState("*");
  const [period, setPeriod] = useState<Budget["period"]>("month");
  const [limitUsd, setLimitUsd] = useState("");
  const [limitTokens, setLimitTokens] = useState("");
  const [softPct, setSoftPct] = useState("80");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add() {
    setBusy(true);
    setError("");
    try {
      const usdLimit = num(limitUsd);
      const tokenLimit = num(limitTokens);
      if (usdLimit === undefined && tokenLimit === undefined) throw new Error("Set a dollar limit, a token limit, or both.");
      if ((usdLimit !== undefined && !(usdLimit >= 0)) || (tokenLimit !== undefined && !(tokenLimit >= 0))) throw new Error("Limits must be positive numbers.");
      if (!scopeId.trim()) throw new Error(scope === "user" ? "Choose the person." : scope === "team" ? "Choose the team." : "Enter the workspace, or * for this one.");
      await gatewayJson("PUT", "/budgets", { scope, scopeId: scopeId.trim(), period, limitUsd: usdLimit ?? null, limitTokens: tokenLimit === undefined ? null : Math.round(tokenLimit), softPct: Math.round(Number(softPct) || 80) });
      showToast("Budget saved");
      setLimitUsd("");
      setLimitTokens("");
      await reload();
    } catch (e) {
      setError(e instanceof Error && !("status" in e) ? e.message : describeError(e));
    } finally {
      setBusy(false);
    }
  }
  async function remove(id: string) {
    try {
      await gatewayJson("DELETE", `/budgets/${id}`);
      await reload();
    } catch (e) {
      showToast(describeError(e));
    }
  }

  return (
    <div className={s.stack}>
      <p className={s.note}>Budgets are checked before each request. At the soft threshold the gateway switches to the cheaper alias or rewrite you chose; at 100% it refuses with a clear message. Periods are UTC days and calendar months. Parallel requests can overshoot a limit slightly.</p>
      {budgets.some((b) => b.limitUsd !== null) && pricesConfigured === 0 && (
        <div className={s.warn} role="note">Dollar budgets exist but no model prices are set, so spend counts as $0 and nothing will be stopped. Add prices first.</div>
      )}
      {budgets.length === 0 ? <p className={s.empty}>No budgets. Spend is tracked but never limited.</p> : (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Budgets">
            <thead><tr><th>Applies to</th><th>Period</th><th className={s.num}>Limit</th><th className={s.num}>Soft threshold</th><th aria-label="Actions" /></tr></thead>
            <tbody>
              {budgets.map((b) => (
                <tr key={b.id}>
                  <td><strong>{b.scope === "workspace" ? (b.scopeId === "*" ? "Whole workspace" : `Workspace ${b.scopeId}`) : b.scope === "team" ? `Team ${dir.teamName(b.scopeId)}` : `Person ${dir.personName(b.scopeId)}`}</strong></td>
                  <td data-label="Period">{b.period === "day" ? "Per day" : "Per month"}</td>
                  <td className={s.num} data-label="Limit">{[b.limitUsd !== null ? usd(b.limitUsd) : "", b.limitTokens !== null ? `${compact(b.limitTokens)} tokens` : ""].filter(Boolean).join(" / ")}</td>
                  <td className={s.num} data-label="Soft threshold">{b.softPct}%</td>
                  <td><Button size={24} onClick={() => void remove(b.id)}>Remove</Button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <div className={s.panel}>
        <strong>Add or change a budget</strong>
        <div className={s.fields}>
          <div className={s.field}><label>Applies to</label><Select label="Applies to" value={scope} onValueChange={(v) => { setScope(v as Budget["scope"]); setScopeId(v === "workspace" ? "*" : ""); }} options={[{ value: "workspace", label: "Whole workspace" }, { value: "team", label: "A team" }, { value: "user", label: "A person" }]} /></div>
          <div className={s.field}>
            {scope === "user" && dir.people.length > 0 ? (
              <><label>Person</label><Select label="Person" placeholder="Choose a person" value={scopeId} onValueChange={setScopeId} options={dir.people.map((p) => ({ value: p.id, label: `${p.displayName} (${p.email})` }))} /></>
            ) : scope === "team" && dir.teams.length > 0 ? (
              <><label>Team</label><Select label="Team" placeholder="Choose a team" value={scopeId} onValueChange={setScopeId} options={dir.teams.map((t) => ({ value: t.key, label: `${t.name} (${t.key})` }))} /></>
            ) : (
              <><label htmlFor="b-scope">{scope === "user" ? "User id" : scope === "team" ? "Team key" : "Workspace (* = this one)"}</label><Input id="b-scope" inputSize="sm" value={scopeId} onChange={(e) => setScopeId(e.target.value)} /></>
            )}
          </div>
          <div className={s.field}><label>Period</label><Select label="Period" value={period} onValueChange={(v) => setPeriod(v as Budget["period"])} options={[{ value: "month", label: "Per month" }, { value: "day", label: "Per day" }]} /></div>
        </div>
        <div className={s.fields}>
          <div className={s.field}><label htmlFor="b-usd">Dollar limit</label><Input id="b-usd" inputSize="sm" inputMode="decimal" value={limitUsd} placeholder="e.g. 500" onChange={(e) => setLimitUsd(e.target.value)} /></div>
          <div className={s.field}><label htmlFor="b-tok">Token limit</label><Input id="b-tok" inputSize="sm" inputMode="numeric" value={limitTokens} placeholder="optional" onChange={(e) => setLimitTokens(e.target.value)} /></div>
          <div className={s.field}><label htmlFor="b-soft">Soft threshold %</label><Input id="b-soft" inputSize="sm" inputMode="numeric" value={softPct} onChange={(e) => setSoftPct(e.target.value)} /></div>
        </div>
        {error && <p role="alert" className={s.error}>{error}</p>}
        <div className={s.buttons}><Button variant="primary" size={32} disabled={busy} onClick={() => void add()}>{busy ? "Saving…" : "Save budget"}</Button></div>
      </div>
    </div>
  );
}
export const BudgetsEditor = observer(BudgetsEditorInner);

const NO_TEAM = "__none__";

function TeamsEditorInner({ teams, reload }: { teams: Record<string, string>; reload: () => Promise<void> }) {
  const dir = useDirectory();
  // person id -> team key, as the gateway stores it.
  const [assign, setAssign] = useState<Record<string, string>>(teams);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const known = new Set(dir.people.map((p) => p.id));
  // Assigned people who are no longer in this workspace stay listed, so saving does not drop them silently.
  const strangers = Object.keys(assign).filter((id) => !known.has(id)).sort();
  const pmsKeys = new Set(dir.teams.map((t) => t.key));
  const options = [
    { value: NO_TEAM, label: "No team" },
    ...dir.teams.map((t) => ({ value: t.key, label: `${t.name} (${t.key})` })),
    // A team name typed under the old free-text editor still shows, until someone picks a real team.
    ...[...new Set(Object.values(assign))].filter((k) => !pmsKeys.has(k)).map((k) => ({ value: k, label: `${k} (not a PMS team)` })),
  ];
  const set = (userId: string, team: string) => setAssign((a) => {
    const next = { ...a };
    if (team === NO_TEAM) delete next[userId];
    else next[userId] = team;
    return next;
  });

  function fill() {
    const { assignments, added } = fillFromPmsTeams(dir.people, dir.teams, assign);
    setAssign(assignments);
    showToast(added === 0 ? "Nobody left to fill in from PMS teams" : `Filled in ${added} ${added === 1 ? "person" : "people"}. Save to keep it.`);
  }
  async function save() {
    setBusy(true);
    setError("");
    try {
      await gatewayJson("PUT", "/teams", assign);
      showToast("Team assignments saved");
      await reload();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className={s.stack}>
      <p className={s.note}>Optional. Give people a team so a team can share one budget. Each person counts toward one team; someone who is in several PMS teams gets the first one when you fill in from PMS, and you can change it here.</p>
      {dir.people.length === 0 && strangers.length === 0 ? <p className={s.empty}>No people loaded yet.</p> : (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Team assignments">
            <thead><tr><th>Person</th><th className={s.num}>Budget team</th></tr></thead>
            <tbody>
              {dir.people.map((p) => (
                <tr key={p.id}>
                  <td data-label="Person"><strong>{p.displayName}</strong><small>{p.email}</small></td>
                  <td data-label="Budget team"><Select label={`Budget team for ${p.displayName}`} value={assign[p.id] ?? NO_TEAM} onValueChange={(v) => set(p.id, v)} options={options} /></td>
                </tr>
              ))}
              {strangers.map((id) => (
                <tr key={id}>
                  <td data-label="Person"><strong>{id}</strong><small>Not in this workspace</small></td>
                  <td data-label="Budget team"><Select label={`Budget team for ${id}`} value={assign[id] ?? NO_TEAM} onValueChange={(v) => set(id, v)} options={options} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {error && <p role="alert" className={s.error}>{error}</p>}
      <div className={s.buttons}>
        <Button size={32} disabled={busy || dir.teams.length === 0} onClick={fill}>Fill in from PMS teams</Button>
        <Button variant="primary" size={32} disabled={busy} onClick={() => void save()}>{busy ? "Saving…" : "Save teams"}</Button>
      </div>
    </div>
  );
}
export const TeamsEditor = observer(TeamsEditorInner);
