/**
 * A connection's models as Settings → Models edits them: each model by
 * its own ID, with a display name, a description written for agents, the
 * reasoning efforts it accepts (only those of the
 * connection's kind) and the one it runs at by default, its context window
 * and output limit, the kind's static provider options and Test Model. There
 * are no tiers. An OpenAI-compatible connection can load the IDs its endpoint
 * lists (`Load models`) and choose which to add. Loading also gives the models
 * it has already the prices the endpoint lists for them now.
 *
 * A model's Default effort is the provider's (`defaultEffort`: what the
 * endpoint listed, the starting catalog's, or the usual one when its efforts
 * are ticked by hand) or one of its efforts chosen here, which overrides it
 * and is saved apart from the catalog (`defaultEfforts`), as an Open LLM
 * Router connection's sheet chooses it.
 *
 * Model IDs are unique across the account's connections: an ID another
 * connection offers (`taken`, from a prop or `TakenModelIdsContext`) is
 * flagged as it is typed, with a fix that renames it to a free ID while the
 * model keeps sending its provider's ID (`requestModelId`, "Sent to the
 * provider as"). Only that fix adds one; the user can change or clear it.
 *
 * The editor keeps text as typed (numbers and the provider options' JSON
 * included); `catalogForSave` turns it into the catalog a save sends, with
 * the problems `normalizeModelCatalog` (the server's rules) finds.
 */
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { Textarea } from "@/bin-components/textarea-with-ref";
import { cn } from "@/lib/utils";
import { AlertTriangle, Check, CheckCircle2, ChevronRight, CloudDownload, Loader2, Plus, Send, Trash2, X, XCircle } from "lucide-react";
import { createContext, useContext, useEffect, useId, useMemo, useRef, useState } from "react";
import { MODEL_EFFORT_LABELS, isModelEffort, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import {
  CONNECTION_KIND_EFFORTS,
  DEFAULT_CONTEXT_WINDOW,
  DEFAULT_MAX_OUTPUT_TOKENS,
  MAX_CATALOG_MODELS,
  MAX_CONTEXT_WINDOW,
  MAX_OUTPUT_TOKENS,
  MODEL_DESCRIPTION_MAX_LENGTH,
  MODEL_ID_MAX_LENGTH,
  effectiveDefaultEffort,
  effortSummary,
  fallbackDefaultEffort,
  freeModelId,
  normalizeModelCatalog,
  orderedEfforts,
  type CatalogModel,
  type DefaultEfforts,
  type ListedModel,
  type ModelCatalog,
} from "../../../shared/model-catalog";
import type { AiProviderType } from "../../../shared/model-selection";
import { formatCompactRateSummary, sameModelCostRate, type ModelCostRate } from "../../../shared/model-pricing";
import { PRODUCT_NAME } from "@/app/product-name";
import { modelMakerOf, type ModelMaker } from "../../../shared/model-maker";
import { ModelMakerMark } from "./ModelMakerMark";

/** A model as the editor holds it: text as typed, parsed by `catalogForSave`. */
export type EditorModel = {
  /** The row's React key; not saved. */
  key: string;
  modelId: string;
  /** What requests send to the provider instead of `modelId`; empty: `modelId`. */
  requestModelId: string;
  displayName: string;
  description: string;
  efforts: ModelEffort[];
  /** The provider's default effort: the catalog's `defaultEffort`. */
  defaultEffort?: ModelEffort;
  /** The default effort chosen for the model in this connection, over the provider's; undefined: the provider's.
   * Always one of `efforts`. Saved apart from the catalog, in `defaultEfforts`. */
  chosenEffort?: ModelEffort;
  contextWindow: string;
  maxOutputTokens: string;
  /** The model's static provider options as JSON text; empty: none. */
  providerOptions: string;
  /** Optional API-equivalent pricing preset imported from an endpoint or set by an administrator; preserved across edits, and replaced by
   * what the endpoint lists when its models are loaded again. */
  pricing?: ModelCostRate;
};
export type EditorCatalog = { models: EditorModel[] };

/** The model IDs the account's other connections offer: each ID with the names of the connections that offer it. */
export type TakenModelIds = ReadonlyMap<string, readonly string[]>;
/** The taken IDs for an editor rendered inside a form that doesn't pass them, such as the Bedrock form. */
export const TakenModelIdsContext = createContext<TakenModelIds | null>(null);

const DISPLAY_NAME_MAX_LENGTH = 200;

/** The `providerOptions` key the connection kind's SDK reads; the static options and the effort go there. */
const PROVIDER_OPTIONS_KEYS: Record<AiProviderType, string> = {
  anthropic_api_key: "anthropic",
  openai_api_key: "openai",
  bedrock: "bedrock",
  openai_compatible: "openaiCompatible",
};

let nextKey = 0;
const rowKey = () => `model-${(nextKey++).toString(36)}`;

export function editorModelOf(model: CatalogModel, chosen?: ModelEffort): EditorModel {
  return {
    key: rowKey(),
    modelId: model.modelId,
    requestModelId: model.requestModelId ?? "",
    displayName: model.displayName ?? "",
    description: model.description ?? "",
    efforts: orderedEfforts(model.efforts),
    ...(model.defaultEffort ? { defaultEffort: model.defaultEffort } : {}),
    // A chosen effort the model no longer takes runs at the provider's default; saving drops it.
    ...(chosen && model.efforts.includes(chosen) ? { chosenEffort: chosen } : {}),
    contextWindow: String(model.contextWindow),
    maxOutputTokens: model.maxOutputTokens === undefined ? "" : String(model.maxOutputTokens),
    // Pretty-printed, so options that are not edited are saved as they were.
    providerOptions: model.providerOptions && Object.keys(model.providerOptions).length ? JSON.stringify(model.providerOptions, null, 2) : "",
    ...(model.pricing ? { pricing: model.pricing } : {}),
  };
}

/** A stored catalog as the editor shows it, with the default efforts chosen for its models; none (or one that can't be read): no models. */
export function editorCatalogOf(catalog: ModelCatalog | null | undefined, defaultEfforts?: DefaultEfforts | null): EditorCatalog {
  return { models: (catalog?.models ?? []).map((model) => editorModelOf(model, defaultEfforts?.[model.modelId])) };
}

export function newEditorModel(modelId = ""): EditorModel {
  return { key: rowKey(), modelId, requestModelId: "", displayName: "", description: "", efforts: [], contextWindow: String(DEFAULT_CONTEXT_WINDOW), maxOutputTokens: "", providerOptions: "" };
}

/** A model an endpoint listed (`Load models`), with the display name, the efforts, the context window and the output
 * limit it listed: no efforts for a pinned ID or an endpoint that lists none, and the default context window and no
 * output limit where it lists none. */
export function editorModelFromListing(listed: ListedModel): EditorModel {
  const efforts = orderedEfforts(listed.efforts ?? []);
  const defaultEffort = efforts.length ? (listed.defaultEffort && efforts.includes(listed.defaultEffort) ? listed.defaultEffort : fallbackDefaultEffort(efforts)) : undefined;
  return {
    ...newEditorModel(listed.id),
    displayName: listed.name ?? "",
    efforts,
    ...(defaultEffort ? { defaultEffort } : {}),
    ...(listed.contextWindow ? { contextWindow: String(listed.contextWindow) } : {}),
    ...(listed.maxOutputTokens ? { maxOutputTokens: String(listed.maxOutputTokens) } : {}),
    ...(listed.pricing ? { pricing: listed.pricing } : {}),
  };
}

/** A token count as typed: digits with optional separators, or a k/M suffix (`200k`, `1.5M`). */
export function parseTokenCount(text: string, max: number): number | null {
  const match = /^(\d+(?:\.\d+)?)([kKmM]?)$/.exec(text.trim().replace(/[\s_]/g, "").replace(/,(?=\d{3}(?!\d))/g, ""));
  if (!match || (!match[2] && match[1]!.includes("."))) return null;
  const value = Math.round(Number(match[1]) * (match[2] ? (match[2].toLowerCase() === "k" ? 1_000 : 1_000_000) : 1));
  return Number.isSafeInteger(value) && value >= 1 && value <= max ? value : null;
}

export function formatTokens(tokens: number): string {
  if (tokens >= 1_000_000) return `${+(tokens / 1_000_000).toFixed(2)}M`;
  if (tokens >= 1_000) return `${+(tokens / 1_000).toFixed(1)}k`;
  return String(tokens);
}

const isPlainObject = (value: unknown): value is Record<string, unknown> => !!value && typeof value === "object" && !Array.isArray(value);

/** The provider options' JSON: nothing, an object, or why it can't be saved. */
export function parseProviderOptions(text: string): { value?: Record<string, unknown> } | { error: string } {
  if (!text.trim()) return {};
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch (error) {
    return { error: `are not valid JSON (${error instanceof Error ? error.message : "parse error"})` };
  }
  if (!isPlainObject(value)) return { error: "must be a JSON object, such as {}" };
  return Object.keys(value).length ? { value } : {};
}

const modelName = (model: EditorModel, index: number) => model.displayName.trim() || model.modelId.trim() || `Model ${index + 1}`;
/** What a request to the model sends to the provider: its request ID, else its ID. */
const sentModelId = (model: EditorModel) => model.requestModelId.trim() || model.modelId.trim();

/** The models with the prices an endpoint lists for them now, and how many of them got a new one. Each is matched by the
 * ID its requests send; a model the endpoint lists without a price, or not at all, keeps the one it has. */
function withListedPrices(models: readonly EditorModel[], listed: readonly ListedModel[]): { models: EditorModel[]; updated: number } {
  const prices = new Map(listed.map((model) => [model.id, model.pricing]));
  let updated = 0;
  const priced = models.map((model) => {
    const pricing = prices.get(sentModelId(model));
    if (!pricing || sameModelCostRate(model.pricing, pricing)) return model;
    updated++;
    return { ...model, pricing };
  });
  return { models: priced, updated };
}

/** Free IDs for the models whose IDs other connections offer: one each, never the same twice, never another model's. */
function takenFixes(models: readonly EditorModel[], taken: TakenModelIds | null): Map<string, string> {
  const fixes = new Map<string, string>();
  if (!taken?.size) return fixes;
  const used = new Set<string>([...taken.keys(), ...models.map((model) => model.modelId.trim())]);
  for (const model of models) {
    const modelId = model.modelId.trim();
    if (!modelId || !taken.has(modelId)) continue;
    const free = freeModelId(modelId, used);
    used.add(free);
    fixes.set(model.key, free);
  }
  return fixes;
}
/** The fix: the model takes the free ID and keeps sending what it sent (an alias it had stays). */
const renamedModel = (model: EditorModel, modelId: string): EditorModel => ({ ...model, modelId, requestModelId: sentModelId(model) });

/** What keeps one model from being saved, found as it is typed (the server's rules come on save). */
function modelIssues(model: EditorModel, duplicate: boolean, takenBy?: readonly string[]): { modelId?: string; requestModelId?: string; contextWindow?: string; maxOutputTokens?: string; providerOptions?: string } {
  const options = parseProviderOptions(model.providerOptions);
  const modelId = model.modelId.trim();
  return {
    ...(!modelId
      ? { modelId: "Enter the ID requests send." }
      : modelId.length > MODEL_ID_MAX_LENGTH
        ? { modelId: `Use at most ${MODEL_ID_MAX_LENGTH} characters.` }
        : duplicate
          ? { modelId: "Another model has this ID." }
          : takenBy?.length
            ? { modelId: `${takenBy.join(" and ")} ${takenBy.length === 1 ? "has" : "have"} a model with this ID: model IDs are unique across your connections.` }
            : {}),
    ...(model.requestModelId.trim().length > MODEL_ID_MAX_LENGTH ? { requestModelId: `Use at most ${MODEL_ID_MAX_LENGTH} characters.` } : {}),
    ...(parseTokenCount(model.contextWindow, MAX_CONTEXT_WINDOW) === null ? { contextWindow: "Enter a whole number of tokens, such as 200000 or 200k." } : {}),
    ...(model.maxOutputTokens.trim() && parseTokenCount(model.maxOutputTokens, MAX_OUTPUT_TOKENS) === null ? { maxOutputTokens: "Enter a number of tokens, or leave it empty." } : {}),
    ...("error" in options ? { providerOptions: `The options ${options.error}.` } : {}),
  };
}

/**
 * The catalog a save sends, with the default efforts chosen for its models
 * (by their IDs as saved), or what to fix first: the editor's own checks
 * (IDs, IDs `taken` by the account's other connections, numbers, the provider
 * options' JSON), then the server's rules for the connection's kind
 * (`normalizeModelCatalog`: unique IDs, efforts the kind accepts, a default
 * effort among them).
 */
export function catalogForSave(catalog: EditorCatalog, kind: AiProviderType, taken?: TakenModelIds | null): { catalog: ModelCatalog; defaultEfforts: DefaultEfforts } | { problems: string[] } {
  const problems: string[] = [];
  if (catalog.models.length > MAX_CATALOG_MODELS) problems.push(`A connection has at most ${MAX_CATALOG_MODELS} models; remove ${catalog.models.length - MAX_CATALOG_MODELS}.`);
  const counts = new Map<string, number>();
  for (const model of catalog.models) counts.set(model.modelId.trim(), (counts.get(model.modelId.trim()) ?? 0) + 1);
  const fixes = takenFixes(catalog.models, taken ?? null);
  const models = catalog.models.map((model, index) => {
    const label = modelName(model, index);
    const issues = modelIssues(model, (counts.get(model.modelId.trim()) ?? 0) > 1, taken?.get(model.modelId.trim()));
    const fix = fixes.get(model.key);
    for (const issue of [issues.modelId, issues.requestModelId, issues.contextWindow, issues.maxOutputTokens, issues.providerOptions])
      if (issue) problems.push(`${label}: ${issue}${issue === issues.modelId && fix ? ` Rename it, for example to ${fix}.` : ""}`);
    if (model.displayName.trim().length > DISPLAY_NAME_MAX_LENGTH) problems.push(`${label}: use a display name of at most ${DISPLAY_NAME_MAX_LENGTH} characters.`);
    if (model.description.trim().length > MODEL_DESCRIPTION_MAX_LENGTH) problems.push(`${label}: use a description of at most ${MODEL_DESCRIPTION_MAX_LENGTH} characters.`);
    const options = parseProviderOptions(model.providerOptions);
    const maxOutputTokens = model.maxOutputTokens.trim() ? parseTokenCount(model.maxOutputTokens, MAX_OUTPUT_TOKENS) : null;
    const requestModelId = model.requestModelId.trim();
    return {
      modelId: model.modelId,
      ...(requestModelId && requestModelId !== model.modelId.trim() ? { requestModelId } : {}),
      displayName: model.displayName,
      description: model.description,
      efforts: model.efforts,
      ...(model.defaultEffort ? { defaultEffort: model.defaultEffort } : {}),
      contextWindow: parseTokenCount(model.contextWindow, MAX_CONTEXT_WINDOW) ?? DEFAULT_CONTEXT_WINDOW,
      ...(maxOutputTokens ? { maxOutputTokens } : {}),
      ...("value" in options && options.value ? { providerOptions: options.value } : {}),
      ...(model.pricing ? { pricing: model.pricing } : {}),
    };
  });
  if (!catalog.models.length) problems.push("Add at least one model.");
  // Two models with one ID say so once.
  if (problems.length) return { problems: [...new Set(problems)] };
  const normalized = normalizeModelCatalog({ models }, kind);
  if ("problems" in normalized) return { problems: [...new Set(normalized.problems)] };
  // Each model's chosen default effort, by its ID as saved, while the model takes it.
  const defaultEfforts: DefaultEfforts = {};
  catalog.models.forEach((model, index) => {
    const saved = normalized.catalog.models[index];
    if (saved && model.chosenEffort && saved.efforts.includes(model.chosenEffort)) defaultEfforts[saved.modelId] = model.chosenEffort;
  });
  return { catalog: normalized.catalog, defaultEfforts };
}

/** The kind's efforts as small marks: filled where the model accepts one, the default in the primary colour. */
function EffortLadder({ kind, efforts, defaultEffort }: { kind: AiProviderType; efforts: readonly ModelEffort[]; defaultEffort?: ModelEffort }) {
  return (
    <span aria-hidden className="inline-flex items-end gap-px">
      {CONNECTION_KIND_EFFORTS[kind].map((effort, index) => (
        <span
          key={effort}
          style={{ height: `${5 + index * 1.5}px` }}
          className={cn("w-1 rounded-[1px]", effort === defaultEffort ? "bg-primary" : efforts.includes(effort) ? "bg-foreground/55" : "bg-muted-foreground/20")}
        />
      ))}
    </span>
  );
}

function effortDescription(efforts: readonly ModelEffort[], defaultEffort: ModelEffort | undefined, chosen: boolean): string {
  if (!efforts.length) return "no effort";
  return `${effortSummary(efforts)}${defaultEffort ? ` · default ${MODEL_EFFORT_LABELS[defaultEffort]}${chosen ? " (your choice)" : ""}` : ""}`;
}

/** The effort a model in the editor runs at when a message names none: the chosen one, else the provider's. */
const editorDefaultEffort = (model: EditorModel) => effectiveDefaultEffort(model, model.chosenEffort);

type ModelTestState = { status: "testing" | "passed" | "failed"; error?: string; output?: string };

interface ModelCatalogEditorProps {
  catalog: EditorCatalog;
  onChange: (catalog: EditorCatalog) => void;
  /** The connection's kind: the efforts its models may take, and where their provider options go. */
  kind: AiProviderType;
  /** The connection's name as typed, which its models' marks are also guessed from (shared/model-maker.ts). */
  connectionName?: string;
  modelIdPlaceholder?: string;
  /** Said under each model's ID field, such as Bedrock's inference profile prefixes. */
  modelIdHint?: string;
  onTestModel?: (params: { modelId: string; prompt: string }) => Promise<{ success: boolean; error?: string; output?: string }>;
  disableTesting?: boolean;
  testHint?: string;
  /** OpenAI-compatible: the IDs the endpoint lists at `{baseUrl}/models`; rejects with a message the editor shows. */
  onLoadModels?: () => Promise<ListedModel[]>;
  /** Why Load models can't run yet, such as a missing base URL. */
  loadModelsBlocked?: string | null;
  /** The form says that reason at its own field already: here it is only the button's tooltip. */
  loadModelsReasonShown?: boolean;
  /** What the last save attempt found, while it is not fixed. */
  problems?: readonly string[];
  /** The stored models could not be read: the list starts empty and replaces them when saved. */
  unreadable?: boolean;
  /** The model IDs the account's other connections offer; else `TakenModelIdsContext`'s. */
  taken?: TakenModelIds | null;
}

export function ModelCatalogEditor({
  catalog,
  onChange,
  kind,
  connectionName,
  modelIdPlaceholder = "claude-sonnet-4-6",
  modelIdHint,
  onTestModel,
  disableTesting,
  testHint,
  onLoadModels,
  loadModelsBlocked,
  loadModelsReasonShown,
  problems,
  unreadable,
  taken: takenProp,
}: ModelCatalogEditorProps) {
  const id = useId();
  const takenContext = useContext(TakenModelIdsContext);
  const taken = takenProp ?? takenContext;
  const [testPrompt, setTestPrompt] = useState("Reply with a short one-line greeting.");
  const [tests, setTests] = useState<Record<string, ModelTestState>>({});
  // New models open for editing; saved and loaded ones show as one line each.
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set(catalog.models.filter((model) => !model.modelId.trim()).map((model) => model.key)));
  const [focusKey, setFocusKey] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [listed, setListed] = useState<ListedModel[] | null>(null);
  // Each load shows a fresh choice.
  const [loads, setLoads] = useState(0);
  const models = catalog.models;
  // The models as they are once the endpoint answered, which may be edited while it does.
  const currentModels = useRef(models);
  useEffect(() => {
    currentModels.current = models;
  }, [models]);

  const duplicates = useMemo(() => {
    const counts = new Map<string, number>();
    for (const model of models) if (model.modelId.trim()) counts.set(model.modelId.trim(), (counts.get(model.modelId.trim()) ?? 0) + 1);
    return new Set([...counts].filter(([, count]) => count > 1).map(([modelId]) => modelId));
  }, [models]);
  // IDs the account's other connections offer, each with a free ID to rename it to.
  const fixes = useMemo(() => takenFixes(models, taken), [models, taken]);
  const fixAll = () => onChange({ models: models.map((model) => (fixes.has(model.key) ? renamedModel(model, fixes.get(model.key)!) : model)) });
  // Each model's maker, as typed, for its mark; once any has one, the others keep its space, so the names line up.
  const makers = new Map(models.map((model) => [model.key, modelMakerOf({ displayName: model.displayName.trim(), modelId: model.modelId.trim(), connectionName, connectionKind: kind })]));
  const marked = [...makers.values()].some(Boolean);

  useEffect(() => {
    if (!focusKey) return;
    setFocusKey(null);
    document.getElementById(`${id}-${focusKey}-model-id`)?.focus();
  }, [focusKey, id]);

  const update = (key: string, next: EditorModel) => onChange({ models: models.map((model) => (model.key === key ? next : model)) });
  const toggle = (key: string) =>
    setExpanded((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  const addModel = () => {
    const model = newEditorModel();
    onChange({ models: [...models, model] });
    setExpanded((current) => new Set(current).add(model.key));
    setFocusKey(model.key);
  };
  const removeModel = (key: string) => onChange({ models: models.filter((model) => model.key !== key) });

  const loadModels = async () => {
    if (!onLoadModels) return;
    setLoading(true);
    try {
      const result = await onLoadModels();
      if (!result.length) toast("The endpoint lists no models", { description: "Add its models by hand with Add model." });
      const priced = withListedPrices(currentModels.current, result);
      if (priced.updated) {
        onChange({ models: priced.models });
        toast(`Updated the prices of ${priced.updated} ${priced.updated === 1 ? "model" : "models"}`, { description: "Save to keep them." });
      }
      setListed(result.length ? result : null);
      setLoads((count) => count + 1);
    } catch (error) {
      toast.error("Could not load the models", error instanceof Error ? error.message : "The endpoint did not answer.");
    } finally {
      setLoading(false);
    }
  };
  const addListed = (chosen: ListedModel[]) => {
    const present = new Set(models.map((model) => model.modelId.trim()));
    const room = Math.max(0, MAX_CATALOG_MODELS - models.length);
    const fresh = chosen.filter((model) => !present.has(model.id));
    const adding = fresh.slice(0, room);
    onChange({ models: [...models, ...adding.map(editorModelFromListing)] });
    setListed(null);
    // IDs listed without efforts (not pinned ones): the user ticks theirs.
    const unlisted = adding.filter((model) => !model.efforts?.length && !model.effort).length;
    if (fresh.length > adding.length) toast.error(`Added ${adding.length} of ${fresh.length} models`, `A connection has at most ${MAX_CATALOG_MODELS} models.`);
    else
      toast(`Added ${adding.length} ${adding.length === 1 ? "model" : "models"}`, {
        description: unlisted
          ? `${unlisted === adding.length ? "The endpoint listed no efforts for them" : `${unlisted} of them came without efforts`}: tick the efforts each accepts, or leave none for a model that takes no effort.`
          : "Save to keep them.",
      });
  };

  const runTest = async (model: EditorModel) => {
    if (!onTestModel || disableTesting || !model.modelId.trim() || !testPrompt.trim()) return;
    setTests((current) => ({ ...current, [model.key]: { status: "testing" } }));
    // What the model would send if saved as it is: its request ID, else its ID.
    const result = await onTestModel({ modelId: sentModelId(model), prompt: testPrompt.trim() });
    setTests((current) => ({ ...current, [model.key]: { status: result.success ? "passed" : "failed", error: result.error, output: result.output } }));
  };

  return (
    <div className="min-w-0 space-y-3">
      {unreadable ? (
        <div role="note" className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2.5 text-xs">
          <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
          <p>
            This connection's models were saved before models had efforts, and they can't be read until they are saved again. Add its models
            {onLoadModels ? " (or load them from the endpoint)" : ""}; saving replaces the old list.
          </p>
        </div>
      ) : null}

      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
        <div className="min-w-0">
          <h3 className="text-sm font-medium">
            Models <span className="font-normal text-muted-foreground">({models.length})</span>
          </h3>
          <p className="text-xs text-muted-foreground">Each model by the ID requests send, with the reasoning efforts it accepts.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {onLoadModels ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="min-h-11 md:min-h-8"
              disabled={loading || !!loadModelsBlocked}
              title={loadModelsBlocked ?? "List the models the endpoint offers at its /models path"}
              onClick={() => void loadModels()}
            >
              {loading ? <Loader2 aria-hidden className="animate-spin" /> : <CloudDownload aria-hidden />}
              {loading ? "Loading…" : "Load models"}
            </Button>
          ) : null}
          <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={addModel} disabled={models.length >= MAX_CATALOG_MODELS}>
            <Plus aria-hidden />
            Add model
          </Button>
        </div>
      </div>
      {onLoadModels && loadModelsBlocked && !loadModelsReasonShown ? <p className="text-xs text-muted-foreground">{loadModelsBlocked}</p> : null}

      {listed ? <ListedModelsPanel key={loads} listed={listed} present={new Set(models.map((model) => model.modelId.trim()))} onAdd={addListed} onClose={() => setListed(null)} /> : null}

      {fixes.size ? (
        <div role="note" className="min-w-0 space-y-2 rounded-lg border border-amber-500/40 bg-amber-500/5 px-3 py-2.5 text-xs">
          <p className="flex gap-2">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0 text-amber-600 dark:text-amber-400" />
            <span>
              {fixes.size === 1 ? "A model has an ID" : `${fixes.size} models have IDs`} that your other connections use, and model IDs are unique across your connections. Rename{" "}
              {fixes.size === 1 ? "it: it keeps" : "them: each keeps"} sending its ID to the provider.
            </span>
          </p>
          <ul className="min-w-0 space-y-1.5 pl-5">
            {models
              .filter((model) => fixes.has(model.key))
              .slice(0, 6)
              .map((model) => (
                <li key={model.key} className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <span className="min-w-0 [overflow-wrap:anywhere]">
                    <code className="font-mono">{model.modelId.trim()}</code>
                    <span className="text-muted-foreground"> is on {taken?.get(model.modelId.trim())?.join(" and ")} too</span>
                  </span>
                  <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-7" onClick={() => update(model.key, renamedModel(model, fixes.get(model.key)!))}>
                    Use {fixes.get(model.key)}
                  </Button>
                </li>
              ))}
          </ul>
          {fixes.size > 1 ? (
            <div className="pl-5">
              <Button type="button" size="sm" className="min-h-11 md:min-h-8" onClick={fixAll}>
                Rename all {fixes.size}
              </Button>
            </div>
          ) : null}
          <p className="pl-5 text-muted-foreground">Defaults that chose a renamed model follow its new ID when you save; chats that chose it by its old ID must choose it again.</p>
        </div>
      ) : null}

      {models.length === 0 ? (
        <p className="rounded-lg border border-dashed px-3 py-4 text-xs text-muted-foreground">
          No models yet. {onLoadModels ? "Load the endpoint's models, or add one by its ID." : "Add one by its ID."}
        </p>
      ) : (
        <ul className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {models.map((model, index) => (
            <ModelRow
              key={model.key}
              id={`${id}-${model.key}`}
              model={model}
              index={index}
              kind={kind}
              maker={makers.get(model.key) ?? null}
              marked={marked}
              duplicate={duplicates.has(model.modelId.trim())}
              takenBy={taken?.get(model.modelId.trim())}
              fix={fixes.get(model.key)}
              expanded={expanded.has(model.key)}
              onToggle={() => toggle(model.key)}
              onChange={(next) => update(model.key, next)}
              onRemove={() => removeModel(model.key)}
              modelIdPlaceholder={modelIdPlaceholder}
              modelIdHint={modelIdHint}
              test={tests[model.key]}
              canTest={!!onTestModel && !disableTesting && !!testPrompt.trim()}
              onTest={onTestModel ? () => void runTest(model) : undefined}
            />
          ))}
        </ul>
      )}

      {onTestModel ? (
        <div className="space-y-1">
          <Label htmlFor={`${id}-test-prompt`} className="text-xs">
            Test prompt
          </Label>
          <Input id={`${id}-test-prompt`} value={testPrompt} onChange={(event) => setTestPrompt(event.target.value)} />
          <p className="text-xs text-muted-foreground">{testHint ?? "Test model sends this prompt to the model's ID."}</p>
        </div>
      ) : null}

      {problems?.length ? (
        <div role="alert" className="space-y-1 rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2.5 text-xs">
          <p className="font-medium text-destructive">Fix these before saving:</p>
          <ul className="list-disc space-y-0.5 pl-4 [overflow-wrap:anywhere]">
            {problems.map((problem) => (
              <li key={problem}>{problem}</li>
            ))}
          </ul>
        </div>
      ) : null}
    </div>
  );
}

function ModelRow({
  id,
  model,
  index,
  kind,
  maker,
  marked,
  duplicate,
  takenBy,
  fix,
  expanded,
  onToggle,
  onChange,
  onRemove,
  modelIdPlaceholder,
  modelIdHint,
  test,
  canTest,
  onTest,
}: {
  id: string;
  model: EditorModel;
  index: number;
  kind: AiProviderType;
  /** Who makes the model, for its mark; `marked`: the list shows marks, so a model without one keeps the space. */
  maker: ModelMaker | null;
  marked: boolean;
  duplicate: boolean;
  /** The account's other connections that offer this model's ID. */
  takenBy?: readonly string[];
  /** A free ID to rename it to, when another connection offers its ID. */
  fix?: string;
  expanded: boolean;
  onToggle: () => void;
  onChange: (model: EditorModel) => void;
  onRemove: () => void;
  modelIdPlaceholder: string;
  modelIdHint?: string;
  test?: ModelTestState;
  canTest: boolean;
  onTest?: () => void;
}) {
  const issues = modelIssues(model, duplicate, takenBy);
  const hasIssues = Object.keys(issues).length > 0;
  const name = modelName(model, index);
  const contextWindow = parseTokenCount(model.contextWindow, MAX_CONTEXT_WINDOW);
  const optionsKey = PROVIDER_OPTIONS_KEYS[kind];
  const set = (patch: Partial<EditorModel>) => onChange({ ...model, ...patch });
  const sent = sentModelId(model);
  // "Sent to the provider as" shows once the model has a request ID, and stays while it is edited, until Remove.
  const [aliasShown, setAliasShown] = useState(() => !!model.requestModelId);
  useEffect(() => {
    if (model.requestModelId) setAliasShown(true);
  }, [model.requestModelId]);
  const toggleEffort = (effort: ModelEffort) => {
    const efforts = model.efforts.includes(effort) ? model.efforts.filter((item) => item !== effort) : orderedEfforts([...model.efforts, effort]);
    // The provider's default stays when it is still accepted; otherwise the usual one (high, else medium, else the highest).
    const defaultEffort = efforts.length ? (model.defaultEffort && efforts.includes(model.defaultEffort) ? model.defaultEffort : fallbackDefaultEffort(efforts)) : undefined;
    // A chosen default effort the model no longer takes goes back to the provider's.
    const chosenEffort = model.chosenEffort && efforts.includes(model.chosenEffort) ? model.chosenEffort : undefined;
    onChange({ ...model, efforts, defaultEffort, chosenEffort });
  };

  return (
    <li className="min-w-0">
      <div className="flex min-w-0 items-center gap-1 pr-1.5">
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={expanded ? `${id}-panel` : undefined}
          onClick={onToggle}
          className="flex min-h-12 min-w-0 flex-1 items-center gap-2 px-3 py-2 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50"
        >
          <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform motion-reduce:transition-none", expanded && "rotate-90")} />
          {marked ? <ModelMakerMark maker={maker} reserve className="size-4" /> : null}
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-center gap-1.5">
              <span className="min-w-0 truncate text-sm font-medium">{name}</span>
              {hasIssues ? (
                <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-400">
                  <AlertTriangle aria-hidden className="size-3" />
                  Needs attention
                </span>
              ) : null}
            </span>
            <span className="mt-0.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] text-muted-foreground">
              {model.displayName.trim() && model.modelId.trim() ? <code className="min-w-0 max-w-full truncate font-mono">{model.modelId.trim()}</code> : null}
              {sent !== model.modelId.trim() ? (
                <span className="inline-flex min-w-0 max-w-full items-center gap-1">
                  <Send aria-hidden className="size-3 shrink-0" />
                  <span className="truncate">
                    sent as <code className="font-mono">{sent}</code>
                  </span>
                </span>
              ) : null}
              <span className="inline-flex items-center gap-1.5">
                <EffortLadder kind={kind} efforts={model.efforts} defaultEffort={editorDefaultEffort(model)} />
                {effortDescription(model.efforts, editorDefaultEffort(model), !!model.chosenEffort)}
              </span>
              {contextWindow ? <span>{formatTokens(contextWindow)} context</span> : null}
            </span>
          </span>
        </button>
        {test?.status === "testing" ? <Loader2 role="img" aria-label="Testing" className="size-4 shrink-0 animate-spin text-muted-foreground" /> : null}
        {test?.status === "passed" ? <CheckCircle2 role="img" aria-label="Test passed" className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" /> : null}
        {test?.status === "failed" ? <XCircle role="img" aria-label="Test failed" className="size-4 shrink-0 text-destructive" /> : null}
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="size-11 shrink-0 text-muted-foreground hover:text-destructive md:size-8"
          onClick={onRemove}
          aria-label={`Remove ${name}`}
          title="Remove model"
        >
          <Trash2 aria-hidden className="size-3.5" />
        </Button>
      </div>

      {expanded ? (
        <div id={`${id}-panel`} className="min-w-0 space-y-4 border-t bg-muted/20 px-3 pb-3 pt-3">
          <div className="grid min-w-0 grid-cols-1 gap-3 md:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-model-id`} className="text-xs">
                Model ID
              </Label>
              <Input
                id={`${id}-model-id`}
                className="font-mono"
                autoComplete="off"
                spellCheck={false}
                placeholder={modelIdPlaceholder}
                maxLength={MODEL_ID_MAX_LENGTH}
                value={model.modelId}
                aria-invalid={issues.modelId ? true : undefined}
                aria-describedby={issues.modelId ? `${id}-model-id-error` : modelIdHint ? `${id}-model-id-hint` : undefined}
                onChange={(event) => set({ modelId: event.target.value })}
              />
              {issues.modelId ? (
                <p id={`${id}-model-id-error`} className="text-xs text-destructive">
                  {issues.modelId}
                </p>
              ) : modelIdHint ? (
                <p id={`${id}-model-id-hint`} className="text-xs text-muted-foreground">
                  {modelIdHint}
                </p>
              ) : null}
              {fix ? (
                <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1">
                  <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-7" onClick={() => onChange(renamedModel(model, fix))}>
                    Use {fix}
                  </Button>
                  <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">still sent to the provider as {sent}</span>
                </div>
              ) : null}
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-display-name`} className="text-xs">
                Display name <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${id}-display-name`}
                className="min-w-0"
                autoComplete="off"
                maxLength={DISPLAY_NAME_MAX_LENGTH}
                placeholder={model.modelId.trim() || "Shown in menus instead of the ID"}
                value={model.displayName}
                onChange={(event) => set({ displayName: event.target.value })}
              />
            </div>
          </div>

          {aliasShown ? (
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-request-model-id`} className="text-xs">
                Sent to the provider as
              </Label>
              <div className="flex min-w-0 items-center gap-1.5">
                <Input
                  id={`${id}-request-model-id`}
                  className="min-w-0 flex-1 font-mono"
                  autoComplete="off"
                  spellCheck={false}
                  maxLength={MODEL_ID_MAX_LENGTH}
                  placeholder={model.modelId.trim()}
                  value={model.requestModelId}
                  aria-invalid={issues.requestModelId ? true : undefined}
                  aria-describedby={`${id}-request-model-id-hint`}
                  onChange={(event) => set({ requestModelId: event.target.value })}
                />
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 shrink-0 md:min-h-8"
                  onClick={() => {
                    set({ requestModelId: "" });
                    setAliasShown(false);
                  }}
                >
                  Remove
                </Button>
              </div>
              <p id={`${id}-request-model-id-hint`} className={cn("text-xs", issues.requestModelId ? "text-destructive" : "text-muted-foreground")}>
                {issues.requestModelId ??
                  "Requests send this ID to the provider; chats and agents choose the model by its model ID above, which is unique across your connections. Remove it to send the model ID."}
              </p>
            </div>
          ) : null}

          <div className="min-w-0 space-y-1">
            <div className="flex items-baseline justify-between gap-2">
              <Label htmlFor={`${id}-description`} className="text-xs">
                Description <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <span className="text-[11px] tabular-nums text-muted-foreground" aria-hidden>
                {model.description.length}/{MODEL_DESCRIPTION_MAX_LENGTH}
              </span>
            </div>
            <Textarea
              id={`${id}-description`}
              className="min-h-16"
              maxLength={MODEL_DESCRIPTION_MAX_LENGTH}
              placeholder="For example: the strongest model here, for long agentic coding tasks"
              value={model.description}
              aria-describedby={`${id}-description-hint`}
              onChange={(event) => set({ description: event.target.value })}
            />
            <p id={`${id}-description-hint`} className="text-xs text-muted-foreground">
              What it is for, written for agents.
            </p>
          </div>

          <fieldset className="min-w-0 space-y-2">
            <legend className="text-xs font-medium">Efforts it accepts</legend>
            <div className="flex flex-wrap gap-1.5">
              {CONNECTION_KIND_EFFORTS[kind].map((effort) => {
                const on = model.efforts.includes(effort);
                return (
                  <button
                    key={effort}
                    type="button"
                    aria-pressed={on}
                    onClick={() => toggleEffort(effort)}
                    className={cn(
                      "inline-flex h-9 items-center gap-1 rounded-full border px-3 text-xs font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring/50 md:h-7 md:px-2.5",
                      on ? "border-primary/50 bg-primary/10 text-primary" : "border-border text-muted-foreground hover:bg-muted/60 hover:text-foreground",
                    )}
                  >
                    {on ? <Check aria-hidden className="size-3" /> : null}
                    {MODEL_EFFORT_LABELS[effort]}
                  </button>
                );
              })}
            </div>
            {model.efforts.length ? (
              <div className="flex min-w-0 flex-wrap items-center gap-2">
                <Label htmlFor={`${id}-default-effort`} className="text-xs font-normal text-muted-foreground">
                  Default effort
                </Label>
                <DefaultEffortSelect
                  id={`${id}-default-effort`}
                  efforts={model.efforts}
                  providerDefault={effectiveDefaultEffort(model, undefined)}
                  providerLabel="Provider's default"
                  value={model.chosenEffort}
                  onChange={(chosenEffort) => set({ chosenEffort })}
                />
                <span className="text-xs text-muted-foreground">when a message names no effort</span>
              </div>
            ) : (
              <p className="text-xs text-muted-foreground">
                None ticked: the model takes no effort setting, as an ID that pins one (such as <code>claude-opus-5-6-max</code>) or a model without reasoning.
              </p>
            )}
          </fieldset>

          <div className="grid min-w-0 grid-cols-1 gap-3 sm:grid-cols-2">
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-context`} className="text-xs">
                Context window
              </Label>
              <Input
                id={`${id}-context`}
                className="tabular-nums"
                inputMode="numeric"
                autoComplete="off"
                value={model.contextWindow}
                aria-invalid={issues.contextWindow ? true : undefined}
                aria-describedby={issues.contextWindow ? `${id}-context-error` : undefined}
                onChange={(event) => set({ contextWindow: event.target.value })}
              />
              {issues.contextWindow ? (
                <p id={`${id}-context-error`} className="text-xs text-destructive">
                  {issues.contextWindow}
                </p>
              ) : null}
            </div>
            <div className="min-w-0 space-y-1">
              <Label htmlFor={`${id}-output`} className="text-xs">
                Output limit <span className="font-normal text-muted-foreground">(optional)</span>
              </Label>
              <Input
                id={`${id}-output`}
                className="tabular-nums"
                inputMode="numeric"
                autoComplete="off"
                placeholder={`${DEFAULT_MAX_OUTPUT_TOKENS} (default)`}
                value={model.maxOutputTokens}
                aria-invalid={issues.maxOutputTokens ? true : undefined}
                aria-describedby={issues.maxOutputTokens ? `${id}-output-error` : undefined}
                onChange={(event) => set({ maxOutputTokens: event.target.value })}
              />
              {issues.maxOutputTokens ? (
                <p id={`${id}-output-error`} className="text-xs text-destructive">
                  {issues.maxOutputTokens}
                </p>
              ) : null}
            </div>
          </div>

          <details className="group min-w-0 rounded-md border bg-background/60">
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-1.5 px-2.5 text-xs font-medium outline-none focus-visible:ring-2 focus-visible:ring-ring/50 md:min-h-9 [&::-webkit-details-marker]:hidden">
              <ChevronRight aria-hidden className="size-3.5 shrink-0 text-muted-foreground transition-transform group-open:rotate-90 motion-reduce:transition-none" />
              Advanced: provider options (JSON)
              {issues.providerOptions ? (
                <span className="font-normal text-destructive">· not valid</span>
              ) : model.providerOptions.trim() ? (
                <span className="font-normal text-muted-foreground">· set</span>
              ) : null}
            </summary>
            <div className="space-y-1 px-2.5 pb-2.5">
              <Textarea
                aria-label={`Provider options of ${name}`}
                className="min-h-24 font-mono md:text-xs"
                spellCheck={false}
                placeholder={kind === "anthropic_api_key" ? '{ "thinking": { "type": "adaptive", "display": "summarized" } }' : "{ }"}
                value={model.providerOptions}
                aria-invalid={issues.providerOptions ? true : undefined}
                aria-describedby={`${id}-options-hint`}
                onChange={(event) => set({ providerOptions: event.target.value })}
              />
              {issues.providerOptions ? <p className="text-xs text-destructive">{issues.providerOptions}</p> : null}
              <p id={`${id}-options-hint`} className="text-xs text-muted-foreground">
                Sent with every request as <code>providerOptions.{optionsKey}</code>; {PRODUCT_NAME} merges the chosen effort over them, so leave the effort out.
              </p>
            </div>
          </details>

          {onTest ? (
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="min-h-11 w-full md:min-h-8 md:w-auto"
                disabled={!canTest || !model.modelId.trim() || test?.status === "testing"}
                onClick={onTest}
              >
                {test?.status === "testing" ? <Loader2 aria-hidden className="animate-spin" /> : null}
                {test?.status === "passed" ? "Test passed · test again" : "Test model"}
              </Button>
              {test?.error ? <p className="text-xs text-destructive [overflow-wrap:anywhere]">{test.error}</p> : null}
              {test?.output ? (
                <div className="rounded-md border bg-muted/40 p-2">
                  <p className="mb-1 text-[11px] text-muted-foreground">Test output</p>
                  <pre className="max-h-40 w-full min-w-0 max-w-full overflow-auto whitespace-pre-wrap text-xs [overflow-wrap:anywhere]">{test.output}</pre>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : null}
    </li>
  );
}

/**
 * A model's Default effort: the
 * provider's, shown with its value (the first option, `value` undefined), or
 * one of the model's efforts, which overrides it. A chosen effort the model
 * no longer takes shows as chosen and not offered, so choosing the provider's
 * default forgets it. Settings' catalog editor and the Open LLM Router sheet
 * use it.
 */
export function DefaultEffortSelect({
  id,
  efforts,
  providerDefault,
  providerLabel,
  value,
  onChange,
  disabled,
  describedBy,
  className,
}: {
  id: string;
  efforts: readonly ModelEffort[];
  /** The provider's default effort, shown in its option. */
  providerDefault: ModelEffort | undefined;
  /** "Provider's default", "Open LLM Router's default". */
  providerLabel: string;
  /** The chosen effort; undefined: the provider's default. */
  value: ModelEffort | undefined;
  onChange: (effort: ModelEffort | undefined) => void;
  disabled?: boolean;
  describedBy?: string;
  className?: string;
}) {
  const stale = value && !efforts.includes(value) ? value : undefined;
  return (
    <select
      id={id}
      className={cn("h-11 min-w-0 max-w-full rounded-md border bg-background px-2 text-base md:h-8 md:text-sm", className)}
      value={value ?? ""}
      disabled={disabled}
      aria-describedby={describedBy}
      onChange={(event) => onChange(isModelEffort(event.target.value) ? event.target.value : undefined)}
    >
      <option value="">{providerDefault ? `${providerLabel} (${MODEL_EFFORT_LABELS[providerDefault]})` : providerLabel}</option>
      {efforts.map((effort) => (
        <option key={effort} value={effort}>
          {MODEL_EFFORT_LABELS[effort]}
        </option>
      ))}
      {stale ? (
        <option value={stale} disabled>
          {MODEL_EFFORT_LABELS[stale]} (not offered now)
        </option>
      ) : null}
    </select>
  );
}

function listedEfforts(model: ListedModel): string {
  if (model.efforts?.length) return `${effortSummary(model.efforts)}${model.defaultEffort ? ` · default ${MODEL_EFFORT_LABELS[model.defaultEffort]}` : ""}`;
  if (model.effort) return `Pinned to ${isModelEffort(model.effort) ? MODEL_EFFORT_LABELS[model.effort] : model.effort}: takes no effort`;
  return "No efforts listed: tick them after adding";
}

/** The context window and output limit an endpoint listed for a model, such as "1M context · 128k output"; empty: neither. */
function listedLimits(model: ListedModel): string {
  return [model.contextWindow ? `${formatTokens(model.contextWindow)} context` : "", model.maxOutputTokens ? `${formatTokens(model.maxOutputTokens)} output` : ""]
    .filter(Boolean)
    .join(" · ");
}

const FILTER_THRESHOLD = 8;

/** The IDs an endpoint listed, under the names it gives them: the user picks which to add; IDs the list has already are marked. */
function ListedModelsPanel({ listed, present, onAdd, onClose }: { listed: ListedModel[]; present: ReadonlySet<string>; onAdd: (models: ListedModel[]) => void; onClose: () => void }) {
  const id = useId();
  // On a phone Back is its Cancel too, and the connection's form stays.
  useBackCloses(true, onClose);
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<ReadonlySet<string>>(() => new Set());
  const needle = query.trim().toLowerCase();
  const shown = needle ? listed.filter((model) => model.id.toLowerCase().includes(needle) || !!model.name?.toLowerCase().includes(needle)) : listed;
  const choosable = shown.filter((model) => !present.has(model.id));
  const chosenShown = choosable.filter((model) => chosen.has(model.id)).length;
  const fresh = listed.filter((model) => !present.has(model.id)).length;
  const toggleOne = (modelId: string, checked: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      if (checked) next.add(modelId);
      else next.delete(modelId);
      return next;
    });
  const toggleShown = (checked: boolean) =>
    setChosen((current) => {
      const next = new Set(current);
      for (const model of choosable) {
        if (checked) next.add(model.id);
        else next.delete(model.id);
      }
      return next;
    });

  return (
    <section aria-labelledby={`${id}-heading`} className="min-w-0 space-y-2 rounded-lg border border-primary/30 bg-primary/[0.03] p-3">
      <div className="flex min-w-0 items-start justify-between gap-2">
        <div className="min-w-0">
          <h4 id={`${id}-heading`} className="text-sm font-medium">
            The endpoint lists {listed.length} {listed.length === 1 ? "model" : "models"}
          </h4>
          <p className="text-xs text-muted-foreground">
            {fresh
              ? "Choose the ones to add. Names, efforts, context windows, output limits and pricing presets come from the listing where the endpoint gives them."
              : "Every listed model is in this connection already."}
          </p>
        </div>
        <Button type="button" variant="ghost" size="icon" className="size-11 shrink-0 md:size-8" aria-label="Close the listed models" onClick={onClose}>
          <X aria-hidden className="size-4" />
        </Button>
      </div>
      {listed.length > FILTER_THRESHOLD ? (
        <Input type="search" aria-label="Filter the listed models" placeholder="Filter by name or ID" value={query} onChange={(event) => setQuery(event.target.value)} />
      ) : null}
      {choosable.length ? (
        <div className="flex flex-wrap items-center gap-1">
          <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2 text-xs md:min-h-7" disabled={chosenShown === choosable.length} onClick={() => toggleShown(true)}>
            {needle ? `Choose the ${choosable.length} shown` : "Choose all"}
          </Button>
          <Button type="button" variant="ghost" size="sm" className="min-h-11 px-2 text-xs md:min-h-7" disabled={!chosenShown} onClick={() => toggleShown(false)}>
            {needle ? "Clear the ones shown" : "Clear"}
          </Button>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {chosen.size} chosen
          </span>
        </div>
      ) : null}
      {shown.length ? (
        <ul className="max-h-72 min-w-0 divide-y overflow-y-auto overscroll-contain rounded-md border bg-background">
          {shown.map((model) => {
            const added = present.has(model.id);
            const limits = listedLimits(model);
            return (
              <li key={model.id}>
                <label className={cn("flex min-h-11 min-w-0 items-center gap-2.5 px-2.5 py-1.5", added ? "cursor-default opacity-70" : "cursor-pointer hover:bg-muted/40")}>
                  <Checkbox checked={added || chosen.has(model.id)} disabled={added} onCheckedChange={(checked) => toggleOne(model.id, checked === true)} />
                  <span className="min-w-0 flex-1">
                    {model.name ? (
                      <>
                        <span className="block truncate text-xs font-medium" title={model.name}>
                          {model.name}
                        </span>
                        <span className="block truncate font-mono text-[11px] text-muted-foreground" title={model.id}>
                          {model.id}
                        </span>
                      </>
                    ) : (
                      <span className="block truncate font-mono text-xs" title={model.id}>
                        {model.id}
                      </span>
                    )}
                    <span className="block text-[11px] text-muted-foreground">
                      {listedEfforts(model)}
                      {limits ? ` · ${limits}` : null}
                      {model.pricing ? ` · ${formatCompactRateSummary(model.pricing)} / 1M` : null}
                    </span>
                  </span>
                  {added ? <span className="shrink-0 text-[11px] font-medium text-muted-foreground">Added</span> : null}
                </label>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="text-xs text-muted-foreground">No listed model matches “{query.trim()}”.</p>
      )}
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="outline" size="sm" className="min-h-11 md:min-h-8" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" size="sm" className="min-h-11 md:min-h-8" disabled={!chosen.size} onClick={() => onAdd(listed.filter((model) => chosen.has(model.id)))}>
          {chosen.size ? `Add ${chosen.size} ${chosen.size === 1 ? "model" : "models"}` : "Add models"}
        </Button>
      </div>
    </section>
  );
}
