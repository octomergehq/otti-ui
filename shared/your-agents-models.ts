import { agentModelName, type AgentKind } from "./agent-hosts";
import type { CatalogModel } from "./model-catalog";

/**
 * The models of the connection Your agents, by their IDs: which agent each one runs, what it is called, the efforts it
 * takes and how much its agent holds. The connection's catalog has those that one of the person's computers offers now.
 * A chat stays with its agent's model also while none does, because the agent is signed out or its computer is gone: the
 * server and the app know the model by this then.
 */

/** Each agent's models while no computer has reported its own, the first ahead: what the agent runs on by default. */
export const AGENT_DEFAULT_MODELS = {
  "claude-code": ["sonnet", "opus"],
  codex: ["gpt-6.2-sol", "gpt-6.3-astra"],
  antigravity: ["gemini-4-neon", "gemini-4-carbon"],
} as const satisfies Record<AgentKind, readonly string[]>;

/** The agents keep their own context and compact it themselves: the transcript is never what limits them. */
const CONTEXT_WINDOW = 1_000_000;
/** Antigravity's CLI compacts internally around ~512k tokens; that effective window shows how much room is left. */
const ANTIGRAVITY_CONTEXT_WINDOW = 512_000;

/** The ID of an agent's model, as the connection's catalog, chats and commands name it. */
export const agentModelId = (kind: AgentKind, model: string): string => `${kind}-${model}`;

/**
 * The agent a model of Your agents runs, and the agent's own model, by its
 * model ID: `claude-code-<alias>` (Claude Code's model aliases),
 * `codex-<model>`, or `antigravity-<model>`.
 */
export function agentModelOf(modelId: string): { kind: AgentKind; model: string } | null {
  const [, kind, model] = /^(codex|antigravity)-([A-Za-z0-9._-]{1,60})$/.exec(modelId) ?? /^(claude-code)-(opus|sonnet)$/.exec(modelId) ?? [];
  return kind && model ? { kind: kind as AgentKind, model } : null;
}

/** A model of Your agents as the connection's catalog has it, by its ID; null for an ID that names no agent's model.
 * `known`: what the model is called where more is known of it than its ID says ("Opus 5.6" for Claude Code's `opus`). */
export function agentCatalogModel(modelId: string, known?: string): CatalogModel | null {
  const agent = agentModelOf(modelId);
  if (!agent) return null;
  const name = known ?? agentModelName(agent.model);
  const where = "on one of your agent hosts, signed in there with your own";
  const runs = "its commands and edits run on the chat's worker.";
  if (agent.kind === "claude-code")
    return {
      modelId,
      displayName: `Claude Code · ${name}`,
      description: `Claude Code with ${name} ${where} Claude account; ${runs}`,
      efforts: ["low", "medium", "high", "xhigh", "max"],
      defaultEffort: "low",
      contextWindow: CONTEXT_WINDOW,
    };
  if (agent.kind === "codex")
    return {
      modelId,
      displayName: `Codex · ${name}`,
      description: `The Codex CLI with ${name} ${where} ChatGPT account; ${runs}`,
      efforts: ["low", "medium", "high", "xhigh", "max"],
      defaultEffort: "medium",
      contextWindow: CONTEXT_WINDOW,
    };
  return {
    modelId,
    displayName: `Antigravity · ${name}`,
    description: `Google Antigravity's CLI with ${name} ${where} Google account; ${runs}`,
    // Gemini 4 Carbon rejects `xhigh` in `agy acp` (`session/set_config_option` returns -32602).
    efforts: /(?:^|-)carbon$/i.test(agent.model) ? ["low", "medium", "high"] : ["low", "medium", "high", "xhigh"],
    defaultEffort: "low",
    contextWindow: ANTIGRAVITY_CONTEXT_WINDOW,
  };
}

/**
 * The model that a chat of `agent` goes on with while its messages name none: the scope's default when that is one of the
 * agent's, else the one the agent last ran there (`ran`), whatever the default is now. One that the agent no longer
 * offers gives way to its first that it does (`offered`, any connection's); an agent that offers none now, since it is
 * signed out or its computer is gone, keeps it.
 */
export function modelToGoOnWith(agent: AgentKind, { scopeDefault, ran, offered }: { scopeDefault?: string | null; ran?: string; offered: readonly string[] }): string {
  const isItsOwn = (modelId: string | null | undefined): modelId is string => !!modelId && agentModelOf(modelId)?.kind === agent;
  const own = offered.filter(isItsOwn);
  return [scopeDefault, ran].filter(isItsOwn).find((modelId) => !own.length || own.includes(modelId)) ?? own[0] ?? agentModelId(agent, AGENT_DEFAULT_MODELS[agent][0]);
}
