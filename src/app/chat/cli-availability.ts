/**
 * The models a chat's next turn may run on. A CLI agent of Your agents runs a
 * conversation only while its own session holds exactly the conversation's
 * history: the server says which agent that is (`ChatSession.cliBinding`,
 * shared/cli-binding.ts), and it refuses a turn of another. So the chat's model
 * menus offer only what the binding allows, and every API model: the composer,
 * the prompts that start from it (a reply to the agent's requests, an MCP
 * App's message), Resume, the editors of the draft, of queued messages and of
 * an earlier message (whose edit is a thread of its own, `editCliBinding`), and
 * cascade resume's Switch all, which offers what every session it switches
 * allows. A menu that leaves an agent out says why (`cliModelNote`). A new chat
 * has no binding yet: its menus offer everything.
 */
import { AGENT_KINDS, AGENT_LABELS, agentOfModel, type AgentKind } from "../../../shared/agent-hosts";
import { cliBindingAllows, cliBindingNote, type CliBinding } from "../../../shared/cli-binding";
import { blockDepth, type ChatOutline, type ChatOutlineItemKind } from "../../../shared/chat-outline";
import { sameConnection, type ContextSelection } from "../../../shared/model-selection";
import { listText } from "../settings/agents/agent-names";
import { offeredModel, providerOf, type ModelProviderOption, type ModelProviders } from "./model-selection";
import type { TranscriptItems } from "./transcript-model";

/** Whether a provider is the connection Your agents, whose models are the CLI agents of the account's computers. */
function isYourAgentsProvider(provider: ModelProviderOption): boolean {
  return provider.agentHosts !== undefined;
}

/** The agent a selection runs on: a model of Your agents, by its ID; null for an API model or a selection these providers don't name. */
function selectionAgent(providers: ModelProviders, selection: ContextSelection | null | undefined): AgentKind | null {
  if (!selection?.model) return null;
  const provider = providerOf(providers, selection.connection);
  return provider && isYourAgentsProvider(provider) ? agentOfModel(selection.model) : null;
}

/**
 * The agent a recorded message's context runs it on: the model it names, else its connection's default model, else
 * the scope's default (what a message that names no model runs on); null for an API model, or one these providers
 * don't offer.
 */
export function contextAgent(providers: ModelProviders | null | undefined, context: ContextSelection): AgentKind | null {
  if (!providers) return null;
  if (context.model) return selectionAgent(providers, context);
  if (context.connection) {
    const provider = providerOf(providers, context.connection);
    return provider && isYourAgentsProvider(provider) ? agentOfModel(provider.defaultModel) : null;
  }
  return selectionAgent(providers, providers.defaultSelection);
}

/** The agents a model of Your agents runs among these providers' models. */
function offeredAgents(providers: ModelProviders): Set<AgentKind> {
  const agents = new Set<AgentKind>();
  for (const provider of providers.providers) {
    if (!isYourAgentsProvider(provider)) continue;
    for (const model of provider.models) {
      const agent = agentOfModel(model.modelId);
      if (agent) agents.add(agent);
    }
  }
  return agents;
}

/** The agents `providers` offer that `scoped` leaves out, in the agents' order. */
function leftOutAgents(providers: ModelProviders, scoped: ModelProviders): AgentKind[] {
  if (scoped === providers) return [];
  const offered = offeredAgents(providers);
  const kept = offeredAgents(scoped);
  return AGENT_KINDS.filter((agent) => offered.has(agent) && !kept.has(agent));
}

/** Scoped providers, by the providers they were made of and the agents they allow, so each keeps its identity. */
const scopedCache = new WeakMap<ModelProviders, Map<string, ModelProviders>>();

/**
 * `providers` offering only the agents `allows` lets through: a model of Your
 * agents whose agent it doesn't (or whose ID names no agent, unless every agent
 * is allowed) is left out, and so is a provider left without models. Defaults
 * that name what was left out (`defaultSelection`, `defaultConnection`, a new
 * chat's `initial`) go, so `resolveModelSelection` falls back to a model on
 * offer; a provider that keeps some models defaults to its first when its
 * default went. The same providers when nothing is left out; otherwise one
 * object per providers and allowed agents, so a menu's choice and everything
 * that depends on it keep their identity across renders.
 */
function scopeProviders(providers: ModelProviders, allows: (agent: AgentKind) => boolean): ModelProviders {
  const allowed = AGENT_KINDS.filter(allows);
  if (allowed.length === AGENT_KINDS.length) return providers;
  const key = allowed.join(",");
  let byAgents = scopedCache.get(providers);
  const known = byAgents?.get(key);
  if (known) return known;

  const kept: ModelProviderOption[] = [];
  let changed = false;
  for (const provider of providers.providers) {
    if (!isYourAgentsProvider(provider)) {
      kept.push(provider);
      continue;
    }
    const models = provider.models.filter((model) => {
      const agent = agentOfModel(model.modelId);
      return agent !== null && allows(agent);
    });
    if (models.length === provider.models.length) {
      kept.push(provider);
      continue;
    }
    changed = true;
    const first = models[0];
    if (!first) continue;
    kept.push({ ...provider, models, defaultModel: models.some((model) => model.modelId === provider.defaultModel) ? provider.defaultModel : first.modelId });
  }

  let result = providers;
  if (changed) {
    const offers = (selection: ContextSelection | null | undefined) =>
      !!selection && !!offeredModel(kept.find((provider) => sameConnection(provider.connection, selection.connection)), selection.model);
    result = {
      ...providers,
      providers: kept,
      defaultConnection: kept.some((provider) => sameConnection(provider.connection, providers.defaultConnection)) ? providers.defaultConnection : null,
      defaultSelection: offers(providers.defaultSelection) ? providers.defaultSelection : null,
      initial: offers(providers.initial) ? providers.initial : null,
    };
  }
  if (!byAgents) {
    byAgents = new Map();
    scopedCache.set(providers, byAgents);
  }
  byAgents.set(key, result);
  return result;
}

/**
 * The providers a conversation with this binding may run its next turn on:
 * its agent's models when it is bound, none of Your agents' when no agent's
 * session matches it, every model while it is fresh, and every model without a
 * binding (a new chat). API models stay. The same object for the same
 * providers and the same agents allowed.
 */
export function scopeProvidersToBinding(providers: ModelProviders, binding: CliBinding | null | undefined): ModelProviders {
  return scopeProviders(providers, (agent) => cliBindingAllows(binding, agent));
}

/** The providers every one of these bindings allows: what a choice that applies to all their conversations may offer (cascade resume's Switch all). */
export function scopeProvidersToBindings(providers: ModelProviders, bindings: ReadonlyArray<CliBinding | null | undefined>): ModelProviders {
  return scopeProviders(providers, (agent) => bindings.every((binding) => cliBindingAllows(binding, agent)));
}

/**
 * What a model menu says about the agents this binding leaves out of these
 * providers (`cliBindingNote`): null when it leaves none out, also when the
 * account offers no agent of Your agents at all. A team's own chat runs none of
 * them, whoever writes: its menu says so to someone who has some, and to
 * someone without another model what their messages run on there.
 */
export function cliModelNote(providers: ModelProviders, binding: CliBinding | null | undefined): string | null {
  if (providers.teamChat) {
    const notes = [
      providers.providers.length ? null : "In a team's chat your messages run on a model of yours.",
      providers.teamChat.leavesOutAgents ? `${listText(AGENT_KINDS.map((kind) => AGENT_LABELS[kind]))} run only in your own chats.` : null,
    ].filter(Boolean);
    return notes.length ? notes.join(" ") : null;
  }
  return scopeProvidersToBinding(providers, binding) === providers ? null : cliBindingNote(binding);
}

/** Whether scoping kept the scope's default model, which a message that names no model runs on: else such a message must name the one it shows. */
export function keepsDefaultModel(providers: ModelProviders, scoped: ModelProviders): boolean {
  return scoped === providers || !providers.defaultSelection || scoped.defaultSelection === providers.defaultSelection;
}

/** "Fix login, Review PR and 2 others". */
function sessionsText(names: readonly string[]): string {
  if (names.length <= 3) return listText(names);
  const others = names.length - 2;
  return `${names.slice(0, 2).join(", ")} and ${others} others`;
}

/**
 * What a menu offering only what every one of several conversations allows
 * says about the agents it leaves out (cascade resume's Switch all): each such
 * agent and the conversations it can't continue, "Claude Code isn't offered:
 * it can't continue Fix login." Null when it leaves none out.
 */
export function cliModelNoteForAll(providers: ModelProviders, conversations: ReadonlyArray<{ name: string; binding: CliBinding | null | undefined }>): string | null {
  const scoped = scopeProvidersToBindings(providers, conversations.map((conversation) => conversation.binding));
  const left = leftOutAgents(providers, scoped);
  if (!left.length) return null;
  // Agents left out by the same conversations share one sentence.
  const groups = new Map<string, { agents: AgentKind[]; names: string[] }>();
  for (const agent of left) {
    const names = conversations.filter((conversation) => !cliBindingAllows(conversation.binding, agent)).map((conversation) => conversation.name);
    const key = JSON.stringify(names);
    const group = groups.get(key) ?? { agents: [], names };
    group.agents.push(agent);
    groups.set(key, group);
  }
  return [...groups.values()]
    .map(({ agents, names }) => {
      const several = agents.length > 1;
      return `${listText(agents.map((agent) => AGENT_LABELS[agent]))} ${several ? "aren't" : "isn't"} offered: ${several ? "they" : "it"} can't continue ${sessionsText(names)}.`;
    })
    .join(" ");
}

/**
 * The binding an edit of an earlier message runs under. The edit continues
 * from the edited message's parent, a thread of its own: without agent work
 * before the message on the path (an edit of the first message, say), any agent
 * may start a session for it; after agent work only API models may run it, for
 * the reason the chat's binding gives when it gives one. A bound chat edits
 * nothing (`cliHeadMoveRefusal`). Undefined without the chat's binding.
 */
export function editCliBinding(chat: CliBinding | null | undefined, workBefore: boolean): CliBinding | undefined {
  if (!chat) return undefined;
  if (!workBefore) return { state: "fresh" };
  return chat.state === "none" ? chat : { state: "none", reason: "api_model" };
}

/** The kinds of item block a model's step shows as. */
const STEP_KINDS: ReadonlySet<ChatOutlineItemKind> = new Set<ChatOutlineItemKind>(["answer", "text", "question", "form", "app"]);

/**
 * Whether the displayed path has agent work before `depth`: a model's step
 * (agent text, questions, an environment request, an MCP App, tool work) or
 * a context reset (only an API model's context is compacted). The outline
 * covers the whole path, loaded or not; a loaded item says so as well. A
 * section that is not loaded has agent work: only a long chat has one.
 */
export function agentWorkBefore(items: TranscriptItems, outline: ChatOutline, depth: number): boolean {
  for (const { depth: at, node } of items.loaded) {
    if (at >= depth) break;
    if (node.type === "assistant_message" || (node.type === "user_message" && node.freshContext)) return true;
  }
  return outline.blocks.some((block) => blockDepth(block) < depth && (block.type === "item" ? STEP_KINDS.has(block.kind) : block.type === "gap" || Object.keys(block.calls).length > 0));
}
