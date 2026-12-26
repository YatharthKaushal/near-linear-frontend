"use client";

import { SettingsPageHeader, SettingsSection, SettingsSections } from "@/components/settings/SettingsPage";
import { AutoRouting } from "./AutoRouting";
import { GatewayGate, useGatewayQuery } from "./GatewayGate";
import { Loaded } from "./Loaded";
import { PeopleKeys } from "./PeopleKeys";
import { ProviderKeys } from "./ProviderKeys";
import { Routing } from "./Routing";
import { BudgetsEditor, PricesEditor, TeamsEditor } from "./Spend";
import { StatusPanel } from "./StatusPanel";
import type { AutoRoute, Budget, CredentialView, GatewayStatus, KeyView, Policy, Prices, RoutingGroup } from "@/lib/ai/types";

export function AiAdmin() {
  return (
    <>
      <SettingsPageHeader title="AI & Agents" description="One place for the company's AI provider keys, routing, budgets and kill switches. People use personal gateway keys instead of provider logins." />
      <GatewayGate need="admin">{() => <Sections />}</GatewayGate>
    </>
  );
}

function Sections() {
  const status = useGatewayQuery<GatewayStatus>("/status");
  const credentials = useGatewayQuery<CredentialView[]>("/credentials");
  const policy = useGatewayQuery<Policy>("/policy");
  const autoRoute = useGatewayQuery<AutoRoute>("/autoroute");
  const routing = useGatewayQuery<RoutingGroup[]>("/usage/routing?days=30");
  const prices = useGatewayQuery<Prices>("/prices");
  const budgets = useGatewayQuery<Budget[]>("/budgets");
  const teams = useGatewayQuery<Record<string, string>>("/teams");
  const keys = useGatewayQuery<KeyView[]>("/keys?all=1");
  const refreshStatus = async () => { await Promise.all([status.reload(), credentials.reload()]); };
  const refreshMoney = async () => { await Promise.all([status.reload(), prices.reload(), budgets.reload()]); };

  return (
    <SettingsSections>
      <SettingsSection id="status" title="Status" description="Spend, provider health, the address providers see, and the emergency stops.">
        <Loaded q={status}>{(data) => <StatusPanel status={data} reload={refreshStatus} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="providers" title="Provider keys">
        <Loaded q={credentials}>{(data) => <ProviderKeys credentials={data} reload={refreshStatus} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="routing" title="Models & routing">
        <Loaded q={policy}>{(data) => <Routing policy={data} reload={policy.reload} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="autoroute" title="Automatic routing">
        <Loaded q={autoRoute}>{(data) => <AutoRouting config={data} results={routing.data ?? []} reload={async () => { await Promise.all([autoRoute.reload(), routing.reload()]); }} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="prices" title="Model prices">
        <Loaded q={prices}>{(data) => <PricesEditor prices={data} reload={refreshMoney} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="budgets" title="Budgets">
        <Loaded q={budgets}>{(data) => <BudgetsEditor budgets={data} pricesConfigured={status.data?.pricesConfigured ?? 0} reload={budgets.reload} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="teams" title="Teams">
        <Loaded q={teams}>{(data) => <TeamsEditor teams={data} reload={teams.reload} />}</Loaded>
      </SettingsSection>
      <SettingsSection id="people" title="People & keys">
        <Loaded q={keys}>{(data) => <PeopleKeys keys={data} kill={status.data?.killSwitch ?? { global: false, providers: {}, users: [] }} reload={async () => { await Promise.all([keys.reload(), status.reload()]); }} />}</Loaded>
      </SettingsSection>
    </SettingsSections>
  );
}
