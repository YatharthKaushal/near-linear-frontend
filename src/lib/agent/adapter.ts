import { LocalAgentAdapter, type AgentAdapter } from "@/lib/agent/engine";
import { HttpAgentAdapter } from "@/lib/agent/httpAdapter";
import type { SyncClient } from "@/lib/data/SyncClient";

/**
 * Chooses how the chat surfaces (Agent view and panel) answer.
 *
 *   local    (default) LocalAgentAdapter: a rule table that really creates and updates issues,
 *            projects and milestones in the workspace. No network, no AI cost.
 *   gateway  HttpAgentAdapter: a model answers through the AI gateway. Text only; it cannot change
 *            workspace data. Set NEXT_PUBLIC_AGENT_ADAPTER=gateway (inlined at build time).
 *
 * Loops always use LocalAgentAdapter directly, because they must mutate.
 */
export function createAgentAdapter(client: SyncClient): AgentAdapter {
  return process.env.NEXT_PUBLIC_AGENT_ADAPTER === "gateway" ? new HttpAgentAdapter() : new LocalAgentAdapter(client);
}
