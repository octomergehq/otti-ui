import { z } from "zod";
import { MODEL_EFFORTS, modelEffortSchema, type ModelEffort } from "@ricsam/r5d-api/model-efforts";
import {
  MODEL_DESCRIPTION_MAX_LENGTH,
  MODEL_DISPLAY_NAME_MAX_LENGTH,
  MODEL_ID_MAX_LENGTH,
  freeModelId,
  orderedEfforts,
  requestModelIdOf,
  type CatalogModel,
  type ModelCatalog,
} from "./model-catalog";
import { aiProviderTypeSchema, type AiProviderType } from "./model-selection";
import { modelCostRateSchema, parseModelCostRate, sameModelCostRate, type ModelCostRate } from "./model-pricing";

/**
 * r5d's managed Open LLM Router connections (https://docs.octomerge.dev/platform/open-llm-router):
 * the manifest r5d reads from the router (`GET /v1/app`: the models of the
 * person's Claude and ChatGPT subscriptions there), the model catalog it
 * builds from it, what Settings → Models and the API show, and the rule that
 * model IDs are unique across the account's connections. The router's
 * contract is its README, "Connected apps".
 */

/** The callback the router redirects to, the same path in every environment. */
export const OPEN_LLM_ROUTER_CALLBACK_PATH = "/api/open-llm-router/callback";
/** Where a browser starts a connection: it sets the flow's cookie. */
export const OPEN_LLM_ROUTER_START_PATH = "/api/open-llm-router/start";
/** Settings → Models, which the callback returns to by default. The former
 * page at `/settings/models/open-llm-router` redirects there, keeping the query. */
export const OPEN_LLM_ROUTER_SETTINGS_PATH = "/settings/models";
/** The onboarding, which a flow started from its Models step returns to. */
export const OPEN_LLM_ROUTER_ONBOARDING_PATH = "/onboarding";
/**
 * Where the callback returns the browser: Settings → Models, the
 * default, or the onboarding, whose flow runs in a window of its own. Start
 * takes it as `returnTo`, and the server keeps it in a cookie of the flow's,
 * so the row doesn't store it.
 */
export const OPEN_LLM_ROUTER_RETURN_TARGETS = ["settings", "onboarding"] as const;
export type OpenLlmRouterReturnTarget = (typeof OPEN_LLM_ROUTER_RETURN_TARGETS)[number];
export const OPEN_LLM_ROUTER_RETURN_PATHS: Record<OpenLlmRouterReturnTarget, string> = {
  settings: OPEN_LLM_ROUTER_SETTINGS_PATH,
  onboarding: OPEN_LLM_ROUTER_ONBOARDING_PATH,
};
/** A return cookie's value as a target; anything else, or none, is Settings → Models. */
export function routerReturnTarget(value: string | null | undefined): OpenLlmRouterReturnTarget {
  return (OPEN_LLM_ROUTER_RETURN_TARGETS as readonly string[]).includes(value ?? "") ? (value as OpenLlmRouterReturnTarget) : "settings";
}
/** On the return target's URL after the callback: the preview to show, or why there is none. */
export const OPEN_LLM_ROUTER_FLOW_PARAM = "routerFlow";
export const OPEN_LLM_ROUTER_RESULT_PARAM = "routerResult";
export const OPEN_LLM_ROUTER_RESULTS = [
  "denied",
  "expired",
  "other_account",
  "other_browser",
  "signed_out",
  "issuer_mismatch",
  "manifest_invalid",
  "other_app",
  "not_configured",
  "failed",
] as const;
export type OpenLlmRouterResult = (typeof OPEN_LLM_ROUTER_RESULTS)[number];

/** A row is first a pending flow (`authorizing`, `previewing`), then the managed connection. */
export const OPEN_LLM_ROUTER_STATUSES = ["authorizing", "previewing", "active", "needs_reconnect", "revocation_pending", "disconnected"] as const;
export type OpenLlmRouterStatus = (typeof OPEN_LLM_ROUTER_STATUSES)[number];
export const OPEN_LLM_ROUTER_MANAGED_STATUSES = ["active", "needs_reconnect", "revocation_pending", "disconnected"] as const;
export type OpenLlmRouterManagedStatus = (typeof OPEN_LLM_ROUTER_MANAGED_STATUSES)[number];
export const OPEN_LLM_ROUTER_INTENTS = ["connect", "reconnect"] as const;
export type OpenLlmRouterIntent = (typeof OPEN_LLM_ROUTER_INTENTS)[number];

/** The error code of a request on a connection that must be connected again. */
export const OPEN_LLM_ROUTER_RECONNECT_CODE = "open_llm_router_reconnect";
/** The error code of a request this r5d can't make: Open LLM Router isn't configured here, or refused r5d's client. */
export const OPEN_LLM_ROUTER_UNAVAILABLE_CODE = "open_llm_router_unavailable";
/** The router's answer when a subscription's provider refused its sign-in: HTTP 403, `error.type` and `error.code`. */
export const OPEN_LLM_ROUTER_UPSTREAM_AUTH_CODE = "upstream_auth_failed";
/** The router's answer when its CLI router, which carries subscription requests, is offline: HTTP 503, `error.code`. */
export const OPEN_LLM_ROUTER_TUNNEL_OFFLINE_CODE = "tunnel_offline";
/** The router's answer when every account that runs the model is out of usage: HTTP 429, `x-should-retry: false`, `retry-after`. */
export const OPEN_LLM_ROUTER_ACCOUNTS_OUT_CODE = "accounts_out";

/**
 * What one of the router's error codes means for a request through a
 * connection, in a clause that follows the HTTP status; undefined for codes
 * without one. The fix is in the router, except a refused grant (reconnect).
 * The router's own refusals say only that the request failed there, never how
 * the router works (the two services stay separate).
 */
export function routerErrorMeaning(code: string | undefined): string | undefined {
  switch (code) {
    case OPEN_LLM_ROUTER_UPSTREAM_AUTH_CODE:
    case OPEN_LLM_ROUTER_TUNNEL_OFFLINE_CODE:
    case OPEN_LLM_ROUTER_ACCOUNTS_OUT_CODE:
      return "the request failed in Open LLM Router; check it there (Manage in router)";
    case "invalid_token":
      return "Open LLM Router refused the connection's grant; Reconnect the connection";
    case "insufficient_scope":
      return "The connection's grant doesn't allow this request; Reconnect the connection";
    default:
      return undefined;
  }
}

/** The router's error token in an OpenAI-style body (`{ error: { code, type, message } }`), when it is a plain token. */
export function routerErrorCode(body: unknown): string | undefined {
  const error = body && typeof body === "object" ? (body as { error?: unknown }).error : undefined;
  const record = error && typeof error === "object" ? (error as Record<string, unknown>) : undefined;
  const code = record?.code ?? record?.type;
  return typeof code === "string" && /^[A-Za-z][A-Za-z0-9_.-]{0,63}$/.test(code) ? code : undefined;
}

/** "HTTP 503 tunnel_offline: the request failed in Open LLM Router …", or the status alone. */
export function routerErrorText(status: number, code: string | undefined): string {
  const meaning = routerErrorMeaning(code);
  return `HTTP ${status}${code ? ` ${code}` : ""}${meaning ? `: ${meaning}` : ""}`;
}

/** The router's Accounts page, the person's subscriptions, opened after a silent r5d sign-in ("Manage in router"). */
export function routerManageUrl(issuer: string): string {
  return `${issuer}/accounts?via=r5d`;
}
/** The router itself, signed in through r5d: "Open Open LLM Router". */
export function routerHomeUrl(issuer: string): string {
  return `${issuer}/login?via=r5d`;
}

// --- The manifest (GET /v1/app), validated strictly and bounded. Unknown fields are dropped.

export const OPEN_LLM_ROUTER_MAX_MODELS = 200;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const effortList = z.array(modelEffortSchema).max(MODEL_EFFORTS.length);
const sameList = (left: readonly string[], right: readonly string[]) => left.length === right.length && left.every((value, index) => value === right[index]);

export const routerManifestModelSchema = z
  .object({
    /** `model:<model id>`, which changes and refresh match models by. */
    key: z
      .string()
      .max(MODEL_ID_MAX_LENGTH + 6)
      .regex(/^model:\S+$/),
    id: z.string().min(1).max(MODEL_ID_MAX_LENGTH),
    /** What people call the model ("Claude Opus 5.6"), for menus: its display name in the catalog. Requests name
     * the `id`. Shown only, so a name that can't be read is dropped, not the manifest. */
    name: z.string().trim().min(1).max(MODEL_DISPLAY_NAME_MAX_LENGTH).optional().catch(undefined),
    available: z.boolean(),
    /** The efforts it takes, r5d's names in r5d's order. */
    efforts: effortList,
    defaultEffort: modelEffortSchema.nullable().optional(),
    defaultEffortFallback: z.boolean().optional(),
    /** Its r5d-named efforts the router can't run now. */
    unavailableEfforts: effortList.default([]),
    contextWindow: z.number().int().positive().max(100_000_000).nullable(),
    maxOutputTokens: z.number().int().positive().max(1_000_000).nullable(),
    protocols: z.array(z.string().min(1).max(64)).max(16),
    /** API-equivalent USD / 1M token pricing preset advertised by the router, when present.
     * Optional & tolerated: malformed pricing is dropped rather than rejecting the manifest. */
    pricing: z
      .unknown()
      .optional()
      .transform((value) => parseModelCostRate(value)),
  })
  .superRefine((model, context) => {
    const issue = (message: string) => context.addIssue({ code: "custom", message });
    if (!sameList(model.efforts, orderedEfforts(model.efforts))) issue(`${model.id}: efforts must be known efforts, each once, from lowest to highest`);
    if (!sameList(model.unavailableEfforts, orderedEfforts(model.unavailableEfforts))) issue(`${model.id}: unavailable efforts must be known efforts, each once, from lowest to highest`);
    if (model.efforts.length) {
      if (!model.defaultEffort || !model.efforts.includes(model.defaultEffort)) issue(`${model.id}: its default effort must be one of its efforts`);
    } else if (model.defaultEffort) issue(`${model.id}: a model without efforts has no default effort`);
  });
export type RouterManifestModel = z.infer<typeof routerManifestModelSchema>;

export const routerManifestSchema = z
  .object({
    object: z.literal("app"),
    revision: z.string().regex(/^[a-f0-9]{64}$/),
    baseUrl: z.string().max(400),
    /** What the grant is for: a stable ID per router account, and its name ("Open LLM Router"), which names the connection. */
    app: z.object({ id: z.string().regex(UUID), name: z.string().min(1).max(200), description: z.string().max(10_000).nullable() }),
    /** The router account the grant belongs to, when the router names it. Shown only, so one that can't be read is dropped. */
    account: z.object({ name: z.string().min(1).max(200), email: z.string().max(320).nullable() }).optional().catch(undefined),
    models: z.array(routerManifestModelSchema).max(OPEN_LLM_ROUTER_MAX_MODELS),
  })
  .superRefine((manifest, context) => {
    const keys = new Set<string>(), ids = new Set<string>();
    for (const model of manifest.models) {
      if (keys.has(model.key)) context.addIssue({ code: "custom", message: `model key ${model.key} is listed twice` });
      if (ids.has(model.id)) context.addIssue({ code: "custom", message: `model ${model.id} is listed twice` });
      keys.add(model.key);
      ids.add(model.id);
    }
  });
export type RouterManifest = z.infer<typeof routerManifestSchema>;

/** Why a manifest's model isn't imported, or null when it is: it runs now, its limits are known and it speaks Chat Completions. */
export function routerModelExclusion(model: RouterManifestModel): string | null {
  if (!model.available) return "not available now in Open LLM Router";
  if (model.contextWindow === null || model.maxOutputTokens === null) return "its context and output limits aren't known";
  if (!model.protocols.includes("chat_completions")) return "it isn't served over Chat Completions, which agents here use";
  return null;
}

const description = (text: string | null) => {
  const trimmed = text?.trim();
  return trimmed ? Array.from(trimmed).slice(0, MODEL_DESCRIPTION_MAX_LENGTH).join("") : undefined;
};

/** The catalog of a manifest: each model it imports by its ID, with the router's name as its display name, its efforts, default effort and limits, described by the manifest's description. Never a `requestModelId`: the router's IDs are what it takes. */
export function routerManifestCatalog(manifest: RouterManifest): ModelCatalog {
  const about = description(manifest.app.description);
  return {
    models: manifest.models.filter((model) => routerModelExclusion(model) === null).map((model): CatalogModel => ({
      modelId: model.id,
      // The catalog's normalization leaves out a name equal to the ID.
      ...(model.name ? { displayName: model.name } : {}),
      ...(about ? { description: about } : {}),
      efforts: model.efforts,
      ...(model.efforts.length && model.defaultEffort ? { defaultEffort: model.defaultEffort } : {}),
      contextWindow: model.contextWindow!,
      maxOutputTokens: model.maxOutputTokens!,
      ...(model.pricing ? { pricing: model.pricing } : {}),
    })),
  };
}

/** The model Finish offers as the account's default: the first imported model, in the router's order, at its default effort, with its name. */
export function routerMainModel(manifest: RouterManifest): { modelId: string; name?: string; effort?: ModelEffort } | null {
  const main = manifest.models.find((model) => routerModelExclusion(model) === null);
  return main ? { modelId: main.id, ...(main.name ? { name: main.name } : {}), ...(main.efforts.length && main.defaultEffort ? { effort: main.defaultEffort } : {}) } : null;
}

/** The models a manifest imports, by key and ID, as the uniqueness rule compares them. */
export function routerImportedModels(manifest: RouterManifest): Array<{ key: string; modelId: string }> {
  return manifest.models.filter((model) => routerModelExclusion(model) === null).map((model) => ({ key: model.key, modelId: model.id }));
}

// --- Model IDs unique across the account's connections.

/** One of the account's connections and its models' IDs, as the uniqueness rule reads them. */
export type AccountConnectionModels = {
  connectionId: string;
  name: string;
  provider: AiProviderType;
  /** An Open LLM Router connection: its IDs come from the router and can't be renamed in r5d. */
  managed: boolean;
  models: ReadonlyArray<Pick<CatalogModel, "modelId" | "requestModelId">>;
};

export const openLlmRouterClashSchema = z.object({
  /** The ID the router's model imports, which another connection offers too. */
  modelId: z.string(),
  /** The manifest key of the router's model. */
  key: z.string(),
  connectionId: z.string(),
  connectionName: z.string(),
  provider: aiProviderTypeSchema,
  /** Another Open LLM Router connection's model: refused until that connection is deleted. */
  managed: z.boolean(),
  /** A key's model: a free ID to rename it to, and what it keeps sending to its provider then. */
  suggestedId: z.string().optional(),
  requestModelId: z.string().optional(),
});
export type OpenLlmRouterClash = z.infer<typeof openLlmRouterClashSchema>;

/**
 * The IDs a manifest imports that another of the account's connections offers,
 * the connection being connected again or refreshed (`except`) aside: it
 * never clashes with its own models. Another router connection's clash is
 * refused; a key's is resolved by renaming the key's model, to `suggestedId`
 * (free among every connection's IDs and the manifest's), keeping what it sends to
 * its provider. Nothing is renamed or dropped here.
 */
export function routerImportClashes(imported: ReadonlyArray<{ key: string; modelId: string }>, connections: readonly AccountConnectionModels[], except: string | null): OpenLlmRouterClash[] {
  const others = connections.filter((connection) => connection.connectionId !== except);
  const taken = new Set<string>([...others.flatMap((connection) => connection.models.map((model) => model.modelId)), ...imported.map((model) => model.modelId)]);
  const clashes: OpenLlmRouterClash[] = [];
  for (const model of imported) {
    for (const connection of others) {
      const owned = connection.models.find((candidate) => candidate.modelId === model.modelId);
      if (!owned) continue;
      const suggestedId = connection.managed ? undefined : freeModelId(model.modelId, taken);
      if (suggestedId) taken.add(suggestedId);
      clashes.push({
        modelId: model.modelId,
        key: model.key,
        connectionId: connection.connectionId,
        connectionName: connection.name,
        provider: connection.provider,
        managed: connection.managed,
        ...(suggestedId ? { suggestedId, requestModelId: requestModelIdOf(owned) } : {}),
      });
    }
  }
  return clashes;
}

/** Why Finish or Apply waits for a clash, in a sentence. */
export function routerClashText(clash: OpenLlmRouterClash): string {
  return clash.managed
    ? `${clash.modelId} is imported by your Open LLM Router connection ${clash.connectionName} too, and Open LLM Router's model IDs can't be renamed: delete ${clash.connectionName} first.`
    : `${clash.modelId} is a model of your connection ${clash.connectionName} too. Rename it there${clash.suggestedId ? `, for example to ${clash.suggestedId}` : ""}; it keeps sending ${clash.requestModelId ?? clash.modelId} to its provider.`;
}

/** The refusal of a Finish or Apply that would import an ID another connection offers. */
export function routerClashRefusal(clashes: readonly OpenLlmRouterClash[]): string {
  const shown = clashes.slice(0, 3).map(routerClashText).join(" ");
  const more = clashes.length - 3;
  return `Model IDs are unique across your connections. ${shown}${more > 0 ? ` ${more} more ${more === 1 ? "ID clashes" : "IDs clash"}.` : ""}`;
}

// --- What the API and the Settings page show. Never a token, code, verifier or secret.

export const openLlmRouterModelRowSchema = z.object({
  key: z.string(),
  modelId: z.string(),
  /** The router's name for it ("Claude Opus 5.6"), shown with the ID. */
  name: z.string().optional(),
  efforts: z.array(modelEffortSchema),
  defaultEffort: modelEffortSchema.optional(),
  unavailableEfforts: z.array(modelEffortSchema),
  contextWindow: z.number().int().nullable(),
  maxOutputTokens: z.number().int().nullable(),
  pricing: modelCostRateSchema.optional(),
  imported: z.boolean(),
  /** Why it isn't imported. */
  reason: z.string().optional(),
});
export type OpenLlmRouterModelRow = z.infer<typeof openLlmRouterModelRowSchema>;

export function routerModelRows(manifest: RouterManifest): OpenLlmRouterModelRow[] {
  return manifest.models.map((model) => {
    const reason = routerModelExclusion(model);
    return {
      key: model.key,
      modelId: model.id,
      ...(model.name ? { name: model.name } : {}),
      efforts: model.efforts,
      ...(model.efforts.length && model.defaultEffort ? { defaultEffort: model.defaultEffort } : {}),
      unavailableEfforts: model.unavailableEfforts,
      contextWindow: model.contextWindow,
      maxOutputTokens: model.maxOutputTokens,
      ...(model.pricing ? { pricing: model.pricing } : {}),
      imported: reason === null,
      ...(reason ? { reason } : {}),
    };
  });
}

export const openLlmRouterAppSchema = z.object({ id: z.string(), name: z.string(), description: z.string().nullable() });
/** The router account a grant belongs to: "connected as …". */
export const openLlmRouterAccountSchema = z.object({ name: z.string(), email: z.string().nullable() });
export type OpenLlmRouterAccountSchema = z.infer<typeof openLlmRouterAccountSchema>;

export const openLlmRouterConnectionSchema = z.object({
  connectionId: z.string(),
  /** The provider connection's name, which the user may change. */
  name: z.string(),
  status: z.enum(OPEN_LLM_ROUTER_MANAGED_STATUSES),
  app: openLlmRouterAppSchema,
  manifestRevision: z.string().nullable(),
  manifestSyncedAt: z.string().nullable(),
  refreshedAt: z.string().nullable(),
  lastError: z.string().nullable(),
  models: z.array(openLlmRouterModelRowSchema),
  /** The router account, when the manifest names it. */
  account: openLlmRouterAccountSchema.nullable().optional(),
  /** The person's accounts on the router ("Manage in router"). */
  manageUrl: z.string().nullable().optional(),
  /** Whether this r5d can use the connection: its router is the one configured here, with the same client. */
  available: z.boolean().optional(),
});
export type OpenLlmRouterConnectionView = z.infer<typeof openLlmRouterConnectionSchema>;

/** Finish's offer to make one of the router's models the account's default: checked when the account has no default. */
export const openLlmRouterDefaultChoiceSchema = z.object({ modelId: z.string(), name: z.string().optional(), effort: modelEffortSchema.optional(), checked: z.boolean() });

export const openLlmRouterFlowSchema = z.object({
  flowId: z.string(),
  status: z.enum(["authorizing", "previewing"]),
  intent: z.enum(OPEN_LLM_ROUTER_INTENTS),
  expiresAt: z.string().nullable(),
  app: openLlmRouterAppSchema.nullable(),
  account: openLlmRouterAccountSchema.nullable(),
  manageUrl: z.string().nullable(),
  manifestRevision: z.string().nullable(),
  models: z.array(openLlmRouterModelRowSchema),
  /** The name Finish gives a new connection. */
  connectionName: z.string().nullable(),
  /** The connection Finish connects again: a reconnect's, or the one of the same router account when it is already connected. */
  replaces: z.object({ connectionId: z.string(), name: z.string() }).nullable(),
  /** IDs it would import that other connections offer: Finish waits until none is left. */
  clashes: z.array(openLlmRouterClashSchema),
  /** Null when Finish connects an existing connection again (it never changes defaults) or imports nothing. */
  defaultChoice: openLlmRouterDefaultChoiceSchema.nullable(),
});
export type OpenLlmRouterFlowView = z.infer<typeof openLlmRouterFlowSchema>;

export const openLlmRouterStateSchema = z.object({
  /** Whether this r5d has a router client (R5D_OPEN_LLM_ROUTER_FILE). Without one Settings shows no router UI. */
  configured: z.boolean(),
  issuer: z.string().nullable(),
  /** Opens the router, signed in through r5d. */
  routerUrl: z.string().nullable(),
  connections: z.array(openLlmRouterConnectionSchema),
  /** Previews waiting for Finish or Cancel. */
  flows: z.array(openLlmRouterFlowSchema),
  /** Grants of deleted connections or cancelled previews r5d still has to revoke. */
  pendingRevocations: z.number().int(),
});
export type OpenLlmRouterState = z.infer<typeof openLlmRouterStateSchema>;

/** Start: `reconnectConnectionId` connects that connection again; `returnTo` names where the callback returns (Settings → Models when absent). */
export const openLlmRouterStartSchema = z
  .object({ reconnectConnectionId: z.string().min(1).max(200).optional(), returnTo: z.enum(OPEN_LLM_ROUTER_RETURN_TARGETS).optional() })
  .strict();
export const openLlmRouterStartResultSchema = z.object({ flowId: z.string(), authorizationUrl: z.string() });
/** Finish: whether the router's first model becomes the account's default; absent, it doesn't. */
export const openLlmRouterFinishSchema = z.object({ makeDefault: z.boolean().optional() }).strict();
export const openLlmRouterFinishResultSchema = z.object({ connectionId: z.string(), name: z.string(), created: z.boolean(), madeDefault: z.boolean() });

export const OPEN_LLM_ROUTER_CHANGE_KINDS = ["added", "removed", "name", "efforts", "limits", "pricing", "availability"] as const;
export const openLlmRouterChangeSchema = z.object({ kind: z.enum(OPEN_LLM_ROUTER_CHANGE_KINDS), key: z.string().nullable(), text: z.string() });
export type OpenLlmRouterChange = z.infer<typeof openLlmRouterChangeSchema>;
export const openLlmRouterRefreshSchema = z.object({
  revision: z.string(),
  previousRevision: z.string().nullable(),
  unchanged: z.boolean(),
  changes: z.array(openLlmRouterChangeSchema),
  models: z.array(openLlmRouterModelRowSchema),
  /** IDs the new revision would import that other connections offer: Apply waits until none is left. */
  clashes: z.array(openLlmRouterClashSchema),
});
export type OpenLlmRouterRefresh = z.infer<typeof openLlmRouterRefreshSchema>;

const effortsText = (efforts: readonly ModelEffort[]) => (efforts.length ? efforts.join(", ") : "none");
const limitText = (value: number | null) => (value === null ? "unknown" : value.toLocaleString("en-US"));
const usdRateText = (value: number) => (value === 0 ? "$0" : `$${Number(value.toFixed(4))}`);
const pricingText = (rate: ModelCostRate) => {
  const parts = [`input ${usdRateText(rate.inputPerMillion)}`, `output ${usdRateText(rate.outputPerMillion)}`];
  if (rate.cacheReadPerMillion !== null) parts.push(`cache read ${usdRateText(rate.cacheReadPerMillion)}`);
  if (rate.cacheWritePerMillion !== null) parts.push(`cache write ${usdRateText(rate.cacheWritePerMillion)}`);
  if (rate.cacheWrite5mPerMillion !== undefined) parts.push(`5-minute cache write ${usdRateText(rate.cacheWrite5mPerMillion)}`);
  if (rate.cacheWrite1hPerMillion !== undefined) parts.push(`1-hour cache write ${usdRateText(rate.cacheWrite1hPerMillion)}`);
  return `${parts.join(", ")} per 1M tokens`;
};

/** What changed from one manifest to the next, matching models by their key. */
export function routerManifestChanges(previous: RouterManifest | null, next: RouterManifest): OpenLlmRouterChange[] {
  const changes: OpenLlmRouterChange[] = [];
  const before = new Map((previous?.models ?? []).map((model) => [model.key, model]));
  const after = new Map(next.models.map((model) => [model.key, model]));
  for (const model of next.models) {
    const old = before.get(model.key);
    const exclusion = routerModelExclusion(model);
    if (!old) {
      changes.push({ kind: "added", key: model.key, text: `${model.id}${model.name ? ` (${model.name})` : ""} is new${exclusion ? `, not imported: ${exclusion}` : ""}.` });
      continue;
    }
    // The router's name is the model's display name: a new, changed or removed one is a change.
    if ((old.name ?? null) !== (model.name ?? null))
      changes.push({
        kind: "name",
        key: model.key,
        text: model.name
          ? `${model.id} is now called ${model.name}${old.name ? `; it was called ${old.name}` : ""}.`
          : `${model.id} is no longer called ${old.name}; it is shown by its ID.`,
      });
    if (!sameList(old.efforts, model.efforts) || (old.defaultEffort ?? null) !== (model.defaultEffort ?? null))
      changes.push({ kind: "efforts", key: model.key, text: `${model.id} takes the efforts ${effortsText(model.efforts)}${model.defaultEffort ? ` (default ${model.defaultEffort})` : ""}; it took ${effortsText(old.efforts)}${old.defaultEffort ? ` (default ${old.defaultEffort})` : ""}.` });
    if (!sameList(old.unavailableEfforts, model.unavailableEfforts))
      changes.push({ kind: "efforts", key: model.key, text: `${model.id}'s unavailable efforts are ${effortsText(model.unavailableEfforts)}; they were ${effortsText(old.unavailableEfforts)}.` });
    if (old.contextWindow !== model.contextWindow || old.maxOutputTokens !== model.maxOutputTokens)
      changes.push({ kind: "limits", key: model.key, text: `${model.id}'s limits are ${limitText(model.contextWindow)} context and ${limitText(model.maxOutputTokens)} output tokens; they were ${limitText(old.contextWindow)} and ${limitText(old.maxOutputTokens)}.` });
    if (!sameModelCostRate(old.pricing, model.pricing))
      changes.push({
        kind: "pricing",
        key: model.key,
        text: model.pricing
          ? `${model.id}'s pricing preset is ${pricingText(model.pricing)}${old.pricing ? `; it was ${pricingText(old.pricing)}` : ""}.`
          : `${model.id} no longer advertises a pricing preset; it was ${pricingText(old.pricing!)}.`,
      });
    const oldExclusion = routerModelExclusion(old);
    if (old.available !== model.available || (oldExclusion === null) !== (exclusion === null))
      changes.push({ kind: "availability", key: model.key, text: exclusion ? `${model.id} won't be imported: ${exclusion}.` : `${model.id} is available again and will be imported.` });
  }
  for (const model of previous?.models ?? [])
    if (!after.has(model.key)) changes.push({ kind: "removed", key: model.key, text: `${model.id}${model.name ? ` (${model.name})` : ""} was removed; chats and defaults that chose it are refused until they choose another model.` });
  return changes;
}
