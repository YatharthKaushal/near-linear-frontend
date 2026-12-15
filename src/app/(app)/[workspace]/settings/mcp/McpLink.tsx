"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { SettingsCard, SettingsRow, SettingsSection } from "@/components/settings/SettingsPage";

export function McpLink() {
  const { workspace } = useParams<{ workspace: string }>();
  return <SettingsSection title="MCP" id="mcp">
    <SettingsCard>
      <SettingsRow label="Coding agents" description="Manage personal keys, connected apps and permissions."
        control={<Link href={`/${workspace}/settings/mcp`}>Manage MCP →</Link>} />
    </SettingsCard>
  </SettingsSection>;
}
