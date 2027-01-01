import { z } from "zod";
import { AGENT_LABELS, agentOfModel, type AgentKind } from "./agent-hosts";

/**
 * Which agent of Your agents may run a conversation's next turn (one session
 * per conversation). A CLI agent keeps the
 * conversation in its own session on the computer it runs on, and the server
 * never hands a conversation to it in any other way (no summary, no rendered
 * transcript): the agent runs a conversation only while its own session holds
 * exactly the conversation's history.
 *
 * - `fresh`: the conversation's active thread has no agent work yet. Any
 *   agent may start a session of its own for it, and any API model may run it.
 * - `bound`: the active thread is one session of `agent`, which this
 *   conversation started and nothing has moved past: that agent (any of its
 *   models) continues it, on `host`, the computer its session lives on. API
 *   models may take over, for good: the session then no longer matches.
 *   `hostId` is that computer's ID, which stays when somebody renames it; a
 *   chat is given `host` as the computer is called now. `model` is the ID of
 *   the model it last ran on, which messages that name none go on with
 *   (`modelToGoOnWith`, your-agents-models.ts).
 * - `none`: no agent's session matches the thread; API models only.
 *
 * The server computes it from the transcript:
 * the chat's projection (`ChatSession.cliBinding`), the driver, which refuses
 * an agent the binding doesn't allow, and the head moves, which a bound
 * conversation refuses (its session can't go back).
 */
export const CLI_UNAVAILABLE_REASONS = ["api_model", "forked", "rolled_back", "session_lost", "mixed", "deleted"] as const;
export type CliUnavailableReason = (typeof CLI_UNAVAILABLE_REASONS)[number];

const agentKindSchema = z.enum(["claude-code", "codex", "antigravity"]);

export const cliBindingSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("fresh") }),
  z.object({ state: z.literal("bound"), agent: agentKindSchema, host: z.string().max(200).optional(), hostId: z.string().max(200).optional(), model: z.string().max(200).optional() }),
  z.object({
    state: z.literal("none"),
    reason: z.enum(CLI_UNAVAILABLE_REASONS),
    /** The agent whose session the conversation had, when one did. */
    agent: agentKindSchema.optional(),
    host: z.string().max(200).optional(),
    hostId: z.string().max(200).optional(),
  }),
]);
export type CliBinding = z.infer<typeof cliBindingSchema>;
/** The agent a conversation is bound to, with the model it last ran on: what messages that name none go on with. */
export type BoundAgent = Pick<Extract<CliBinding, { state: "bound" }>, "agent" | "model">;
export const boundAgentOf = (binding: CliBinding | null | undefined): BoundAgent | undefined => (binding?.state === "bound" ? { agent: binding.agent, ...(binding.model ? { model: binding.model } : {}) } : undefined);

/** Whether `agent` may run the next turn. Without a binding (a new chat, before its first message) every agent may. */
export function cliBindingAllows(binding: CliBinding | null | undefined, agent: AgentKind): boolean {
  if (!binding || binding.state === "fresh") return true;
  return binding.state === "bound" && binding.agent === agent;
}

/**
 * The agent of Your agents that did all the work of the conversation's active
 * thread so far; null once an API model worked in it (`api_model` names no
 * agent), and before anything has. The conversation's context is then that
 * agent's own: it measures it and makes room in it by itself.
 */
export function cliBindingAgent(binding: CliBinding | null | undefined): AgentKind | null {
  return binding && binding.state !== "fresh" ? (binding.agent ?? null) : null;
}

const labelOf = (agent: AgentKind | undefined) => (agent ? AGENT_LABELS[agent] : "The agent");

/** Why no agent's session matches the conversation, as the end of a sentence ("…: an API model has worked in it"). */
function reasonClause(binding: Extract<CliBinding, { state: "none" }>): string {
  switch (binding.reason) {
    case "api_model":
      return "an API model has worked in it";
    case "forked":
      return "it is a fork, and a fork continues on API models";
    case "rolled_back":
      return `${labelOf(binding.agent)}'s session for it went further than this point`;
    case "session_lost":
      return `${labelOf(binding.agent)}'s session for it is gone${binding.host ? ` from ${binding.host}` : ""}`;
    case "mixed":
      return "more than one agent session worked in it";
    case "deleted":
      return `${labelOf(binding.agent)}'s session for it still holds what was deleted here`;
  }
}

/**
 * What the model menu says about the agents it leaves out, or null when it
 * offers all of them: "CLI agents can't continue this chat: an API model has
 * worked in it.", "Only Claude Code can continue this chat: it runs in Claude
 * Code's own session."
 */
export function cliBindingNote(binding: CliBinding | null | undefined): string | null {
  if (!binding || binding.state === "fresh") return null;
  if (binding.state === "bound") {
    const label = AGENT_LABELS[binding.agent];
    return `Only ${label} can continue this chat: it runs in ${label}'s own session${binding.host ? ` on ${binding.host}` : ""}.`;
  }
  return `CLI agents can't continue this chat: ${reasonClause(binding)}.`;
}

/**
 * Why `agent` can't run the conversation's next turn, as the chat shows the
 * run's failure; null when it may. Names what can continue it.
 */
export function cliBindingRefusal(binding: CliBinding | null | undefined, agent: AgentKind): string | null {
  if (cliBindingAllows(binding, agent) || !binding) return null;
  const label = AGENT_LABELS[agent];
  if (binding.state === "bound") {
    const owner = AGENT_LABELS[binding.agent];
    return `${label} can't continue this chat: it runs in ${owner}'s own session${binding.host ? ` on ${binding.host}` : ""}. Continue with ${owner} or with an API model.`;
  }
  if (binding.state === "fresh") return null;
  return `${label} can't continue this chat: ${reasonClause(binding)}. Continue with an API model.`;
}

/**
 * Why a bound conversation can't move its head (Continue from here, Edit
 * message, another branch of it): its agent's session can't go back. Null
 * when it can. `forks`: whoever reads it can fork the chat instead, which a
 * teammate with the owner's prompt access can't.
 */
export function cliHeadMoveRefusal(binding: CliBinding | null | undefined, { forks = true }: { forks?: boolean } = {}): string | null {
  if (binding?.state !== "bound") return null;
  const refusal = `${AGENT_LABELS[binding.agent]} runs this chat in its own session, which can't go back to an earlier point.`;
  return forks ? `${refusal} Fork the chat from there instead: the fork continues on an API model.` : refusal;
}

/** Why nothing can be deleted from a bound conversation: its agent's own session holds it too, and only that session
 * decides what the agent reads. Null when it can. */
export function cliDeletionRefusal(binding: CliBinding | null | undefined): string | null {
  if (binding?.state !== "bound") return null;
  const label = AGENT_LABELS[binding.agent];
  return `${label} runs this chat in its own session, which keeps what is deleted here.`;
}

/** Why a conversation isn't compacted whose latest message or Resume names `model`: an agent of Your agents keeps the
 * context in its own session, and the server compacts for API models alone. One that names no model goes on with the agent
 * it is bound to. Null when it can be compacted. */
export function cliCompactionRefusal(binding: CliBinding | null | undefined, model: string | undefined): string | null {
  const agent = model ? agentOfModel(model) : binding?.state === "bound" ? binding.agent : null;
  if (!agent) return null;
  return cliBindingRefusal(binding, agent) ?? `${AGENT_LABELS[agent]} keeps this chat's context in its own session, and makes room in it by itself.`;
}
