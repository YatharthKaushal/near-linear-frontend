"use client";

import { SettingsPageHeader, SettingsSection, SettingsSections } from "@/components/settings/SettingsPage";
import { GatewayGate } from "./GatewayGate";
import { AuditLog, UsageReport } from "./UsageReport";

export function AiUsage() {
  return (
    <>
      <SettingsPageHeader title="AI usage" description="Who is using which models, what it costs, and every change made to the gateway's settings." />
      <GatewayGate need="audit">
        {() => (
          <SettingsSections>
            <SettingsSection id="usage" title="Usage"><UsageReport /></SettingsSection>
            <SettingsSection id="audit" title="Changes"><AuditLog /></SettingsSection>
          </SettingsSections>
        )}
      </GatewayGate>
    </>
  );
}
