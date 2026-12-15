"use client";

import { useState } from "react";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Select";
import { copyToClipboard } from "@/lib/toast";
import s from "./mcp.module.css";

export const agents = ["Claude Code", "Codex", "Antigravity", "Cursor", "Claude Desktop", "Other"];
const formats = ["Prompt", "CLI", "JSON", "Manual"] as const;

export function configuration(agent: string, url: string, key?: string) {
  if (agent === "Codex") return [
    "[mcp_servers.ninehawk]", `url = "${url}"`,
    ...(key ? ['bearer_token_env_var = "NINEHAWK_API_KEY"'] : []),
  ].join("\n");
  const server = {
    ...(agent === "Claude Code" ? { type: "http" } : {}),
    [agent === "Antigravity" ? "serverUrl" : "url"]: url,
    ...(key ? { headers: { Authorization: "Bearer " + key } } : {}),
  };
  return JSON.stringify({ mcpServers: { ninehawk: server } }, null, 2);
}

export function Setup({ agent, choose, url }: { agent: string; choose: (value: string) => void; url: string }) {
  const [format, setFormat] = useState<typeof formats[number]>("Prompt");
  const cli: Record<string, string> = {
    "Claude Code": `claude mcp add --transport http ninehawk ${url}`,
    Codex: `codex mcp add ninehawk --url ${url}\ncodex mcp login ninehawk`,
    Antigravity: `agy mcp add --type http ninehawk ${url}`,
  };
  const desktop = agent === "Claude Desktop";
  const instructions = desktop ? "Open Settings → Connectors → Add custom connector."
    : agent === "Cursor" ? "Open Cursor Settings → Tools & MCP and add a remote server."
    : "Add a remote Streamable HTTP server in your MCP client.";
  const command = cli[agent];
  const snippets = {
    Prompt: `Help me connect ${agent === "Other" ? "this client" : agent} to Ninehawk PMS. Add a Streamable HTTP MCP server named ninehawk at ${url}. Use automatic OAuth registration and open the Ninehawk login page for my approval. If you can't configure it directly, walk me through setup. Never ask me to paste a secret into chat. Verify by listing my workspaces without changing any data.`,
    CLI: command,
    JSON: configuration(agent, url),
    Manual: `${instructions}\n\nServer name: ninehawk\nServer URL: ${url}\nSign-in: OAuth with automatic registration\n\nAlternatively, generate a personal key below and send it as Authorization: Bearer <your-key> in the client's private settings.`,
  };
  const label = format === "JSON" && agent === "Codex" ? "TOML" : format;
  return <div className={s.panel}>
    <div className={s.row}>
      <Select label="Coding agent" value={agent} onValueChange={v => { choose(v); setFormat("Prompt"); }}
        options={agents.map(value => ({ value, label: value }))} />
      <Button size={28} variant="secondary" disabled={!url} onClick={() => copyToClipboard(url, "Server URL copied")}>Copy server URL</Button>
    </div>
    <div className={s.tabs} role="group" aria-label="Setup format">
      {formats.filter(item => (item !== "CLI" || command) && (item !== "JSON" || !desktop)).map(item =>
        <Button key={item} aria-pressed={item === format} size={28} pill={false}
          variant={item === format ? "secondary" : "ghost"} onClick={() => setFormat(item)}>
          {item === "JSON" && agent === "Codex" ? "TOML" : item}
        </Button>)}
    </div>
    <pre className={s.code} tabIndex={0}>{snippets[format]}</pre>
    <div className={s.row}>
      <span className={s.note}>{format === "CLI" && agent !== "Codex"
        ? "Then open /mcp, select ninehawk and authenticate."
        : format === "Prompt" ? "Paste into your agent’s chat. Approve access in your browser."
        : "Sign in with your PMS account, then ask the agent to list your workspaces."}</span>
      <Button size={28} variant="secondary" disabled={!url} onClick={() => copyToClipboard(snippets[format], "Copied to clipboard")}>
        Copy {label === "Prompt" ? "prompt" : label === "Manual" ? "steps" : label}
      </Button>
    </div>
  </div>;
}
