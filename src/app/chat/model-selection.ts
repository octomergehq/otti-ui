import type { z } from "zod";
import type { contract } from "../../../contract";
import { MODEL_EFFORT_LABELS, isModelEffort, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import { runOptionLabels, runOptionsOf, settledRunOptions, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { availableRunOptions, modelEffortFor, modelLabel, recordedModelLabel } from "../../../shared/model-catalog";
import { contextSelectionOf, sameConnection, shownSelectionOf, type ContextSelection, type ModelConnectionRef, type ModelSelection } from "../../../shared/model-selection";
import { agentOfModel } from "../../../shared/agent-hosts";
import { modelMakerOf, type ModelMaker } from "../../../shared/model-maker";
import { agentCatalogModel } from "../../../shared/your-agents-models";
import { listText, OTTI_CONNECT, runsOttiConnect } from "../settings/agents/agent-names";

/**
 * The composer's model and its options: the effort, and for a model that
 * offers them the speed (Fast) and OpenAI's Daybreak. The server lists the
 * providers a project and branch may choose (`getModelProviders`): the enabled
 * connections and the default, each with its models and what each accepts. A chat
 * shows what its last message ran on; a new chat what the server's `initial`
 * says (the account's last choice, else the scope's default model at its
 * default effort).
 */
export type ModelProviders = z.infer<(typeof contract)["getModelProviders"]["responses"][200]>;
export type ModelProviderOption = ModelProviders["providers"][number];
export type OfferedModel = ModelProviderOption["models"][number];

/** `getModelProviders`' key for a project and branch (neither for a workspace chat): the composer's, which a chat
 * loaded before it opens fills too (chat-prefetch.ts). */
export const modelProvidersQueryKey = (projectId: string | null | undefined, branchName: string | null | undefined) =>
  ["getModelProviders", projectId ?? null, branchName ?? null] as const;
/**
 * A model a shared session names, as its owner's catalog names it: what
 * a transcript names a model by when its reader has none of the owner's
 * providers. Everyone who reads the session gets this much
 * (`getPublicSessionModel`); a teammate also its context window
 * (`getTeamSessionModel`).
 */
export type SharedSessionModel = NonNullable<z.infer<(typeof contract)["getPublicSessionModel"]["responses"][200]>["model"]>;

/** The kinds of connection, as pickers name them next to a connection's own name. */
export const PROVIDER_KIND_LABELS: Record<ModelConnectionRef["provider"], string> = {
  anthropic_api_key: "Anthropic",
  openai_api_key: "OpenAI",
  bedrock: "AWS Bedrock",
  openai_compatible: "OpenAI-compatible",
};

/**
 * What the model menu says beside a provider's name, as text and as it is
 * announced: what the connection is. The connection Your agents (`agentHosts`)
 * names the connector and the computers that offer its agents, in the order
 * turns try them ("Octomerge Connect · laptop"), as the landing page draws the menu:
 * it is an OpenAI-compatible connection only underneath. Any other connection
 * says its kind ("Anthropic"), unless its name already does. Null for nothing.
 */
export function providerNote(provider: ModelProviderOption): { text: string; spoken: string } | null {
  if (provider.agentHosts) {
    if (!provider.agentHosts.length) return null;
    const labels = provider.agentHosts.map((host) => host.label);
    const connectors = [...new Set(provider.agentHosts.map((host) => (runsOttiConnect({ name: host.connector }) ? OTTI_CONNECT.name : host.connector)).filter(Boolean))];
    if (!connectors.length) return { text: labels.join(", "), spoken: `on ${listText(labels)}` };
    return { text: `${connectors.join(", ")} · ${labels.join(", ")}`, spoken: `from ${listText(connectors)} on ${listText(labels)}` };
  }
  const kind = PROVIDER_KIND_LABELS[provider.connection.provider];
  return provider.name.toLowerCase().includes(kind.toLowerCase()) ? null : { text: kind, spoken: kind };
}

/** What a composer asks for: any part of a selection, as a recorded context names it. */
export type WantedModelSelection = ContextSelection;

export function providerOf(providers: ModelProviders, connection: ModelConnectionRef | undefined): ModelProviderOption | undefined {
  return connection ? providers.providers.find((provider) => sameConnection(provider.connection, connection)) : undefined;
}

/** Whether a connection is Your agents, also while none of its models is on offer and no provider lists it. */
export function isYourAgents(providers: ModelProviders | null | undefined, connection: ModelConnectionRef | undefined): boolean {
  return !!providers && (sameConnection(providers.yourAgents?.connection, connection) || providerOf(providers, connection)?.agentHosts !== undefined);
}

/** Whether a model of a provider isn't on offer because its agent is signed out on every computer that has it: a chat that
 * is the agent's keeps it in its menu (cli-availability.ts). */
export function isSignedOut(providers: ModelProviders, provider: ModelProviderOption, modelId: string): boolean {
  const agent = provider.agentHosts ? agentOfModel(modelId) : null;
  return !!agent && !!providers.yourAgents?.signedOut.includes(agent);
}

/** A connection's name in these providers; undefined for one they don't name. */
const connectionNameOf = (providers: ModelProviders | null | undefined, connection: ModelConnectionRef | undefined): string | undefined =>
  !providers ? undefined : (providerOf(providers, connection)?.name ?? (isYourAgents(providers, connection) ? providers.yourAgents?.name : undefined));

export function offeredModel(provider: ModelProviderOption | undefined, modelId: string | undefined): OfferedModel | undefined {
  return provider && modelId ? provider.models.find((model) => model.modelId === modelId) : undefined;
}

/** Who makes a provider's model, for its mark: from the model's names and its connection's name and kind (`modelMakerOf`). */
export function offeredModelMaker(provider: ModelProviderOption, model: Pick<OfferedModel, "modelId" | "displayName">): ModelMaker | null {
  return modelMakerOf({ displayName: model.displayName, modelId: model.modelId, connectionName: provider.name, connectionKind: provider.connection.provider });
}

/**
 * The provider and model these providers offer for a recorded model: on its
 * connection when it names one of theirs, else wherever the ID is offered (IDs
 * are unique across an account's connections). A connection that isn't theirs
 * was removed since, or is another member's in a team's own chat: the model has
 * the same name there.
 */
function offeredRecordedModel(providers: ModelProviders | null | undefined, modelId: string, connection: ModelConnectionRef | undefined): { provider: ModelProviderOption; model: OfferedModel } | undefined {
  if (!providers) return undefined;
  const own = providerOf(providers, connection);
  for (const provider of own ? [own] : providers.providers) {
    const model = offeredModel(provider, modelId);
    if (model) return { provider, model };
  }
  return undefined;
}

/** An effort as chips and sentences name it ("High"); one this version doesn't list, as it was recorded. */
export function effortText(effort: string): string {
  return isModelEffort(effort) ? MODEL_EFFORT_LABELS[effort] : effort;
}

/** A model's name with its effort, "Claude Opus 5.6 · High", or the name alone without one; then its speed and Daybreak, when it runs with them. */
export function modelWithEffort(name: string, effort: string | undefined, options: Pick<ModelRunOptions, "speed" | "daybreak"> = {}): string {
  return [name, ...(effort ? [effortText(effort)] : []), ...runOptionLabels(options)].join(" · ");
}

/** How a transcript names the model an ID recorded: its name (the ID when no display name is known; a Claude Code alias by what ran), the efforts it takes and who makes it. */
export type RecordedModel = { name: string; efforts: readonly ModelEffort[]; maker: ModelMaker | null };

/**
 * How a transcript names a recorded model, in the order of what the
 * reader knows: the model as the reader's own providers offer it (an owner's
 * chat), else as its owner's catalog names it (`shared`: a teammate's read of
 * a shared session, or the owner's through its team), else an agent's model
 * of Your agents by what its ID says, else its ID alone, with who makes it as
 * far as its ID, its connection's kind and its connection's name
 * (`connectionName`, as a subagent's start records it) say. `ran` is the
 * model that answered, by its maker's ID, where the record has it (`ranModel`).
 */
export function recordedModel(
  providers: ModelProviders | null | undefined,
  shared: SharedSessionModel | null | undefined,
  recorded: { model: string; connection?: ModelConnectionRef; connectionName?: string; ran?: string },
): RecordedModel {
  const offered = offeredRecordedModel(providers, recorded.model, recorded.connection);
  if (offered) return { name: recordedModelLabel(offered.model, [recorded.ran]), efforts: offered.model.efforts, maker: offeredModelMaker(offered.provider, offered.model) };
  if (shared?.modelId === recorded.model) return { name: recordedModelLabel(shared, [recorded.ran]), efforts: shared.efforts, maker: shared.maker };
  // An agent's model that no computer offers now has its name all the same.
  const own = isYourAgents(providers, recorded.connection) ? agentCatalogModel(recorded.model) : null;
  return {
    name: recordedModelLabel(own ?? { modelId: recorded.model }, [recorded.ran]),
    efforts: own?.efforts ?? [],
    maker: modelMakerOf({ displayName: own?.displayName, modelId: recorded.model, connectionName: recorded.connectionName ?? connectionNameOf(providers, recorded.connection), connectionKind: recorded.connection?.provider }),
  };
}

/** The provider's default model here (the scope's default on its default provider, else its first). */
function providerDefaultModel(provider: ModelProviderOption): OfferedModel | undefined {
  return offeredModel(provider, provider.defaultModel) ?? provider.models[0];
}

/** The effort a model runs a wanted effort at: that effort when the model accepts it, else its default; none for a model without efforts. */
export function offeredEffort(model: Pick<OfferedModel, "modelId" | "efforts" | "defaultEffort">, wanted: ModelEffort | undefined): ModelEffort | undefined {
  const result = modelEffortFor(model, wanted && model.efforts.includes(wanted) ? wanted : undefined);
  return "effort" in result ? result.effort : undefined;
}

/** A model of a provider, at the wanted effort when it accepts it, else at its default effort, and with the wanted speed and Daybreak where it offers them. */
export function selectionOn(provider: ModelProviderOption, model: OfferedModel, wanted: ModelRunOptions): ModelSelection {
  const effort = offeredEffort(model, wanted.effort);
  return { connection: provider.connection, model: model.modelId, ...(effort ? { effort } : {}), ...availableRunOptions(model, wanted) };
}

/** The providers without the offer of OpenAI's Daybreak, for messages other people send: its terms let an approved
 * account use it for its own work and not extend it to others. */
export function withoutDaybreak(providers: ModelProviders): ModelProviders {
  return { ...providers, providers: providers.providers.map((provider) => ({ ...provider, models: provider.models.map(({ daybreak: _daybreak, ...model }) => model) })) };
}

/** The wanted connection and model as these providers offer them, or null when they don't. */
export function offeredSelection(providers: ModelProviders, wanted: ContextSelection): ModelSelection | null {
  const provider = providerOf(providers, wanted.connection);
  const model = offeredModel(provider, wanted.model);
  return provider && model ? selectionOn(provider, model, wanted) : null;
}

/**
 * For a model of Your agents that its agent no longer offers (one that came
 * with an account's Daybreak, say), that agent's first model: it goes on with
 * the chat's session, which a model of another provider would end for good.
 */
function sameAgentSelection(providers: ModelProviders, wanted: ContextSelection): ModelSelection | null {
  const provider = providerOf(providers, wanted.connection);
  const agent = provider?.agentHosts && wanted.model ? agentOfModel(wanted.model) : null;
  const model = agent ? provider?.models.find((candidate) => agentOfModel(candidate.modelId) === agent) : undefined;
  return provider && model ? selectionOn(provider, model, wanted) : null;
}

/**
 * The selection a composer shows and sends: the wanted connection and model
 * when the project and branch offer them, at the wanted effort when the model
 * accepts it (else at the model's default effort), with the wanted speed and
 * Daybreak where it offers them. For an agent's model that is no longer
 * offered, another one of that agent (an agent without any on offer stays among
 * its chat's providers, cli-availability.ts). A connection named without a model (an older
 * context) runs that connection's default model. Otherwise the scope's default
 * model at its default effort, or with the options named alone. A model
 * without efforts has none. Null without providers.
 */
export function resolveModelSelection(providers: ModelProviders, wanted: WantedModelSelection | null | undefined): ModelSelection | null {
  const named = wanted?.model && wanted.connection ? (offeredSelection(providers, wanted) ?? sameAgentSelection(providers, wanted)) : null;
  if (named) return named;
  if (wanted?.connection && !wanted.model) {
    const provider = providerOf(providers, wanted.connection);
    const model = provider && providerDefaultModel(provider);
    if (provider && model) return selectionOn(provider, model, wanted);
  }
  // In a team's own chat the last message may have run on another member's connection: the same model on one's own goes
  // on with it, else what a new chat of one's own starts with, as the server chooses for a message that names none.
  if (providers.teamChat && wanted?.connection && !providerOf(providers, wanted.connection)) {
    for (const provider of providers.providers) {
      const model = offeredModel(provider, wanted.model);
      if (model) return selectionOn(provider, model, wanted);
    }
    const initial = providers.initial ? offeredSelection(providers, providers.initial) : null;
    if (initial) return initial;
  }
  // Options named alone keep the default model with them.
  const optionsAlone = wanted && !wanted.model ? runOptionsOf(wanted) : {};
  const scopeDefault = providers.defaultSelection;
  if (scopeDefault) {
    const offered = offeredSelection(providers, { ...scopeDefault, ...optionsAlone });
    if (offered) return offered;
  }
  const provider = providers.providers.find((candidate) => sameConnection(candidate.connection, providers.defaultConnection)) ?? providers.providers[0];
  const model = provider && providerDefaultModel(provider);
  return provider && model ? selectionOn(provider, model, optionsAlone) : null;
}

/** The scope's default: what a message that names no model runs on. */
export function defaultModelSelection(providers: ModelProviders): ModelSelection | null {
  return resolveModelSelection(providers, providers.defaultSelection ?? {});
}

/** "Claude Opus 4.6 · High", or the model's name alone when it takes no effort; its speed and Daybreak follow when it runs with them. */
export function modelSelectionText(providers: ModelProviders, selection: ModelSelection): string {
  const model = offeredModel(providerOf(providers, selection.connection), selection.model);
  return modelWithEffort(model ? modelLabel(model) : selection.model, selection.effort, selection);
}

/** The context fields a message sends for a selection: a model only with its connection, options only with a model. */
export function messageModelFields(selection: ContextSelection | null | undefined): ContextSelection {
  if (!selection?.connection) return {};
  if (!selection.model) return { connection: selection.connection };
  return { connection: selection.connection, model: selection.model, ...settledRunOptions(selection) };
}

/** The selection a recorded context or a stored draft names, when it names a model or a connection. */
export function namedSelection(value: unknown): ContextSelection | undefined {
  const selection = contextSelectionOf(value);
  return selection.connection ? selection : undefined;
}

/**
 * How a recorded selection reads: "Claude Opus 4.6 · High", with the
 * provider's display name when it is offered, and who makes the model, for
 * its mark. A teammate reading a shared session has none of the owner's
 * providers (`providers` null): the model as the owner's catalog names it
 * (`shared`) and the provider's kind. Anyone who reads a published chat isn't
 * told the provider (null).
 */
export function recordedSelectionLabel(providers: ModelProviders | null | undefined, recorded: unknown, shared?: SharedSessionModel | null): { provider: string | null; model: string; maker: ModelMaker | null } {
  const selection = shownSelectionOf(recorded);
  const providerName = selection.connection
    // In a team's own chat it may be another member's, whose name nobody else reads.
    ? (connectionNameOf(providers, selection.connection) ?? (providers && !providers.teamChat ? `Provider ${selection.connection.connectionId}` : PROVIDER_KIND_LABELS[selection.connection.provider]))
    : selection.model ? null : "Default provider";
  if (!selection.model) return { provider: providerName, model: modelWithEffort("Default model", selection.effort, selection), maker: null };
  const named = recordedModel(providers, shared, { model: selection.model, ...(selection.connection ? { connection: selection.connection } : {}) });
  return { provider: providerName, model: modelWithEffort(named.name, selection.effort, selection), maker: named.maker };
}

/**
 * A recorded selection as a turn's divider shows what the turn ran on,
 * the way the composer's chip shows a selection: the model's name
 * (its display name as the reader's providers offer it, else as the session's
 * owner's catalog names it (`shared`), else its ID; "Default model" when
 * the selection names none), the efforts the model takes, for the chip's
 * effort mark, the effort, the speed and Daybreak it ran with, and who makes
 * the model, for its mark; the title names the provider, the model's ID and
 * its options, as the chip's does. `ran` is the model that answered, where the
 * record has it (`ranModel`). Null when the selection names neither a
 * model nor an option.
 */
export function recordedModelChip(
  providers: ModelProviders | null | undefined,
  selection: ContextSelection,
  shared?: SharedSessionModel | null,
  ran?: string,
): ({ name: string; efforts: readonly ModelEffort[]; title: string; maker: ModelMaker | null } & ModelRunOptions) | null {
  const options = settledRunOptions(selection);
  if (!selection.model && !Object.keys(options).length) return null;
  // A model without its connection is a published chat's, whose reader isn't told where it runs.
  const providerName = connectionNameOf(providers, selection.connection) ?? (selection.connection ? PROVIDER_KIND_LABELS[selection.connection.provider] : selection.model ? null : "Default provider");
  const title = [...(providerName ? [providerName] : []), selection.model ?? "default model", ...(selection.effort ? [`effort ${selection.effort}`] : []), ...runOptionLabels(options)].join(" · ");
  const model = selection.model ? recordedModel(providers, shared, { model: selection.model, ...(selection.connection ? { connection: selection.connection } : {}), ...(ran ? { ran } : {}) }) : undefined;
  return {
    name: model?.name ?? "Default model",
    efforts: model?.efforts ?? [],
    ...options,
    title,
    maker: model?.maker ?? null,
  };
}
