import { z } from "zod";

/**
 * Shared model pricing presets, user cost override schemas, and token/cost
 * accounting math used by both the server analytics/API layer and the `/usage`
 * + Settings → Models UI.
 *
 * All monetary rates are expressed in USD per 1,000,000 tokens.
 * - Explicit `0` means free / zero-cost (priced at $0, NOT unpriced).
 * - `null` on `cacheReadPerMillion` / `cacheWritePerMillion` inherits `inputPerMillion`.
 * - Some providers bill a prompt-cache write by how long they keep it. `cacheWrite5mPerMillion` and
 *   `cacheWrite1hPerMillion` price the writes a provider reported as kept for five minutes and for one hour.
 *   Without one, such a write costs `cacheWritePerMillion`, as every write does whose lifetime nobody reported.
 * - A `null` rate overall means the model is unpriced (tracked in token totals
 *   and surfaced in the unpriced-share badge, excluded from estimated USD cost).
 */

export const MODEL_USAGE_CONNECTION_KINDS = [
  "open_llm_router",
  "your_agents",
  "anthropic_api_key",
  "openai_api_key",
  "bedrock",
  "openai_compatible",
] as const;

export type ModelUsageConnectionKind = (typeof MODEL_USAGE_CONNECTION_KINDS)[number];
export const modelUsageConnectionKindSchema = z.enum(MODEL_USAGE_CONNECTION_KINDS);

export const MODEL_USAGE_CONNECTION_KIND_LABELS: Record<ModelUsageConnectionKind, string> = {
  open_llm_router: "Open LLM Router",
  your_agents: "Your agents",
  anthropic_api_key: "Anthropic API",
  openai_api_key: "OpenAI API",
  bedrock: "AWS Bedrock",
  openai_compatible: "OpenAI-compatible",
};

/** Whether a connection kind is subscription-backed (covered by "Set subscription models to $0"). */
export function isSubscriptionConnectionKind(kind: ModelUsageConnectionKind): boolean {
  return kind === "open_llm_router" || kind === "your_agents";
}

const rateNumberSchema = z.number().finite().min(0).max(10_000);

export const modelCostRateSchema = z.object({
  inputPerMillion: rateNumberSchema,
  outputPerMillion: rateNumberSchema,
  cacheReadPerMillion: rateNumberSchema.nullable(),
  cacheWritePerMillion: rateNumberSchema.nullable(),
  /** Only where a write kept that long has a price of its own. */
  cacheWrite5mPerMillion: rateNumberSchema.optional(),
  cacheWrite1hPerMillion: rateNumberSchema.optional(),
});

export type ModelCostRate = z.infer<typeof modelCostRateSchema>;

/** Strict input schema for admin API / CLI pricing configs: cache rates may be omitted (defaulting to null). */
export const modelCostRateInputSchema = z
  .object({
    inputPerMillion: rateNumberSchema,
    outputPerMillion: rateNumberSchema,
    cacheReadPerMillion: rateNumberSchema.nullable().optional(),
    cacheWritePerMillion: rateNumberSchema.nullable().optional(),
    cacheWrite5mPerMillion: rateNumberSchema.nullable().optional(),
    cacheWrite1hPerMillion: rateNumberSchema.nullable().optional(),
  })
  .strict()
  .transform((value): ModelCostRate => ({
    inputPerMillion: value.inputPerMillion,
    outputPerMillion: value.outputPerMillion,
    cacheReadPerMillion: value.cacheReadPerMillion ?? null,
    cacheWritePerMillion: value.cacheWritePerMillion ?? null,
    ...cacheWriteLifetimeRates(value),
  }));

export type ModelCostRateInput = z.input<typeof modelCostRateInputSchema>;

/** A rate's prices of cache writes by lifetime, each only where it has one. */
export function cacheWriteLifetimeRates(rate: {
  cacheWrite5mPerMillion?: number | null;
  cacheWrite1hPerMillion?: number | null;
}): Pick<ModelCostRate, "cacheWrite5mPerMillion" | "cacheWrite1hPerMillion"> {
  return {
    ...(typeof rate.cacheWrite5mPerMillion === "number" ? { cacheWrite5mPerMillion: rate.cacheWrite5mPerMillion } : {}),
    ...(typeof rate.cacheWrite1hPerMillion === "number" ? { cacheWrite1hPerMillion: rate.cacheWrite1hPerMillion } : {}),
  };
}

function validRateNumber(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 10_000 ? value : undefined;
}

function validOptionalRateNumber(value: unknown): number | null | undefined {
  if (value === undefined || value === null) return null;
  return validRateNumber(value);
}

/**
 * Parse a model cost rate (USD / 1M tokens) from an upstream manifest,
 * OpenAI-compatible `/models` listing, or stored catalog. Accepts either
 * camelCase (`inputPerMillion`, …) or snake_case (`input_per_million`, …),
 * defaulting omitted cache rates to `null`. Returns `undefined` when missing
 * or invalid so malformed upstream pricing never blocks model discovery. A
 * cache-write price by lifetime (`cacheWrite1hPerMillion` or
 * `cache_write_1h_per_million`, and the same for `5m`) that is missing or
 * invalid is left out alone: the other rates still count.
 */
export function parseModelCostRate(value: unknown): ModelCostRate | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const rawInput = record.inputPerMillion !== undefined ? record.inputPerMillion : record.input_per_million;
  const rawOutput = record.outputPerMillion !== undefined ? record.outputPerMillion : record.output_per_million;
  const rawCacheRead = record.cacheReadPerMillion !== undefined ? record.cacheReadPerMillion : record.cache_read_per_million;
  const rawCacheWrite = record.cacheWritePerMillion !== undefined ? record.cacheWritePerMillion : record.cache_write_per_million;
  const inputPerMillion = validRateNumber(rawInput);
  const outputPerMillion = validRateNumber(rawOutput);
  const cacheReadPerMillion = validOptionalRateNumber(rawCacheRead);
  const cacheWritePerMillion = validOptionalRateNumber(rawCacheWrite);
  const cacheWrite5mPerMillion = validRateNumber(record.cacheWrite5mPerMillion ?? record.cache_write_5m_per_million);
  const cacheWrite1hPerMillion = validRateNumber(record.cacheWrite1hPerMillion ?? record.cache_write_1h_per_million);
  if (
    inputPerMillion === undefined ||
    outputPerMillion === undefined ||
    cacheReadPerMillion === undefined ||
    cacheWritePerMillion === undefined
  ) {
    return undefined;
  }
  return {
    inputPerMillion,
    outputPerMillion,
    cacheReadPerMillion,
    cacheWritePerMillion,
    ...cacheWriteLifetimeRates({ cacheWrite5mPerMillion, cacheWrite1hPerMillion }),
  };
}

export function sameModelCostRate(left: ModelCostRate | null | undefined, right: ModelCostRate | null | undefined): boolean {
  if (!left && !right) return true;
  if (!left || !right) return false;
  return (
    left.inputPerMillion === right.inputPerMillion &&
    left.outputPerMillion === right.outputPerMillion &&
    left.cacheReadPerMillion === right.cacheReadPerMillion &&
    left.cacheWritePerMillion === right.cacheWritePerMillion &&
    left.cacheWrite5mPerMillion === right.cacheWrite5mPerMillion &&
    left.cacheWrite1hPerMillion === right.cacheWrite1hPerMillion
  );
}

export const userModelCostOverridesSchema = z.record(z.string().min(1).max(200), modelCostRateSchema);
export type UserModelCostOverrides = z.infer<typeof userModelCostOverridesSchema>;

export const MODEL_PRICE_SOURCES = [
  "router_preset",
  "otti_connect_preset",
  "api_preset",
  "subscription_zero",
  "custom",
  "unpriced",
] as const;

export type ModelPriceSource = (typeof MODEL_PRICE_SOURCES)[number];
export const modelPriceSourceSchema = z.enum(MODEL_PRICE_SOURCES);

export const MODEL_PRICE_SOURCE_LABELS: Record<ModelPriceSource, string> = {
  router_preset: "Router preset",
  otti_connect_preset: "Octomerge Connect",
  api_preset: "API preset",
  subscription_zero: "Subscription ($0)",
  custom: "Custom",
  unpriced: "Unpriced",
};

export const ZERO_COST_RATE: ModelCostRate = {
  inputPerMillion: 0,
  outputPerMillion: 0,
  cacheReadPerMillion: 0,
  cacheWritePerMillion: 0,
};

type PricingRule = {
  match: RegExp;
  rate: ModelCostRate;
};

/**
 * Built-in API-equivalent pricing rules (USD / 1M tokens), evaluated in order
 * against normalized model IDs (lowercased, with provider/region prefixes
 * stripped).
 */
const PRICING_RULES: readonly PricingRule[] = [
  // --- Anthropic Claude 5.x & 4.5+ / Claude Code aliases ---
  // Anthropic's list prices. A cache write costs 1.25 times the input price when it is kept for five minutes and twice
  // the input price when it is kept for an hour. `cacheWritePerMillion` prices the writes whose lifetime isn't
  // reported: at the one-hour price from Claude 5 on, and for Claude Code's Opus and Sonnet (Anthropic API key
  // connections write their prompt cache with a one-hour TTL, and so does Claude Code within a Claude plan's included
  // usage), and at the five-minute price for earlier models and Claude Code's Haiku. The other price beside it is for
  // writes reported with that lifetime. Claude Code's `opus` and `sonnet` aliases run Claude Opus and Sonnet 5.5 or
  // 5.6, which cost the same.
  { match: /^claude-code-opus(?:$|-)/, rate: { inputPerMillion: 4.0, outputPerMillion: 20.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: 8.0, cacheWrite5mPerMillion: 5.0 } },
  { match: /^claude-code-sonnet(?:$|-)/, rate: { inputPerMillion: 2.0, outputPerMillion: 10.0, cacheReadPerMillion: 0.1, cacheWritePerMillion: 4.0, cacheWrite5mPerMillion: 2.5 } },
  { match: /^claude-code-haiku(?:$|-)/, rate: { inputPerMillion: 1.0, outputPerMillion: 5.0, cacheReadPerMillion: 0.1, cacheWritePerMillion: 1.25, cacheWrite1hPerMillion: 2.0 } },
  { match: /^claude-fable-5[-.]2(?:$|[.-])/, rate: { inputPerMillion: 8.0, outputPerMillion: 40.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: 16.0, cacheWrite5mPerMillion: 10.0 } },
  { match: /^claude-fable-5[-.]1(?:$|[.-])/, rate: { inputPerMillion: 10.0, outputPerMillion: 50.0, cacheReadPerMillion: 0.25, cacheWritePerMillion: 20.0, cacheWrite5mPerMillion: 12.5 } },
  { match: /^claude-fable(?:-5)?(?:$|[.-])/, rate: { inputPerMillion: 10.0, outputPerMillion: 50.0, cacheReadPerMillion: 1.0, cacheWritePerMillion: 20.0, cacheWrite5mPerMillion: 12.5 } },
  { match: /^claude-opus-5[-.][56](?:$|[.-])/, rate: { inputPerMillion: 4.0, outputPerMillion: 20.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: 8.0, cacheWrite5mPerMillion: 5.0 } },
  { match: /^claude-opus-5(?:$|[.-])/, rate: { inputPerMillion: 5.0, outputPerMillion: 25.0, cacheReadPerMillion: 0.5, cacheWritePerMillion: 10.0, cacheWrite5mPerMillion: 6.25 } },
  { match: /^claude-opus-4[-.](?:5|6|7|8|9)(?:$|[.-])/, rate: { inputPerMillion: 5.0, outputPerMillion: 25.0, cacheReadPerMillion: 0.5, cacheWritePerMillion: 6.25, cacheWrite1hPerMillion: 10.0 } },
  { match: /^claude-(?:4-)?opus(?:-4)?(?:$|[.-])/, rate: { inputPerMillion: 15.0, outputPerMillion: 75.0, cacheReadPerMillion: 1.5, cacheWritePerMillion: 18.75, cacheWrite1hPerMillion: 30.0 } },
  { match: /^claude-sonnet-5[-.][56](?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 10.0, cacheReadPerMillion: 0.1, cacheWritePerMillion: 4.0, cacheWrite5mPerMillion: 2.5 } },
  { match: /^claude-sonnet-5(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 10.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: 4.0, cacheWrite5mPerMillion: 2.5 } },
  { match: /^claude-sonnet-4(?:$|[.-])/, rate: { inputPerMillion: 3.0, outputPerMillion: 15.0, cacheReadPerMillion: 0.3, cacheWritePerMillion: 3.75, cacheWrite1hPerMillion: 6.0 } },
  { match: /^claude-3[-.](?:5|7)-sonnet(?:$|[.-])/, rate: { inputPerMillion: 3.0, outputPerMillion: 15.0, cacheReadPerMillion: 0.3, cacheWritePerMillion: 3.75, cacheWrite1hPerMillion: 6.0 } },
  // Claude Haiku 5.5 at its price for prompts of up to 100,000 tokens; a longer prompt costs five times as much.
  { match: /^claude-haiku-5[-.]5(?:$|[.-])/, rate: { inputPerMillion: 0.1, outputPerMillion: 0.5, cacheReadPerMillion: 0.01, cacheWritePerMillion: 0.2, cacheWrite5mPerMillion: 0.125 } },
  { match: /^claude-haiku-4(?:$|[.-])/, rate: { inputPerMillion: 1.0, outputPerMillion: 5.0, cacheReadPerMillion: 0.1, cacheWritePerMillion: 1.25, cacheWrite1hPerMillion: 2.0 } },
  { match: /^claude-3[-.]5-haiku(?:$|[.-])/, rate: { inputPerMillion: 0.8, outputPerMillion: 4.0, cacheReadPerMillion: 0.08, cacheWritePerMillion: 1.0, cacheWrite1hPerMillion: 1.6 } },
  { match: /^claude-3-haiku(?:$|[.-])/, rate: { inputPerMillion: 0.25, outputPerMillion: 1.25, cacheReadPerMillion: 0.03, cacheWritePerMillion: 0.3, cacheWrite1hPerMillion: 0.5 } },
  { match: /^claude-3-opus(?:$|[.-])/, rate: { inputPerMillion: 15.0, outputPerMillion: 75.0, cacheReadPerMillion: 1.5, cacheWritePerMillion: 18.75, cacheWrite1hPerMillion: 30.0 } },

  // --- OpenAI GPT-6 / Codex / GPT-5 / GPT-4 / o-series ---
  // GPT-6.3 Astra, GPT-6.2 Sol, GPT-6 Sol and GPT-6 Luna at OpenAI's Standard list price for prompts of up to 272,000 input tokens.
  { match: /^gpt-6(?:[.-]\d+)?-astra(?:$|[.-])/, rate: { inputPerMillion: 8.0, outputPerMillion: 40.0, cacheReadPerMillion: 0.4, cacheWritePerMillion: 10.0 } },
  { match: /^gpt-6-sol(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 10.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: 2.5 } },
  { match: /^gpt-6(?:[.-]\d+)?-sol(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 10.0, cacheReadPerMillion: 0.1, cacheWritePerMillion: 2.5 } },
  { match: /^gpt-6(?:[.-]\d+)?-luna(?:$|[.-])/, rate: { inputPerMillion: 0.1, outputPerMillion: 0.5, cacheReadPerMillion: 0.01, cacheWritePerMillion: 0.125 } },
  { match: /^gpt-6(?:$|[.-])/, rate: { inputPerMillion: 2.5, outputPerMillion: 15.0, cacheReadPerMillion: 0.25, cacheWritePerMillion: null } },
  { match: /^gpt-5(?:[.-]\d+)?-nano(?:$|[.-])/, rate: { inputPerMillion: 0.05, outputPerMillion: 0.4, cacheReadPerMillion: 0.005, cacheWritePerMillion: null } },
  { match: /^gpt-5(?:[.-]\d+)?-mini(?:$|[.-])/, rate: { inputPerMillion: 0.25, outputPerMillion: 2.0, cacheReadPerMillion: 0.025, cacheWritePerMillion: null } },
  { match: /^gpt-5(?:[.-]\d+)?-pro(?:$|[.-])/, rate: { inputPerMillion: 15.0, outputPerMillion: 120.0, cacheReadPerMillion: null, cacheWritePerMillion: null } },
  { match: /^gpt-5[-.](?:2|3|4|5)(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 12.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: null } },
  { match: /^gpt-5(?:$|[.-])/, rate: { inputPerMillion: 1.25, outputPerMillion: 10.0, cacheReadPerMillion: 0.125, cacheWritePerMillion: null } },
  { match: /^gpt-4\.1-nano(?:$|[.-])/, rate: { inputPerMillion: 0.1, outputPerMillion: 0.4, cacheReadPerMillion: 0.025, cacheWritePerMillion: null } },
  { match: /^gpt-4\.1-mini(?:$|[.-])/, rate: { inputPerMillion: 0.4, outputPerMillion: 1.6, cacheReadPerMillion: 0.1, cacheWritePerMillion: null } },
  { match: /^gpt-4\.1(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 8.0, cacheReadPerMillion: 0.5, cacheWritePerMillion: null } },
  { match: /^gpt-4o-mini(?:$|[.-])/, rate: { inputPerMillion: 0.15, outputPerMillion: 0.6, cacheReadPerMillion: 0.075, cacheWritePerMillion: null } },
  { match: /^gpt-4o(?:$|[.-])/, rate: { inputPerMillion: 2.5, outputPerMillion: 10.0, cacheReadPerMillion: 1.25, cacheWritePerMillion: null } },
  { match: /^o4-mini(?:$|[.-])/, rate: { inputPerMillion: 1.1, outputPerMillion: 4.4, cacheReadPerMillion: 0.275, cacheWritePerMillion: null } },
  { match: /^o3-pro(?:$|[.-])/, rate: { inputPerMillion: 20.0, outputPerMillion: 80.0, cacheReadPerMillion: null, cacheWritePerMillion: null } },
  { match: /^o3-mini(?:$|[.-])/, rate: { inputPerMillion: 1.1, outputPerMillion: 4.4, cacheReadPerMillion: 0.275, cacheWritePerMillion: null } },
  { match: /^o3(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 8.0, cacheReadPerMillion: 0.5, cacheWritePerMillion: null } },
  { match: /^o1-mini(?:$|[.-])/, rate: { inputPerMillion: 1.1, outputPerMillion: 4.4, cacheReadPerMillion: 0.55, cacheWritePerMillion: null } },
  { match: /^o1(?:$|[.-])/, rate: { inputPerMillion: 15.0, outputPerMillion: 60.0, cacheReadPerMillion: 7.5, cacheWritePerMillion: null } },

  // --- Google Gemini / Antigravity ---
  { match: /^gemini-4(?:\.\d+)?-carbon(?:$|[.-])/, rate: { inputPerMillion: 0.5, outputPerMillion: 3.0, cacheReadPerMillion: 0.05, cacheWritePerMillion: null } },
  { match: /^gemini-4(?:\.\d+)?-neon(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 12.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: null } },
  { match: /^gemini-4(?:$|[.-])/, rate: { inputPerMillion: 2.0, outputPerMillion: 12.0, cacheReadPerMillion: 0.2, cacheWritePerMillion: null } },
  { match: /^gemini-(?:2\.5|3(?:\.\d+)?)-flash-lite(?:$|[.-])/, rate: { inputPerMillion: 0.1, outputPerMillion: 0.4, cacheReadPerMillion: 0.025, cacheWritePerMillion: null } },
  { match: /^gemini-(?:2\.5|3(?:\.\d+)?)-flash(?:$|[.-])/, rate: { inputPerMillion: 0.3, outputPerMillion: 2.5, cacheReadPerMillion: 0.03, cacheWritePerMillion: null } },
  { match: /^gemini-(?:2\.5|3(?:\.\d+)?)-pro(?:$|[.-])/, rate: { inputPerMillion: 1.25, outputPerMillion: 10.0, cacheReadPerMillion: 0.125, cacheWritePerMillion: null } },
  { match: /^gemini-2\.0-flash(?:$|[.-])/, rate: { inputPerMillion: 0.1, outputPerMillion: 0.4, cacheReadPerMillion: 0.025, cacheWritePerMillion: null } },
];

/** Strip Bedrock cross-region / vendor namespace prefixes and Octomerge Connect wrappers to match canonical model IDs. */
function normalizeModelIdCandidates(modelId: string, requestModelId?: string | null): string[] {
  const rawList = [modelId, requestModelId].filter((value): value is string => typeof value === "string" && value.trim().length > 0);
  const out: string[] = [];
  const push = (candidate: string) => {
    const clean = candidate.trim().toLowerCase();
    if (clean && !out.includes(clean)) out.push(clean);
  };
  for (const raw of rawList) {
    const lower = raw.trim().toLowerCase();
    push(lower);
    // Strip path namespaces like `anthropic/claude-sonnet-4-5` or `openai/gpt-5`
    const afterSlash = lower.includes("/") ? lower.slice(lower.lastIndexOf("/") + 1) : lower;
    push(afterSlash);
    // Strip Bedrock region + vendor prefix (`us.anthropic.claude-...-v1:0`)
    const bedrockStripped = afterSlash
      .replace(/^(?:us|eu|ap|global|apac)\./, "")
      .replace(/^(?:anthropic|openai|google|amazon|meta)\./, "")
      .replace(/-v\d+:\d+$/, "");
    push(bedrockStripped);
    // Strip Octomerge Connect agent prefixes (`codex-`, `antigravity-`) while keeping `claude-code-*` first
    if (bedrockStripped.startsWith("codex-")) push(bedrockStripped.slice("codex-".length));
    if (bedrockStripped.startsWith("antigravity-")) push(bedrockStripped.slice("antigravity-".length));
  }
  return out;
}

function presetSourceFor(
  modelId: string,
  connectionKind?: ModelUsageConnectionKind | null,
): "router_preset" | "otti_connect_preset" | "api_preset" {
  return connectionKind === "open_llm_router"
    ? "router_preset"
    : connectionKind === "your_agents" ||
        modelId.startsWith("claude-code-") ||
        modelId.startsWith("codex-") ||
        modelId.startsWith("antigravity-")
      ? "otti_connect_preset"
      : "api_preset";
}

/** Look up the API-equivalent preset rate for a model (preferring a catalog-imported preset over built-in regex rules). */
export function lookupPresetRate(input: {
  modelId: string;
  requestModelId?: string | null;
  connectionKind?: ModelUsageConnectionKind | null;
  catalogPricing?: ModelCostRate | null;
}): { rate: ModelCostRate; source: "router_preset" | "otti_connect_preset" | "api_preset" } | null {
  if (input.catalogPricing) {
    return {
      rate: { ...input.catalogPricing },
      source: presetSourceFor(input.modelId, input.connectionKind),
    };
  }
  const candidates = normalizeModelIdCandidates(input.modelId, input.requestModelId);
  for (const candidate of candidates) {
    for (const rule of PRICING_RULES) {
      if (rule.match.test(candidate)) {
        return { rate: { ...rule.rate }, source: presetSourceFor(input.modelId, input.connectionKind) };
      }
    }
  }
  return null;
}

export type ResolvedModelPrice = {
  rate: ModelCostRate | null;
  source: ModelPriceSource;
  presetRate: ModelCostRate | null;
  presetSource: "router_preset" | "otti_connect_preset" | "api_preset" | null;
  customRate: ModelCostRate | null;
};

export type UserModelCostPreferences = {
  zeroSubscriptionCosts: boolean;
  overrides: UserModelCostOverrides;
};

export const DEFAULT_USER_MODEL_COST_PREFERENCES: UserModelCostPreferences = {
  zeroSubscriptionCosts: false,
  overrides: {},
};

/**
 * Resolve the effective rate for a model given user overrides, subscription-$0
 * mode, and built-in presets.
 *
 * Precedence:
 * 1. Explicit per-model custom override (`overrides[modelId]`)
 * 2. Subscription $0 mode (`zeroSubscriptionCosts` on `open_llm_router` / `your_agents`)
 * 3. Imported catalog preset (`catalogPricing`, e.g. from Open LLM Router `/v1/app`, `/models`, or Admin API)
 * 4. Built-in static preset (Open LLM Router, Octomerge Connect, or direct API list price)
 * 5. Unpriced (`rate: null`, `source: "unpriced"`)
 */
export function resolveModelPrice(
  input: {
    modelId: string;
    requestModelId?: string | null;
    connectionKind?: ModelUsageConnectionKind | null;
    catalogPricing?: ModelCostRate | null;
  },
  preferences: UserModelCostPreferences = DEFAULT_USER_MODEL_COST_PREFERENCES,
): ResolvedModelPrice {
  const preset = lookupPresetRate(input);
  const customRate = preferences.overrides[input.modelId] ?? null;

  if (customRate) {
    return {
      rate: customRate,
      source: "custom",
      presetRate: preset?.rate ?? null,
      presetSource: preset?.source ?? null,
      customRate,
    };
  }

  if (preferences.zeroSubscriptionCosts && input.connectionKind && isSubscriptionConnectionKind(input.connectionKind)) {
    return {
      rate: ZERO_COST_RATE,
      source: "subscription_zero",
      presetRate: preset?.rate ?? null,
      presetSource: preset?.source ?? null,
      customRate: null,
    };
  }

  if (preset) {
    return {
      rate: preset.rate,
      source: preset.source,
      presetRate: preset.rate,
      presetSource: preset.source,
      customRate: null,
    };
  }

  return {
    rate: null,
    source: "unpriced",
    presetRate: null,
    presetSource: null,
    customRate: null,
  };
}

/**
 * The speeds whose requests cost a multiple of the model's rate, on its input, cached input, cache writes and output
 * alike, whether the rate is a preset or the person's own. OpenAI's list price for Fast, the speed Codex offers as its
 * Fast mode, is twice Standard for every GPT-6 model (its API price list, 27 December 2026). OpenAI's Daybreak has no
 * price of its own: a request costs the same with it.
 */
const SPEED_PRICE_MULTIPLIERS = { fast: 2 } as const;
export type BilledSpeed = keyof typeof SPEED_PRICE_MULTIPLIERS;

/** The speed a recorded value names when it has a price of its own; null for Standard speed, and for one that isn't known. */
export function billedSpeedOf(value: unknown): BilledSpeed | null {
  return typeof value === "string" && Object.hasOwn(SPEED_PRICE_MULTIPLIERS, value) ? (value as BilledSpeed) : null;
}

/** How many times its Standard price a request costs at a speed. */
export function speedPriceMultiplier(speed: BilledSpeed | null): number {
  return speed ? SPEED_PRICE_MULTIPLIERS[speed] : 1;
}

/** A model's rate for its requests at a speed. */
export function rateAtSpeed<Rate extends ModelCostRate | null>(rate: Rate, speed: BilledSpeed | null): Rate {
  if (!rate || !speed) return rate;
  const multiplier = speedPriceMultiplier(speed);
  return Object.fromEntries(Object.entries(rate).map(([name, price]) => [name, typeof price === "number" ? price * multiplier : price])) as Rate;
}

export type RawStepTokens = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens?: number | null;
  cacheWriteTokens?: number | null;
  cacheWrite5mTokens?: number | null;
  cacheWrite1hTokens?: number | null;
};

export type StepTokenBreakdown = {
  uncachedInputTokens: number;
  cacheReadTokens: number;
  /** Every cache write, whatever its lifetime. */
  cacheWriteTokens: number;
  /** Those the provider reported as kept for five minutes and for one hour: parts of `cacheWriteTokens`. */
  cacheWrite5mTokens: number;
  cacheWrite1hTokens: number;
  totalInputTokens: number;
  outputTokens: number;
  processedTokens: number;
};

/**
 * The cache writes of `cacheWriteTokens` whose lifetime the provider reported, whole and not negative: none when they
 * add up to more than all writes, since such a split can't be right.
 */
export function cacheWriteLifetimes(
  cacheWriteTokens: number,
  reported: { cacheWrite5mTokens?: unknown; cacheWrite1hTokens?: unknown },
): { cacheWrite5mTokens?: number; cacheWrite1hTokens?: number } {
  const count = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined);
  const cacheWrite5mTokens = count(reported.cacheWrite5mTokens);
  const cacheWrite1hTokens = count(reported.cacheWrite1hTokens);
  if ((cacheWrite5mTokens ?? 0) + (cacheWrite1hTokens ?? 0) > cacheWriteTokens) return {};
  return {
    ...(cacheWrite5mTokens !== undefined ? { cacheWrite5mTokens } : {}),
    ...(cacheWrite1hTokens !== undefined ? { cacheWrite1hTokens } : {}),
  };
}

/**
 * Decompose provider-reported step token counts into non-overlapping buckets.
 * As the server records them, `inputTokens` already includes
 * `cacheReadTokens` and `cacheWriteTokens`. Clamps safely to 0 so anomalous
 * upstream counts never yield negative uncached input.
 */
export function decomposeStepTokens(raw: RawStepTokens): StepTokenBreakdown {
  const reportedInput = Math.max(0, Number.isFinite(raw.inputTokens) ? raw.inputTokens : 0);
  const outputTokens = Math.max(0, Number.isFinite(raw.outputTokens) ? raw.outputTokens : 0);
  const cacheReadTokens = Math.max(0, raw.cacheReadTokens != null && Number.isFinite(raw.cacheReadTokens) ? raw.cacheReadTokens : 0);
  const cacheWriteTokens = Math.max(0, raw.cacheWriteTokens != null && Number.isFinite(raw.cacheWriteTokens) ? raw.cacheWriteTokens : 0);
  const uncachedInputTokens = Math.max(0, reportedInput - cacheReadTokens - cacheWriteTokens);
  const totalInputTokens = uncachedInputTokens + cacheReadTokens + cacheWriteTokens;
  const processedTokens = totalInputTokens + outputTokens;
  const { cacheWrite5mTokens = 0, cacheWrite1hTokens = 0 } = cacheWriteLifetimes(cacheWriteTokens, raw);
  return {
    uncachedInputTokens,
    cacheReadTokens,
    cacheWriteTokens,
    cacheWrite5mTokens,
    cacheWrite1hTokens,
    totalInputTokens,
    outputTokens,
    processedTokens,
  };
}

export type StepCostBreakdown = {
  priced: boolean;
  uncachedInputUsd: number;
  cacheReadUsd: number;
  cacheWriteUsd: number;
  outputUsd: number;
  totalUsd: number;
  cacheSavingsUsd: number;
};

export function calculateStepCost(tokens: StepTokenBreakdown, rate: ModelCostRate | null): StepCostBreakdown {
  if (!rate) {
    return {
      priced: false,
      uncachedInputUsd: 0,
      cacheReadUsd: 0,
      cacheWriteUsd: 0,
      outputUsd: 0,
      totalUsd: 0,
      cacheSavingsUsd: 0,
    };
  }
  const cacheReadRate = rate.cacheReadPerMillion ?? rate.inputPerMillion;
  const cacheWriteRate = rate.cacheWritePerMillion ?? rate.inputPerMillion;
  const uncachedInputUsd = (tokens.uncachedInputTokens * rate.inputPerMillion) / 1_000_000;
  const cacheReadUsd = (tokens.cacheReadTokens * cacheReadRate) / 1_000_000;
  const unreportedLifetimeTokens = tokens.cacheWriteTokens - tokens.cacheWrite5mTokens - tokens.cacheWrite1hTokens;
  const cacheWriteUsd =
    (unreportedLifetimeTokens * cacheWriteRate +
      tokens.cacheWrite5mTokens * (rate.cacheWrite5mPerMillion ?? cacheWriteRate) +
      tokens.cacheWrite1hTokens * (rate.cacheWrite1hPerMillion ?? cacheWriteRate)) /
    1_000_000;
  const outputUsd = (tokens.outputTokens * rate.outputPerMillion) / 1_000_000;
  const totalUsd = uncachedInputUsd + cacheReadUsd + cacheWriteUsd + outputUsd;
  const cacheSavingsUsd = (tokens.cacheReadTokens * Math.max(0, rate.inputPerMillion - cacheReadRate)) / 1_000_000;
  return {
    priced: true,
    uncachedInputUsd,
    cacheReadUsd,
    cacheWriteUsd,
    outputUsd,
    totalUsd,
    cacheSavingsUsd,
  };
}

export function sanitizeUserModelCostOverrides(value: unknown): UserModelCostOverrides {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: UserModelCostOverrides = {};
  for (const [key, raw] of Object.entries(value as Record<string, unknown>)) {
    const modelId = key.trim();
    if (!modelId || modelId.length > 200) continue;
    const parsed = modelCostRateSchema.safeParse(raw);
    if (parsed.success) {
      result[modelId] = parsed.data;
    }
  }
  return result;
}

/** Compact "$5 / $25" summary for inline rate chips. */
export function formatCompactRateSummary(rate: ModelCostRate): string {
  const fmt = (value: number) => {
    if (value === 0) return "$0";
    if (value < 0.01) return `$${value.toFixed(4).replace(/0+$/, "").replace(/\.$/, "")}`;
    if (Number.isInteger(value)) return `$${value}`;
    const fixed = value.toFixed(2).replace(/0$/, "");
    return `$${fixed}`;
  };
  return `${fmt(rate.inputPerMillion)} / ${fmt(rate.outputPerMillion)}`;
}
