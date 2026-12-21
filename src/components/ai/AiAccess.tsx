"use client";

import { SettingsPageHeader, SettingsSection, SettingsSections } from "@/components/settings/SettingsPage";
import type { KeyView, MyUsage } from "@/lib/ai/types";
import { ClientSetup, MyKeys, MyUsagePanel } from "./AccessKeys";
import { GatewayGate, useGatewayQuery } from "./GatewayGate";
import { Loaded } from "./Loaded";

export function AiAccess() {
  return (
    <>
      <SettingsPageHeader title="AI access" description="Use the company's AI through Claude Code, Codex and Gemini CLI with a personal key. No provider login to share or keep." />
      <GatewayGate need="use">{() => <Sections />}</GatewayGate>
    </>
  );
}

function Sections() {
  const keys = useGatewayQuery<KeyView[]>("/keys");
  const setup = useGatewayQuery<{ baseUrl: string | null }>("/setup");
  const usage = useGatewayQuery<MyUsage>("/usage/me");
  return (
    <SettingsSections>
      <SettingsSection id="keys" title="Your keys">
        <Loaded q={keys}>{(data) => <MyKeys keys={data} baseUrl={setup.data?.baseUrl ?? null} reload={keys.reload} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="setup" title="Connect a coding tool">
        <Loaded q={setup}>{(data) => <ClientSetup baseUrl={data.baseUrl} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="usage" title="Your usage">
        <Loaded q={usage}>{(data) => <MyUsagePanel usage={data} />}</Loaded>
      </SettingsSection>
    </SettingsSections>
  );
}
