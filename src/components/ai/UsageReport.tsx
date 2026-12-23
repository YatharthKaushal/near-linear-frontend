"use client";

import { useState } from "react";
import { observer } from "mobx-react-lite";
import { Select } from "@/components/ui/Select";
import { compact, usd, when } from "@/lib/ai/gatewayApi";
import type { AuditRow, GroupBy, UsageEventRow, UsageSummary } from "@/lib/ai/types";
import { useDirectory } from "./directory";
import { useGatewayQuery } from "./GatewayGate";
import s from "./ai.module.css";

const GROUPS: Array<{ value: GroupBy; label: string }> = [
  { value: "user", label: "By person" },
  { value: "model", label: "By model" },
  { value: "provider", label: "By provider" },
  { value: "surface", label: "By tool" },
  { value: "team", label: "By team" },
  { value: "day", label: "By day" },
];

function UsageReportInner() {
  const dir = useDirectory();
  const [days, setDays] = useState("30");
  const [groupBy, setGroupBy] = useState<GroupBy>("user");
  const summary = useGatewayQuery<UsageSummary>(`/usage/summary?days=${days}&groupBy=${groupBy}`);
  const events = useGatewayQuery<UsageEventRow[]>(`/usage/events?days=${days}&limit=50`);
  const data = summary.data;
  return (
    <div className={s.stack}>
      <div className={s.buttons}>
        <Select label="Period" value={days} onValueChange={setDays} options={[{ value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }]} />
        <Select label="Group by" value={groupBy} onValueChange={(v) => setGroupBy(v as GroupBy)} options={GROUPS} />
      </div>
      {summary.error ? <p role="alert" className={s.error}>{summary.error.message}</p> : !data ? <div className={s.skeleton} role="status" aria-label="Loading" /> : (
        <>
          <div className={s.stats}>
            <div className={s.stat}><span>Spend</span><strong>{usd(data.totals.costUsd)}</strong></div>
            <div className={s.stat}><span>Requests</span><strong>{data.totals.requests.toLocaleString()}</strong></div>
            <div className={s.stat}><span>Tokens</span><strong>{compact(data.totals.tokens)}</strong></div>
          </div>
          {data.totals.unpricedRequests > 0 && <div className={s.warn} role="note">{data.totals.unpricedRequests} request{data.totals.unpricedRequests === 1 ? "" : "s"} had no price or reported no usage, so the dollar figures are lower than real spend. Add prices under AI &amp; Agents → Model prices.</div>}
          {data.groups.length === 0 ? <p className={s.empty}>No usage in this period.</p> : (
            <div className={s.tableWrap}>
              <table className={s.table} aria-label="Usage">
                <thead><tr><th>{(GROUPS.find((g) => g.value === groupBy)?.label ?? "").replace("By ", "").replace(/^./, (c) => c.toUpperCase())}</th><th className={s.num}>Requests</th><th className={s.num}>Input</th><th className={s.num}>Output</th><th className={s.num}>Cached</th><th className={s.num}>Cost</th></tr></thead>
                <tbody>{data.groups.map((g) => (
                  <tr key={g.key}>
                    <td><strong>{groupBy === "user" ? dir.personName(g.key) : groupBy === "team" ? dir.teamName(g.key) : g.key}</strong></td>
                    <td className={s.num} data-label="Requests">{g.requests.toLocaleString()}</td>
                    <td className={s.num} data-label="Input">{compact(g.input)}</td>
                    <td className={s.num} data-label="Output">{compact(g.output)}</td>
                    <td className={s.num} data-label="Cached">{compact(g.cacheRead + g.cacheWrite)}</td>
                    <td className={s.num} data-label="Cost">{usd(g.costUsd)}{g.unpricedRequests > 0 ? " +" : ""}</td>
                  </tr>
                ))}</tbody>
              </table>
            </div>
          )}
        </>
      )}
      <strong>Recent requests</strong>
      {events.error ? <p role="alert" className={s.error}>{events.error.message}</p> : !events.data ? <div className={s.skeleton} role="status" aria-label="Loading" /> : events.data.length === 0 ? <p className={s.empty}>No requests in this period.</p> : (
        <div className={s.tableWrap}>
          <table className={s.table} aria-label="Recent requests">
            <thead><tr><th>When</th><th>Person</th><th>Model</th><th>Result</th><th className={s.num}>Tokens</th><th className={s.num}>Cost</th><th className={s.num}>Time</th></tr></thead>
            <tbody>{events.data.map((e) => (
              <tr key={e.id}>
                <td data-label="When">{when(e.ts)}</td>
                <td data-label="Person">{dir.personName(e.userId)}</td>
                <td data-label="Model">{e.model ?? "–"}<small>{e.alias ?? e.surface}</small></td>
                <td data-label="Result"><span className={s.badge} data-tone={e.outcome === "ok" ? "good" : e.outcome === "client_aborted" ? "idle" : "bad"}>{e.outcome === "ok" ? "OK" : e.outcome.replace(/_/g, " ")}</span></td>
                <td className={s.num} data-label="Tokens">{compact(e.input + e.output + e.cacheRead + e.cacheWrite)}</td>
                <td className={s.num} data-label="Cost">{e.costUsd === null ? "unpriced" : usd(e.costUsd)}</td>
                <td className={s.num} data-label="Time">{(e.latencyMs / 1000).toFixed(1)}s{e.attempts > 1 ? ` · ${e.attempts} tries` : ""}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </div>
  );
}
export const UsageReport = observer(UsageReportInner);

export function AuditLog() {
  const audit = useGatewayQuery<AuditRow[]>("/audit?limit=100");
  if (audit.error) return <p role="alert" className={s.error}>{audit.error.message}</p>;
  if (!audit.data) return <div className={s.skeleton} role="status" aria-label="Loading" />;
  if (audit.data.length === 0) return <p className={s.empty}>No changes recorded yet.</p>;
  return (
    <div className={s.tableWrap}>
      <table className={s.table} aria-label="Audit log">
        <thead><tr><th>When</th><th>Who</th><th>What</th><th>Target</th></tr></thead>
        <tbody>{audit.data.map((a) => (
          <tr key={a.id}>
            <td data-label="When">{when(a.ts)}</td>
            <td data-label="Who">{a.actorEmail}</td>
            <td data-label="What"><strong>{a.action}</strong></td>
            <td data-label="Target"><small>{a.target}</small></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
