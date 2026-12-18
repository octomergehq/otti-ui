/**
 * The account's AI connections as the Models page lists them: one list
 * of every connection, whatever its provider type, with the default first.
 * Enabled connections are the providers chats and agents may choose;
 * each offers the models of its catalog. An Open LLM Router
 * connection is an OpenAI-compatible one the router manages: the page
 * annotates it with its router status. Model IDs are unique across the
 * account's connections; duplicates made before that rule are flagged.
 *
 * The connection Your agents (`yourAgents`) is an
 * OpenAI-compatible one the server keeps: its models are the agents of the
 * account's agent hosts, managed in Settings → Your agents. Its kind reads as
 * Your agents, its details name the agents it offers, and an empty catalog
 * (no agent on offer, which the server reports as unreadable) offers none.
 */
import type { z } from "zod";
import type { contract } from "../../../../contract";
import { defaultEffortsOf, withDefaultEfforts, type CatalogModel, type DefaultEfforts } from "../../../../shared/model-catalog";
import type { OpenLlmRouterConnectionView, OpenLlmRouterState } from "../../../../shared/open-llm-router";
import type { TakenModelIds } from "@/app/components/ModelCatalogEditor";
import { MODEL_MAKER_NAMES, modelMakerOf, type ModelMaker } from "../../../../shared/model-maker";
import { AGENT_KINDS, type AgentKind } from "../../../../shared/agent-hosts";
import type { StatusTone } from "../settings-ui";
import { AI_PROVIDER_LABELS } from "../settings-status";
import { AGENT_MAKERS, agentLabel, listText } from "../agents/agent-names";

export type AiProviderSettings = z.infer<(typeof contract)["getAiProviderSettings"]["responses"][200]>;
type Connections = AiProviderSettings["connections"];

/** Every supported provider type. */
export type AiProviderType = keyof Connections;
/** The types an account creates, edits and deletes itself. */
export type ConnectionProvider = AiProviderType;
/** The types that share one create and edit form: a credential, then a catalog. */
export type ApiFormProvider = "anthropic_api_key" | "openai_api_key" | "openai_compatible";

/** An Open LLM Router connection: its router view, and whether this r5d can use it (the router configured here, with its client). */
export type RouterEntryInfo = { view: OpenLlmRouterConnectionView; available: boolean };
/** A model ID this connection shares with other connections, made before IDs were unique across connections. */
export type DuplicateModelId = { modelId: string; others: string[] };

export type ConnectionOf<P extends AiProviderType> = Connections[P][number];
export type ConnectionEntry = {
  [P in AiProviderType]: { key: string; type: P; connection: ConnectionOf<P>; router?: RouterEntryInfo; duplicates?: DuplicateModelId[] };
}[AiProviderType];
export type EditableEntry = ConnectionEntry;

/** A connection a sheet created or saved. */
export type SavedConnection = { provider: ConnectionProvider; connectionId: string; name: string; created: boolean };

/** Move focus to the first field of a step or form that just appeared in a sheet. */
export function focusFirstField(container: HTMLElement | null) {
  container
    ?.querySelector<HTMLElement>('input:not([type="hidden"]):not([disabled]), textarea:not([disabled]), button:not([disabled]), [role="combobox"]')
    ?.focus();
}

export const PROVIDER_ORDER: readonly AiProviderType[] = ["anthropic_api_key", "openai_api_key", "bedrock", "openai_compatible"];

export function providerLabel(type: AiProviderType): string {
  return AI_PROVIDER_LABELS[type];
}

/** A connection's kind as Settings → Models names it: an Open LLM Router connection is "Open LLM Router", the service it connects, and the connection Your agents is "Your agents", though both are OpenAI-compatible underneath. */
export function connectionKindLabel(entry: ConnectionEntry): string {
  return entry.router ? "Open LLM Router" : isYourAgents(entry) ? YOUR_AGENTS_KIND : providerLabel(entry.type);
}

/** Whether a connection's name already says its kind, such as an Open LLM Router connection named "Open LLM Router", so text beside the name leaves the kind out. */
export function connectionNameSaysKind(entry: ConnectionEntry): boolean {
  return entry.connection.name.toLowerCase().includes(connectionKindLabel(entry).toLowerCase());
}

/** "Name (kind)", or the name alone when it already says its kind. */
export function connectionNameWithKind(entry: ConnectionEntry): string {
  return connectionNameSaysKind(entry) ? entry.connection.name : `${entry.connection.name} (${connectionKindLabel(entry)})`;
}

export function entryKey(type: AiProviderType, id: string): string {
  return `${type}:${id}`;
}

/** The kind of the connection Your agents, as the list and its sheet name it. */
export const YOUR_AGENTS_KIND = "Your agents";

/** Whether a connection is Your agents: the server keeps it, and Settings → Your agents manages it. A
 * boolean, not a type guard: an OpenAI-compatible connection that isn't Your agents stays OpenAI-compatible. */
export function isYourAgents(entry: ConnectionEntry): boolean {
  return entry.type === "openai_compatible" && entry.connection.yourAgents === true;
}

/** The agent a model of Your agents runs, by its ID, as the server names them: `claude-code-<alias>`, `codex-<model>`, or `antigravity-<model>`. */
export function agentOfModel(modelId: string): AgentKind | null {
  if (/^codex(?:-|$)/.test(modelId)) return "codex";
  if (/^claude-code-/.test(modelId)) return "claude-code";
  return /^antigravity(?:-|$)/.test(modelId) ? "antigravity" : null;
}

/** The agents Your agents offers, in the agents' order. */
export function yourAgentsKinds(entry: ConnectionEntry): AgentKind[] {
  const kinds = new Set(connectionModels(entry).map((model) => agentOfModel(model.modelId)));
  return AGENT_KINDS.filter((kind) => kinds.has(kind));
}

/** All connections: the default first, then by name. */
export function listConnections(settings: AiProviderSettings): ConnectionEntry[] {
  const entries: ConnectionEntry[] = [];
  for (const type of PROVIDER_ORDER) {
    for (const connection of settings.connections[type]) {
      entries.push({ key: entryKey(type, connection.id), type, connection } as ConnectionEntry);
    }
  }
  return entries.sort(
    (first, second) =>
      Number(second.connection.isDefault) - Number(first.connection.isDefault) ||
      first.connection.name.localeCompare(second.connection.name, undefined, { sensitivity: "base" }) ||
      PROVIDER_ORDER.indexOf(first.type) - PROVIDER_ORDER.indexOf(second.type),
  );
}

/** A connection's models as chats and agents run them: each one's `defaultEffort` is the one it runs at when a
 * message names none, the default effort chosen for it in the connection, else the provider's. None when its
 * catalog can't be read, until it is saved again. The connection's `modelCatalog` keeps the
 * provider's default efforts, which its editor and its Open LLM Router sheet show beside the chosen ones. */
export function connectionModels(entry: ConnectionEntry): CatalogModel[] {
  const catalog = entry.connection.modelCatalog;
  return catalog ? withDefaultEfforts(catalog, connectionDefaultEfforts(entry)).models : [];
}

/** The default efforts chosen for a connection's models, by model ID; one a model no longer takes stays listed. */
export function connectionDefaultEfforts(entry: ConnectionEntry): DefaultEfforts {
  return defaultEffortsOf(entry.connection.defaultEfforts);
}

/** A connection's models as its catalog stores them, each with the provider's default effort: what a save of its
 * catalog sends, never `connectionModels`' (the chosen default efforts are saved apart). */
export function storedConnectionModels(entry: ConnectionEntry): CatalogModel[] {
  return entry.connection.modelCatalog?.models ?? [];
}

/** Who makes one of a connection's models (shared/model-maker.ts): a model of Your agents, its agent's maker. */
export function connectionModelMaker(entry: ConnectionEntry, model: Pick<CatalogModel, "modelId" | "displayName">): ModelMaker | null {
  if (isYourAgents(entry)) {
    const kind = agentOfModel(model.modelId);
    return kind ? AGENT_MAKERS[kind] : null;
  }
  return modelMakerOf({ displayName: model.displayName, modelId: model.modelId, connectionName: entry.connection.name, connectionKind: entry.type });
}

/** Who makes a connection's models, each maker once, for their marks on its row. */
export function connectionMakers(entry: ConnectionEntry): ModelMaker[] {
  const makers = new Set(connectionModels(entry).map((model) => connectionModelMaker(entry, model)));
  return (Object.keys(MODEL_MAKER_NAMES) as ModelMaker[]).filter((maker) => makers.has(maker));
}

/** The model IDs turned off for a connection in Settings → Models. */
export function connectionDisabledModelIds(entry: ConnectionEntry): ReadonlySet<string> {
  return new Set(entry.connection.disabledModelIds ?? []);
}

/** The account's effective default connection and model: `defaultModelId` on the default connection when present, else its first enabled model, else its first model. */
export function effectiveDefaultSelection(
  entries: readonly ConnectionEntry[],
  defaultModelId: string | null | undefined,
): { entry: ConnectionEntry; model: CatalogModel } | null {
  const entry = entries.find((candidate) => candidate.connection.isDefault);
  if (!entry) return null;
  const models = connectionModels(entry);
  if (!models.length) return null;
  const disabled = connectionDisabledModelIds(entry);
  const model = models.find((candidate) => candidate.modelId === defaultModelId) ?? models.find((candidate) => !disabled.has(candidate.modelId)) ?? models[0]!;
  return { entry, model };
}

/** Whether a model of `entry` is currently offered in the composer and to agents. */
export function isConnectionModelEnabled(
  entry: ConnectionEntry,
  modelId: string,
  defaultSelection: { entry: ConnectionEntry; model: CatalogModel } | null,
): boolean {
  if (!entry.connection.isDefault && !entry.connection.enabled) return false;
  if (defaultSelection && defaultSelection.entry.key === entry.key && defaultSelection.model.modelId === modelId) return true;
  return !connectionDisabledModelIds(entry).has(modelId);
}

/** Models of `entry` currently offered in the composer and to agents. */
export function connectionEnabledModels(
  entry: ConnectionEntry,
  defaultSelection: { entry: ConnectionEntry; model: CatalogModel } | null,
): CatalogModel[] {
  return connectionModels(entry).filter((model) => isConnectionModelEnabled(entry, model.modelId, defaultSelection));
}

/** How many models a connection offers, or that they can't be read. */
function modelCount(entry: ConnectionEntry, defaultSelection?: { entry: ConnectionEntry; model: CatalogModel } | null): string {
  if (entry.connection.modelCatalogUnreadable) return "models can't be read";
  const all = connectionModels(entry).length;
  if (!defaultSelection) {
    const enabled = entry.connection.isDefault || entry.connection.enabled ? all - connectionDisabledModelIds(entry).size : 0;
    if (enabled === all) return `${all} ${all === 1 ? "model" : "models"}`;
    return `${Math.max(0, enabled)} of ${all} enabled`;
  }
  const enabled = connectionEnabledModels(entry, defaultSelection).length;
  if (enabled === all) return `${all} ${all === 1 ? "model" : "models"}`;
  return `${enabled} of ${all} enabled`;
}

/** A few words that tell connections apart: the key, the region, the endpoint, and how many models it offers. */
export function connectionDetail(
  entry: ConnectionEntry,
  defaultSelection?: { entry: ConnectionEntry; model: CatalogModel } | null,
): { text: string; spoken: string } {
  const models = modelCount(entry, defaultSelection);
  if (entry.router) {
    return entry.router.available
      ? { text: models, spoken: `Open LLM Router, ${models}` }
      : { text: "Open LLM Router isn't configured on this installation", spoken: "Open LLM Router isn't configured on this installation" };
  }
  if (isYourAgents(entry)) {
    // Its address is a placeholder the server never contacts: the agents it offers tell it apart.
    const agents = yourAgentsKinds(entry).map(agentLabel);
    if (!agents.length) return { text: "No signed-in agents connected", spoken: "Your agents, no signed-in agents connected" };
    const text = `${listText(agents)} · ${models}`;
    return { text, spoken: `Your agents, ${text.replace(" · ", ", ")}` };
  }
  switch (entry.type) {
    case "anthropic_api_key":
    case "openai_api_key":
      return entry.connection.masked
        ? { text: `API key ${entry.connection.masked} · ${models}`, spoken: `API key saved, ${models}` }
        : { text: `No API key saved · ${models}`, spoken: `No API key saved, ${models}` };
    case "bedrock": {
      const region = entry.connection.region ?? "No region set";
      return { text: `${region} · ${models}`, spoken: `${region}, ${models}` };
    }
    case "openai_compatible": {
      const text = entry.connection.baseUrl ? entry.connection.baseUrl.replace(/^https:\/\//, "") : "No base URL set";
      return { text: `${text} · ${models}`, spoken: `${entry.connection.baseUrl ?? text}, ${models}` };
    }
  }
}

const ROUTER_STATUS: Record<OpenLlmRouterConnectionView["status"], { label: string; tone: StatusTone }> = {
  active: { tone: "ok", label: "Connected" },
  needs_reconnect: { tone: "error", label: "Reconnect needed" },
  revocation_pending: { tone: "warn", label: "Disconnecting" },
  disconnected: { tone: "muted", label: "Disconnected" },
};

/** An Open LLM Router connection's status, as its row and its sheet show it. */
export function routerStatus(info: RouterEntryInfo): { label: string; tone: StatusTone } {
  return info.available ? ROUTER_STATUS[info.view.status] : { label: "Not configured", tone: "warn" };
}

/** For each connection (by entry key), the model IDs it shares with other connections. */
export function duplicateModelIds(entries: readonly ConnectionEntry[]): Map<string, DuplicateModelId[]> {
  const owners = new Map<string, ConnectionEntry[]>();
  for (const entry of entries) for (const model of connectionModels(entry)) owners.set(model.modelId, [...(owners.get(model.modelId) ?? []), entry]);
  const duplicates = new Map<string, DuplicateModelId[]>();
  for (const [modelId, sharing] of owners) {
    if (sharing.length < 2) continue;
    for (const entry of sharing)
      duplicates.set(entry.key, [...(duplicates.get(entry.key) ?? []), { modelId, others: sharing.filter((other) => other !== entry).map((other) => other.connection.name) }]);
  }
  return duplicates;
}

/** The list's entries with their Open LLM Router status and the model IDs they share with others. */
export function annotateConnections(entries: readonly ConnectionEntry[], router: OpenLlmRouterState | null): ConnectionEntry[] {
  const views = new Map((router?.connections ?? []).map((view) => [view.connectionId, view]));
  const duplicates = duplicateModelIds(entries);
  return entries.map((entry) => {
    const view = entry.type === "openai_compatible" ? views.get(entry.connection.id) : undefined;
    const shared = duplicates.get(entry.key);
    return {
      ...entry,
      ...(view ? { router: { view, available: !!router?.configured && view.available !== false } } : {}),
      ...(shared?.length ? { duplicates: shared } : {}),
    } as ConnectionEntry;
  });
}

/** The model IDs the account's connections offer, `except`'s aside, each with the names of the connections that offer it: what an editor may not take. */
export function takenModelIds(entries: readonly ConnectionEntry[], except?: string): TakenModelIds {
  const taken = new Map<string, string[]>();
  for (const entry of entries) {
    if (entry.connection.id === except) continue;
    for (const model of connectionModels(entry)) taken.set(model.modelId, [...(taken.get(model.modelId) ?? []), entry.connection.name]);
  }
  return taken;
}
