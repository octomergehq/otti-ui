import { z } from "zod";
import { MODEL_EFFORTS, MODEL_EFFORT_LABELS, isModelEffort, modelEffortSchema, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import { settledRunOptions, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { agentModelLabel, agentOfModel } from "./agent-hosts";
import { modelCostRateSchema, parseModelCostRate, type ModelCostRate } from "./model-pricing";
import type { AiProviderType } from "./model-selection";

/**
 * A provider connection's models: each by its own ID, with the
 * reasoning efforts it accepts and the one it runs at by default. There are no
 * tiers: r5d sends the effort chosen per message (or a model's default) in the
 * connection kind's own parameter. A model without efforts takes none, such as
 * an ID that pins an effort (`claude-opus-5-6-max`). Stored in
 * `user_ai_provider_connections."modelCatalog"`.
 */

/** The efforts each connection kind's API accepts, as the installed AI SDKs
 * send them: OpenAI-compatible `reasoning_effort` (any value), OpenAI
 * `reasoningEffort` (`none`…`max`), Anthropic `effort` and Bedrock
 * `reasoningConfig.maxReasoningEffort` (`low`…`max`). */
export const CONNECTION_KIND_EFFORTS: Record<AiProviderType, readonly ModelEffort[]> = {
  anthropic_api_key: ["low", "medium", "high", "xhigh", "max"],
  openai_api_key: ["none", "minimal", "low", "medium", "high", "xhigh", "max"],
  bedrock: ["low", "medium", "high", "xhigh", "max"],
  openai_compatible: MODEL_EFFORTS,
};

/** A model's description is written for agents (`r5dctl get models`) and shown in pickers. */
export const MODEL_DESCRIPTION_MAX_LENGTH = 500;
export const MODEL_ID_MAX_LENGTH = 200;
/** A model's display name, shown in menus instead of its ID. */
export const MODEL_DISPLAY_NAME_MAX_LENGTH = 200;
/** A model connection's name and address, as people type them. */
export const CONNECTION_NAME_MAX_LENGTH = 200;
export const CONNECTION_ADDRESS_MAX_LENGTH = 2048;
export const MAX_CATALOG_MODELS = 200;
/** The catalog's limits on a model's context window and output limit, in tokens. */
export const MAX_CONTEXT_WINDOW = 100_000_000;
export const MAX_OUTPUT_TOKENS = 1_000_000;
/** A model's context window when nothing names one, such as an endpoint that lists none. */
export const DEFAULT_CONTEXT_WINDOW = 200_000;
/** The output budget of a request to a model without an output limit (`maxOutputTokens`). */
export const DEFAULT_MAX_OUTPUT_TOKENS = 32_768;

export const catalogModelSchema = z
  .object({
    /** The model's ID in r5d: what chats, agents and r5dctl name, unique in its
     * connection and across the account's connections. Requests send it,
     * unless `requestModelId` names another. */
    modelId: z.string().min(1).max(MODEL_ID_MAX_LENGTH),
    /** The ID requests send to the provider when it isn't `modelId`: a
     * key's model renamed in r5d to keep IDs unique across the account's
     * connections, which the provider still knows by its own ID. Never set on
     * an Open LLM Router connection's models. Empty or equal to `modelId`: none. */
    requestModelId: z.string().max(MODEL_ID_MAX_LENGTH).optional(),
    displayName: z.string().max(MODEL_DISPLAY_NAME_MAX_LENGTH).optional(),
    /** What the model is for, written for agents and shown in pickers. */
    description: z.string().max(MODEL_DESCRIPTION_MAX_LENGTH).optional(),
    /** The efforts it accepts, in `MODEL_EFFORTS` order, each one the connection kind accepts; empty: it takes none. */
    efforts: z.array(modelEffortSchema),
    /** Required, and one of `efforts`, when there are any: the provider's
     * default. The one chosen in Settings → Models is kept apart
     * (`DefaultEfforts`) and overrides it. */
    defaultEffort: modelEffortSchema.optional(),
    contextWindow: z.number().int().min(1).max(MAX_CONTEXT_WINDOW),
    /** The output budget of a request; absent: `DEFAULT_MAX_OUTPUT_TOKENS` (32,768). */
    maxOutputTokens: z.number().int().min(1).max(MAX_OUTPUT_TOKENS).optional(),
    /** Static provider options of the connection kind (its SDK's own options), sent with every request; the effort is merged over them. */
    providerOptions: z.record(z.string(), z.unknown()).optional(),
    /** Optional API-equivalent pricing preset (USD / 1M tokens) imported from an upstream manifest, `/models` listing, or set by an administrator. */
    pricing: modelCostRateSchema.optional(),
  })
  .strict();
/**
 * What a model offers beside its efforts (packages/r5d-api/src/model-options.ts),
 * as its agent says for the account it is signed in to there: Codex, through
 * Octomerge Connect. It depends on the account's plan, and Daybreak on OpenAI's
 * approval of the account.
 */
export const offeredOptionsSchema = z.object({
  /** The speeds it runs at beside Standard, each with the agent's own words for it ("1.5x speed, increased usage"). */
  speeds: z.array(z.object({ speed: z.literal("fast"), description: z.string().max(200).optional() })).max(4).optional(),
  /** OpenAI's Daybreak: `choice`, a message turns it on or off; `always`, OpenAI keeps it on for the account. */
  daybreak: z.enum(["choice", "always"]).optional(),
});
export type OfferedOptions = z.infer<typeof offeredOptionsSchema>;
/** A model as reads take it: the stored one with the options it offers, which are never part of the stored catalog
 * (`withOfferedOptions`). */
export type CatalogModel = z.infer<typeof catalogModelSchema> & OfferedOptions;
export const modelCatalogSchema = z.object({ models: z.array(catalogModelSchema).max(MAX_CATALOG_MODELS) }).strict();
export type ModelCatalog = { models: CatalogModel[] };

const isRecord = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** Efforts in `MODEL_EFFORTS` order, each once. */
export function orderedEfforts(efforts: readonly string[]): ModelEffort[] {
  return MODEL_EFFORTS.filter((effort) => efforts.includes(effort));
}

/** The default a model without a chosen one runs at: `high`, else `medium`, else its highest effort. */
export function fallbackDefaultEffort(efforts: readonly ModelEffort[]): ModelEffort | undefined {
  return efforts.includes("high") ? "high" : efforts.includes("medium") ? "medium" : efforts.at(-1);
}

/**
 * A catalog as a write stores it, or the problems that refuse it: at least
 * one model, unique IDs, each model's efforts among the connection kind's,
 * its default effort one of them (required when it has any), descriptions of
 * at most 500 characters. Text is trimmed, empty optional fields are dropped
 * (a `requestModelId` equal to the model's ID too) and efforts are put in
 * order. Unique IDs means `modelId`: two models may send the same request ID.
 */
export function normalizeModelCatalog(value: unknown, kind: AiProviderType): { catalog: ModelCatalog } | { problems: string[] } {
  const parsed = modelCatalogSchema.safeParse(value);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => `${issue.path.join(".") || "catalog"}: ${issue.message}`) };
  const problems: string[] = [];
  const accepted = CONNECTION_KIND_EFFORTS[kind];
  const seen = new Set<string>();
  const models = parsed.data.models.map((model): CatalogModel => {
    const modelId = model.modelId.trim();
    const label = modelId || "a model";
    if (!modelId) problems.push("Every model needs a model ID");
    else if (seen.has(modelId)) problems.push(`Model ID ${modelId} is listed twice`);
    seen.add(modelId);
    const efforts = orderedEfforts(model.efforts);
    const unsupported = efforts.filter((effort) => !accepted.includes(effort));
    if (unsupported.length) problems.push(`${label}: this connection kind takes the efforts ${accepted.join(", ")}, not ${unsupported.join(", ")}`);
    if (efforts.length && !model.defaultEffort) problems.push(`${label}: choose its default effort`);
    if (model.defaultEffort && !efforts.includes(model.defaultEffort))
      problems.push(efforts.length ? `${label}: its default effort ${model.defaultEffort} is not one of its efforts` : `${label}: a model without efforts has no default effort`);
    const displayName = model.displayName?.trim();
    const description = model.description?.trim();
    const requestModelId = model.requestModelId?.trim();
    return {
      modelId,
      ...(requestModelId && requestModelId !== modelId ? { requestModelId } : {}),
      ...(displayName && displayName !== modelId ? { displayName } : {}),
      ...(description ? { description } : {}),
      efforts,
      ...(efforts.length && model.defaultEffort ? { defaultEffort: model.defaultEffort } : {}),
      contextWindow: model.contextWindow,
      ...(model.maxOutputTokens !== undefined ? { maxOutputTokens: model.maxOutputTokens } : {}),
      ...(model.providerOptions && Object.keys(model.providerOptions).length ? { providerOptions: model.providerOptions } : {}),
      ...(model.pricing ? { pricing: model.pricing } : {}),
    };
  });
  if (!models.length) problems.push("Configure at least one model");
  return problems.length ? { problems } : { catalog: { models } };
}

/** A stored catalog as reads take it, or null when it can't be read (it is
 * refused like a missing provider). */
export function readableModelCatalog(value: unknown, kind: AiProviderType): ModelCatalog | null {
  const result = normalizeModelCatalog(value, kind);
  return "catalog" in result ? result.catalog : null;
}

/** A catalog's model by ID. */
export function catalogModel(catalog: ModelCatalog | null | undefined, modelId: string | null | undefined): CatalogModel | undefined {
  return modelId ? catalog?.models.find((model) => model.modelId === modelId) : undefined;
}

/** The ID a request to `model` sends to the provider: its `requestModelId`, else its ID. */
export function requestModelIdOf(model: Pick<CatalogModel, "modelId" | "requestModelId">): string {
  return model.requestModelId || model.modelId;
}

/** A model ID like `modelId` that `taken` doesn't hold: `<id>-2`, `<id>-3`, …,
 * within the ID length limit. What r5d suggests when an ID is taken by another
 * of the account's connections. */
export function freeModelId(modelId: string, taken: ReadonlySet<string>): string {
  for (let index = 2; ; index++) {
    const suffix = `-${index}`;
    let base = modelId.trim();
    while (base && base.length + suffix.length > MODEL_ID_MAX_LENGTH) base = Array.from(base).slice(0, -1).join("");
    const candidate = `${base}${suffix}`;
    if (!taken.has(candidate)) return candidate;
  }
}

/** The model's name in menus: its display name, else its ID. */
export function modelLabel(model: Pick<CatalogModel, "modelId" | "displayName">): string {
  return model.displayName?.trim() || model.modelId;
}

/**
 * The model's name where a record has its ID: a past turn, or usage. Claude
 * Code's models are named by what ran there (`ran`, `agentModelLabel`), never
 * by the version their ID runs now, as the menu names them.
 */
export function recordedModelLabel(model: Pick<CatalogModel, "modelId" | "displayName">, ran?: Iterable<string | null | undefined>): string {
  return (agentOfModel(model.modelId) === "claude-code" ? agentModelLabel(model.modelId, ran) : null) ?? modelLabel(model);
}

/** A model's efforts in short: `low–max`, one effort, or that it takes none. */
export function effortSummary(efforts: readonly ModelEffort[]): string {
  if (!efforts.length) return "no effort";
  return efforts.length === 1 ? efforts[0]! : `${efforts[0]}–${efforts.at(-1)}`;
}

/** "Claude Opus 5.6 · High", or the model alone when it takes no effort. */
export function selectionLabel(model: Pick<CatalogModel, "modelId" | "displayName"> | undefined, effort: ModelEffort | undefined, fallbackModelId = "") {
  const name = model ? modelLabel(model) : fallbackModelId;
  return effort ? `${name} · ${MODEL_EFFORT_LABELS[effort]}` : name;
}

/**
 * The default effort chosen for each of a connection's models in Settings →
 * Models, by model ID (`user_ai_provider_connections."defaultEfforts"`). It
 * overrides the catalog's `defaultEffort`, which stays the provider's own: an
 * Open LLM Router manifest's, an endpoint's listing, or the one a connection's
 * models were created with. It is kept apart from the catalog, so a catalog
 * rebuilt from its provider (an Open LLM Router Refresh or Reconnect) keeps
 * it, and "the provider's default" is no entry. A chosen effort the model no
 * longer takes is ignored: the model runs at the provider's default.
 */
export type DefaultEfforts = Record<string, ModelEffort>;
export const defaultEffortsSchema = z
  .record(z.string().min(1).max(MODEL_ID_MAX_LENGTH), modelEffortSchema)
  .refine((value) => Object.keys(value).length <= MAX_CATALOG_MODELS, `At most ${MAX_CATALOG_MODELS} models`);

/** The chosen default efforts a stored value holds: its well-formed entries (a stored value is read, never refused). */
export function defaultEffortsOf(value: unknown): DefaultEfforts {
  if (!isRecord(value)) return {};
  const chosen: DefaultEfforts = {};
  for (const [modelId, effort] of Object.entries(value)) if (modelId && modelId.length <= MODEL_ID_MAX_LENGTH && isModelEffort(effort)) chosen[modelId] = effort;
  return chosen;
}

/** The default effort a model runs at: the chosen one when the model takes
 * it, else its catalog's (the provider's), else the usual one
 * (`fallbackDefaultEffort`); none for a model without efforts. */
export function effectiveDefaultEffort(model: Pick<CatalogModel, "efforts" | "defaultEffort">, chosen: ModelEffort | undefined): ModelEffort | undefined {
  if (!model.efforts.length) return undefined;
  if (chosen && model.efforts.includes(chosen)) return chosen;
  return model.defaultEffort && model.efforts.includes(model.defaultEffort) ? model.defaultEffort : fallbackDefaultEffort(model.efforts);
}

/** A catalog as runs, model menus and listings use it: each model's
 * `defaultEffort` is the one it runs at (`effectiveDefaultEffort`) with the
 * connection's chosen default efforts applied. */
export function withDefaultEfforts(catalog: ModelCatalog, chosen: DefaultEfforts): ModelCatalog {
  if (!Object.keys(chosen).length) return catalog;
  return {
    models: catalog.models.map((model) => {
      const effort = effectiveDefaultEffort(model, chosen[model.modelId]);
      return effort && effort !== model.defaultEffort ? { ...model, defaultEffort: effort } : model;
    }),
  };
}

/** The chosen default efforts a write stores for `catalog`, or the problems
 * that refuse them: each entry one of its models, at one of the efforts that
 * model takes. */
export function normalizeDefaultEfforts(value: unknown, catalog: ModelCatalog): { defaultEfforts: DefaultEfforts } | { problems: string[] } {
  const parsed = defaultEffortsSchema.safeParse(value);
  if (!parsed.success) return { problems: parsed.error.issues.map((issue) => `defaultEfforts${issue.path.length ? `.${issue.path.join(".")}` : ""}: ${issue.message}`) };
  const problems: string[] = [];
  const defaultEfforts: DefaultEfforts = {};
  for (const [modelId, effort] of Object.entries(parsed.data)) {
    const model = catalogModel(catalog, modelId);
    if (!model) problems.push(`${modelId} is not one of the connection's models, so it has no default effort to choose`);
    else if (!model.efforts.includes(effort))
      problems.push(model.efforts.length ? `${modelId} takes the efforts ${model.efforts.join(", ")}, not ${effort}` : `${modelId} takes no effort`);
    else defaultEfforts[modelId] = effort;
  }
  return problems.length ? { problems } : { defaultEfforts };
}

/** The effort a request to `model` sends for a wanted one: that effort, else
 * the model's default; none for a model without efforts. An effort the model
 * does not accept is `{ refused }`, naming the model's efforts. */
export function modelEffortFor(model: Pick<CatalogModel, "modelId" | "efforts" | "defaultEffort">, wanted: ModelEffort | undefined): { effort?: ModelEffort } | { refused: string } {
  if (!model.efforts.length) return wanted ? { refused: `Model ${model.modelId} takes no effort` } : {};
  if (!wanted) return { effort: effectiveDefaultEffort(model, undefined)! };
  return model.efforts.includes(wanted) ? { effort: wanted } : { refused: `Model ${model.modelId} takes the efforts ${model.efforts.join(", ")}, not ${wanted}` };
}

/**
 * The options each of a connection's models offers, by model ID
 * (`user_ai_provider_connections."offeredOptions"`). They are kept beside the
 * catalog, whose stored form is strict: a server that doesn't know them reads
 * the catalog as before.
 */
export type OfferedOptionsByModel = Record<string, OfferedOptions>;

/** The offered options a stored value holds: its well-formed entries (a stored value is read, never refused). */
export function offeredOptionsOf(value: unknown): OfferedOptionsByModel {
  if (!isRecord(value)) return {};
  const offered: OfferedOptionsByModel = {};
  for (const [modelId, options] of Object.entries(value)) {
    const parsed = offeredOptionsSchema.safeParse(options);
    if (parsed.success && (parsed.data.speeds?.length || parsed.data.daybreak)) offered[modelId] = parsed.data;
  }
  return offered;
}

/** A catalog with the options its models offer. */
export function withOfferedOptions(catalog: ModelCatalog, offered: OfferedOptionsByModel): ModelCatalog {
  if (!Object.keys(offered).length) return catalog;
  return { models: catalog.models.map((model) => (offered[model.modelId] ? { ...model, ...offered[model.modelId] } : model)) };
}

/** Whether a model runs at `fast`. */
export function offersFast(model: OfferedOptions | undefined): boolean {
  return !!model?.speeds?.some((offered) => offered.speed === "fast");
}

/** The speed and Daybreak of a selection as `model` runs them: without the ones it doesn't offer, or, for a Daybreak
 * that OpenAI keeps on, leaves no choice of. For a selection that was made earlier: what an account is offered changes,
 * and a model it still has runs without them. */
export function availableRunOptions(model: OfferedOptions, wanted: ModelRunOptions): Pick<ModelRunOptions, "speed" | "daybreak"> {
  const { speed, daybreak } = settledRunOptions(wanted);
  return { ...(speed && offersFast(model) ? { speed } : {}), ...(daybreak && model.daybreak === "choice" ? { daybreak } : {}) };
}

/** Why `model` can't take the speed or Daybreak a message names for it, or null when it can. */
export function runOptionRefusal(model: Pick<CatalogModel, "modelId"> & OfferedOptions, wanted: ModelRunOptions): string | null {
  if (wanted.speed === "fast" && !offersFast(model)) return `Model ${model.modelId} runs at Standard speed only`;
  if (wanted.daybreak && !model.daybreak) return `Daybreak isn't offered for ${model.modelId} on this account`;
  if (wanted.daybreak === false && model.daybreak === "always") return `OpenAI keeps Daybreak on for ${model.modelId} on this account`;
  return null;
}

/** A model ID listed by an OpenAI-compatible endpoint (`GET /models`), as r5d's
 * Load models reads it: its display name (`name`, when it is not the
 * ID), the efforts it takes (`efforts` and `default_effort` for an ID that
 * takes an effort, `effort` for a pinned ID), and its context window and
 * output limit in tokens (`context_window`, `max_output_tokens`). Only efforts
 * in r5d's vocabulary and the connection kind's list are kept for an ID that
 * takes one. A pinned ID's effort is only shown, so any effort name the
 * endpoint uses (such as the proxy's `min`) is kept as listed. A name is read
 * on one line, without control characters; one longer than a display name may
 * be is not read. A context window or output limit is read when it is an
 * integer within the catalog's limits (1 to `MAX_CONTEXT_WINDOW`, 1 to
 * `MAX_OUTPUT_TOKENS`); anything else, such as null, a string or a fraction,
 * is not. */
export type ListedModel = {
  id: string;
  name?: string;
  efforts?: ModelEffort[];
  defaultEffort?: ModelEffort;
  effort?: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  pricing?: ModelCostRate;
};
const LISTED_EFFORT_NAME = /^[a-z0-9][a-z0-9-]{0,63}$/;
/** A listed token count: an integer from 1 to `max`, else none. */
function listedTokens(value: unknown, max: number): number | undefined {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 1 && value <= max ? value : undefined;
}
/** Control characters and bidirectional overrides and isolates, which a listed name never keeps. */
const UNPRINTABLE_IN_NAMES = /[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu;
function listedName(value: unknown, id: string): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.replace(UNPRINTABLE_IN_NAMES, " ").replace(/\s+/g, " ").trim();
  return name && name !== id && name.length <= MODEL_DISPLAY_NAME_MAX_LENGTH ? name : undefined;
}
export function listedModelsOf(body: unknown, kind: AiProviderType): ListedModel[] {
  const data = isRecord(body) && Array.isArray(body.data) ? body.data : Array.isArray(body) ? body : [];
  const accepted = CONNECTION_KIND_EFFORTS[kind];
  const listed: ListedModel[] = [];
  const seen = new Set<string>();
  for (const entry of data) {
    if (!isRecord(entry) || typeof entry.id !== "string") continue;
    const id = entry.id.trim();
    if (!id || id.length > MODEL_ID_MAX_LENGTH || seen.has(id)) continue;
    seen.add(id);
    const name = listedName(entry.name, id);
    const efforts = Array.isArray(entry.efforts) ? orderedEfforts(entry.efforts.filter((effort): effort is ModelEffort => isModelEffort(effort) && accepted.includes(effort))) : [];
    const listedDefault = isModelEffort(entry.default_effort) && efforts.includes(entry.default_effort) ? entry.default_effort : undefined;
    const pinned = typeof entry.effort === "string" && LISTED_EFFORT_NAME.test(entry.effort) ? entry.effort : undefined;
    const contextWindow = listedTokens(entry.context_window, MAX_CONTEXT_WINDOW);
    const maxOutputTokens = listedTokens(entry.max_output_tokens, MAX_OUTPUT_TOKENS);
    const pricing = parseModelCostRate(entry.pricing);
    listed.push({
      id,
      ...(name ? { name } : {}),
      ...(efforts.length ? { efforts, defaultEffort: listedDefault ?? fallbackDefaultEffort(efforts)! } : {}),
      ...(!efforts.length && pinned ? { effort: pinned } : {}),
      ...(contextWindow ? { contextWindow } : {}),
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      ...(pricing ? { pricing } : {}),
    });
    if (listed.length >= 1000) break;
  }
  return listed;
}
