import { AgentAbortError, type AgentAdapter, type AgentContext, type AgentResult } from "@/lib/agent/engine";
import { readAgentPersonalization } from "@/lib/agent/personalization";
import { GatewayError, streamChat } from "@/lib/ai/gatewayApi";
import type { ChatMessage } from "@/lib/ai/types";

/**
 * The Flow agent answered by a model through the AI gateway (`POST /api/ai/chat`), which picks the
 * provider and key, applies budgets and records usage.
 *
 * TEXT ONLY. Unlike LocalAgentAdapter it cannot create or change issues, projects or milestones:
 * it has no tools, so `actions` is always empty. That is why it is off unless
 * NEXT_PUBLIC_AGENT_ADAPTER=gateway, and why loops (which must really mutate) never use it.
 * The conversation so far lives in this object, so a page reload starts a new one.
 */

const MAX_MESSAGES = 40;

const BASE_PROMPT = [
  "You are the assistant inside Ninehawk PMS, a project-management tool for software teams.",
  "You can answer questions and draft or improve text.",
  "You cannot create or change issues, projects, milestones or any workspace data from this chat. If asked to, say so briefly and tell the person to use the app.",
  "Do not invent issue identifiers, people or project names.",
].join(" ");

function systemPrompt(): string {
  const prefs = readAgentPersonalization();
  const style =
    prefs.style === "concise" ? "Keep answers short." : prefs.style === "detailed" ? "Give thorough, detailed answers." : "";
  return [BASE_PROMPT, style, prefs.instructions.trim() ? `The person's standing instructions: ${prefs.instructions.trim()}` : ""]
    .filter(Boolean)
    .join("\n");
}

function explain(error: GatewayError): string {
  if (error.notConnected) return "The AI gateway is not connected, so I can't answer with a model right now. Ask an admin to set it up.";
  if (error.status === 401) return "Your session has expired. Sign in again to use the assistant.";
  return error.message;
}

export class HttpAgentAdapter implements AgentAdapter {
  #history: ChatMessage[] = [];

  async send(
    input: { text: string; context?: AgentContext },
    onDelta: (chunk: string) => void,
    signal: AbortSignal,
  ): Promise<AgentResult> {
    if (signal.aborted) throw new AgentAbortError();
    const user: ChatMessage = { role: "user", content: input.text };
    const messages: ChatMessage[] = [...this.#history, user].slice(-MAX_MESSAGES);
    let text = "";
    try {
      await streamChat(
        { messages, system: systemPrompt() },
        (event) => {
          if (event.type === "delta") {
            text += event.text;
            onDelta(event.text);
          } else if (event.type === "error") {
            throw new GatewayError(502, "provider_error", event.message);
          }
        },
        signal,
      );
    } catch (error) {
      if (signal.aborted) throw new AgentAbortError();
      if (error instanceof GatewayError) {
        const note = explain(error);
        const reply = text ? `${text}\n\n(${note})` : note;
        onDelta(text ? `\n\n(${note})` : note);
        return { text: reply, actions: [] };
      }
      throw error;
    }
    const assistant: ChatMessage = { role: "assistant", content: text };
    this.#history = [...messages, assistant];
    return { text, actions: [] };
  }
}
