// The illustrative models the landing page's composer and `otti get models` show: only what app.js uses. Names,
// versions and efforts are illustrative.

/** How efforts read in sentences and menus; machine contexts (IDs, CLI, API) use the effort values. */
export const EFFORT_LABELS = { minimal: "Minimal", low: "Low", medium: "Medium", high: "High", xhigh: "XHigh", max: "Max" };

/**
 * The models, by the IDs r5d and its agents use. `efforts` lists what the model accepts (empty: the model takes no
 * effort parameter); `defaultEffort` is used when a request names none. `mark` is the model's maker's mark in
 * brands.svg (`b-<mark>`), as the web app draws it next to a model's name.
 */
export const MODELS = {
  "claude-opus-5.6": { name: "Claude Opus 5.6", family: "claude", maker: "Anthropic", mark: "claude", efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "high" },
  "claude-sonnet-5.6": { name: "Claude Sonnet 5.6", family: "claude", maker: "Anthropic", mark: "claude", efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium" },
  "gpt-sol-6.1": { name: "GPT Sol 6.1", family: "gpt", maker: "OpenAI", mark: "openai", efforts: ["low", "medium", "high", "xhigh"], defaultEffort: "high" },
  "gpt-astra-6": { name: "GPT Astra 6", family: "gpt", maker: "OpenAI", mark: "openai", efforts: ["minimal", "low", "medium", "high", "xhigh"], defaultEffort: "medium" },
  "qwen3-coder-480b": { name: "Qwen3 Coder 480B", family: "open", maker: "Alibaba", mark: "qwen", efforts: [], defaultEffort: null },
  "gpt-oss-120b": { name: "gpt-oss 120B", family: "open", maker: "OpenAI", mark: "openai", efforts: ["low", "medium", "high"], defaultEffort: "medium" },
};

/** Model families in display order. Models an endpoint reports that MODELS does not know belong to "custom". */
export const MODEL_FAMILIES = [
  { id: "claude", name: "Claude" },
  { id: "gpt", name: "GPT" },
  { id: "open", name: "Open-weight models" },
  { id: "custom", name: "Your endpoints" },
];

/**
 * Display facts for any model ID: a known model from MODELS, a fixed-effort ID such as `claude-opus-5.6-max`
 * (`base` and `fixedEffort` set, no efforts of its own), or an ID only an endpoint knows (family "custom", no efforts).
 */
export function modelInfo(id) {
  if (MODELS[id]) return { id, ...MODELS[id], base: null, fixedEffort: null };
  const fixed = parseFixedEffortId(id);
  if (fixed) {
    const base = MODELS[fixed.base];
    return { id, name: `${base.name} · ${fixed.effort}`, family: base.family, maker: base.maker, mark: base.mark, efforts: [], defaultEffort: null, base: fixed.base, fixedEffort: fixed.effort };
  }
  return { id, name: id, family: "custom", maker: "Your endpoint", efforts: [], defaultEffort: null, base: null, fixedEffort: null };
}

/** The ID a connection publishes for `model` pinned to one effort: `claude-opus-5.6` + `max` → `claude-opus-5.6-max`. */
function fixedEffortId(model, effort) {
  return `${model}-${effort}`;
}

/** { base, effort } when `id` is a known model's fixed-effort ID, otherwise null. */
function parseFixedEffortId(id) {
  for (const [base, model] of Object.entries(MODELS)) {
    for (const effort of model.efforts) if (id === fixedEffortId(base, effort)) return { base, effort };
  }
  return null;
}

/** "low–max" for a model's efforts, "max only" for a fixed-effort ID, "no effort setting" for a model without. */
export function effortSummary(model) {
  if (model.fixedEffort) return `${model.fixedEffort} only`;
  if (!model.efforts?.length) return "no effort setting";
  return model.efforts.length === 1 ? model.efforts[0] : `${model.efforts[0]}–${model.efforts[model.efforts.length - 1]}`;
}
