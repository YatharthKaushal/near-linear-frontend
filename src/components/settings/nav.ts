/**
 * Settings navigation: the groups and pages in the settings sidebar. Only pages that save real data
 * are listed; the pages that are still placeholders (issue templates, SLAs, initiatives, ...) keep
 * their URLs but are not offered here until they do something.
 * Route shapes:
 *   /:workspace/settings/account/:page
 *   /:workspace/settings/:page
 *   /:workspace/settings/teams/:teamKey
 */

import type { LucideIcon } from "lucide-react";
import {
  Activity,
  Bell,
  Bot,
  Cpu,
  KeyRound,
  Plug,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Tag,
  UserRound,
  Workflow,
  Layers,
  CircleDot,
  Link2,
} from "lucide-react";

export interface SettingsNavItem {
  /** Path suffix after `/{workspace}/settings/`. */
  path: string;
  label: string;
  icon: LucideIcon;
  /**
   * An attribute the viewer needs to see the entry; with a list, any one of them. A client-side
   * convenience only: the server's authorize() checks are what actually protect each page.
   */
  requires?: string | string[];
}

export interface SettingsNavGroup {
  title: string;
  items: SettingsNavItem[];
}

export const SETTINGS_NAV: SettingsNavGroup[] = [
  {
    title: "Personal",
    items: [
      { path: "account/preferences", label: "Preferences", icon: SlidersHorizontal },
      { path: "account/profile", label: "Profile", icon: UserRound },
      { path: "account/notifications", label: "Notifications", icon: Bell },
      { path: "account/security", label: "Security & access", icon: ShieldCheck },
      { path: "account/connections", label: "Connected accounts", icon: Link2 },
      { path: "mcp", label: "MCP", icon: Bot },
      { path: "ai-access", label: "AI access", icon: Cpu },
      { path: "account/agents", label: "Agent personalization", icon: Sparkles },
    ],
  },
  {
    title: "Workspace",
    items: [
      { path: "issue-labels", label: "Issue labels", icon: Tag },
      { path: "project-statuses", label: "Project statuses", icon: CircleDot },
      { path: "integrations", label: "Integrations", icon: Plug },
      { path: "ai", label: "AI & Agents", icon: Sparkles },
      { path: "ai-usage", label: "AI usage", icon: Activity },
    ],
  },
  {
    title: "Admin",
    items: [
      { path: "admin/roles", label: "Roles & permissions", icon: KeyRound, requires: "admin:roles:manage" },
      { path: "admin/stages", label: "Project stages", icon: Layers, requires: "admin:pipelines:manage" },
      { path: "admin/workflow-rules", label: "Workflow rules", icon: Workflow, requires: "admin:roles:manage" },
    ],
  },
];

export function settingsHref(workspace: string, path: string): string {
  return `/${workspace}/settings/${path}`;
}

export function navItemHref(workspace: string, item: SettingsNavItem): string {
  return settingsHref(workspace, item.path);
}

/** "Back to app" target (CAPTURED: /:workspace/my-issues/assigned). */
export function backToAppHref(workspace: string): string {
  return `/${workspace}/my-issues/assigned`;
}
