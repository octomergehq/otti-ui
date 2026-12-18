/**
 * Which company makes a model, guessed from its names, for the mark the web
 * app shows next to a model's name (`ModelMakerMark`). The maker is the
 * company behind the model, not the connection that serves it: Open LLM
 * Router, an OpenAI-compatible endpoint (LiteLLM, vLLM, Ollama,
 * OpenRouter) or Bedrock can serve any maker's models.
 *
 * Best effort, by name: a model's display name, then its ID, then its
 * connection's name, each read case-insensitively for the words below; the
 * first of them that names a maker decides. An Anthropic or OpenAI API key's
 * connection serves only that company's models, so its kind decides for all
 * of them. Nothing named: no maker, and no mark.
 *
 * The server guesses it too, where the reader of a shared session has no
 * connection to read the name of (`getTeamSessionModel`): it sends the
 * maker with the model's name, never the connection's name.
 */
import { z } from "zod";
import type { AiProviderType } from "./model-selection";

/** The makers, in the order a connection's row shows their marks. Alibaba makes Qwen, Moonshot AI Kimi and Zhipu AI GLM. */
export const MODEL_MAKERS = ["anthropic", "openai", "alibaba", "deepseek", "moonshot", "zhipu", "mistral", "meta", "google"] as const;
export type ModelMaker = (typeof MODEL_MAKERS)[number];
export const modelMakerSchema = z.enum(MODEL_MAKERS);

/** How the makers read in labels and titles. */
export const MODEL_MAKER_NAMES: Record<ModelMaker, string> = {
  anthropic: "Anthropic",
  openai: "OpenAI",
  alibaba: "Alibaba",
  deepseek: "DeepSeek",
  moonshot: "Moonshot AI",
  zhipu: "Zhipu AI",
  mistral: "Mistral AI",
  meta: "Meta",
  google: "Google",
};

/**
 * The words that name each maker's models, or the maker where its name names
 * nothing else. Each is matched as a word of its own: no letter may come
 * right before or after it, though a digit may (`gpt5`, `claude3`, `qwen3`,
 * `gemma3`), so `sol` is not read in `console`, `opus` in `octopus` nor
 * `llama` in `ollama`. A word is a regular expression:
 *
 * - `o\d+` is OpenAI's o-series (`o1`, `o3-mini`, `o4-mini`).
 * - `openai` doesn't count in "OpenAI-compatible", a kind of connection that
 *   serves any maker's models. Nor does `llama` in llama.cpp, llama-server,
 *   llama-swap or LlamaIndex, which serve or use any maker's models.
 * - `[a-z]*gemma` takes Google's Gemma variants too (CodeGemma, PaliGemma,
 *   MedGemma), and `glm` is Zhipu's only as a word (`glm-4.6`, `GLM 4.5`).
 * - `z[-.]?ai` is Z.ai, Zhipu's name for its GLM platform (`z-ai/glm-4.6`).
 *
 * Not words: `meta`, too common a word, and the clouds that serve every
 * maker's models (Google Cloud, Alibaba Cloud), so a connection named after
 * its cloud doesn't mark all of them. Meta's and Google's models name
 * themselves (`meta-llama/…`, `google/gemma-…`).
 */
export const MODEL_MAKER_WORDS: Record<ModelMaker, readonly string[]> = {
  anthropic: ["anthropic", "claude", "opus", "sonnet", "haiku", "fable"],
  openai: ["openai(?![- ]?compatible)", "chatgpt", "gpt", "codex", "o\\d+", "sol", "astra", "terra"],
  alibaba: ["qwen", "qwq", "qvq", "tongyi"],
  deepseek: ["deepseek"],
  moonshot: ["moonshot(?:ai)?", "kimi"],
  zhipu: ["zhipu(?:ai)?", "z[-.]?ai", "glm", "chatglm"],
  mistral: ["mistral(?:ai)?", "mixtral", "codestral", "devstral", "magistral", "ministral", "mathstral", "pixtral", "voxtral"],
  meta: ["llama(?![-_. ]?(?:cpp|server|swap|index))", "codellama"],
  google: ["gemini", "[a-z]*gemma", "antigravity"],
};

/** The connection kinds that serve one maker's models only. */
const KIND_MAKERS: Partial<Record<AiProviderType, ModelMaker>> = { anthropic_api_key: "anthropic", openai_api_key: "openai" };

const MAKER_PATTERNS = (Object.entries(MODEL_MAKER_WORDS) as [ModelMaker, readonly string[]][]).map(([maker, words]) => ({
  maker,
  pattern: new RegExp(`(?:^|[^a-z])(?:${words.join("|")})(?![a-z])`),
}));

/** The maker a name names; when it names more than one, the one it names first (`deepseek-r1-distill-llama-70b`). */
function makerNamedBy(name: string): ModelMaker | null {
  const text = name.toLowerCase();
  let found: { maker: ModelMaker; index: number } | null = null;
  for (const { maker, pattern } of MAKER_PATTERNS) {
    const match = pattern.exec(text);
    if (match && (!found || match.index < found.index)) found = { maker, index: match.index };
  }
  return found?.maker ?? null;
}

/** What a model's maker is guessed from: whatever of it a surface knows. */
export type ModelMakerHints = {
  displayName?: string | null;
  modelId?: string | null;
  connectionName?: string | null;
  connectionKind?: AiProviderType | null;
};

/** The model's maker, or null when its names name none (see above). */
export function modelMakerOf({ displayName, modelId, connectionName, connectionKind }: ModelMakerHints): ModelMaker | null {
  const byKind = connectionKind ? KIND_MAKERS[connectionKind] : undefined;
  if (byKind) return byKind;
  for (const name of [displayName, modelId, connectionName]) {
    const maker = name ? makerNamedBy(name) : null;
    if (maker) return maker;
  }
  return null;
}
