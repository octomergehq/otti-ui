import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Plus, Trash2 } from "lucide-react";
import type { ModelCatalog } from "../../../shared/model-catalog";
import type { AiProviderType } from "../../../shared/model-selection";

export type HeaderEntry = {
  id: string;
  key: string;
  value: string;
};

export function createHeaderEntry(key = "", value = ""): HeaderEntry {
  return {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
    key,
    value,
  };
}

export function headersToEntries(headers?: Record<string, string>): HeaderEntry[] {
  const pairs = Object.entries(headers ?? {});
  if (pairs.length === 0) {
    return [createHeaderEntry()];
  }
  return pairs.map(([key, value]) => createHeaderEntry(key, value));
}

export function headerEntriesToObject(entries: HeaderEntry[]): { headers?: Record<string, string>; error?: string } {
  const result: Record<string, string> = {};

  for (const entry of entries) {
    const key = entry.key.trim();
    if (!key) continue;
    if (key in result) {
      return { error: `Duplicate header key '${key}'` };
    }
    result[key] = entry.value;
  }

  return {
    headers: Object.keys(result).length > 0 ? result : undefined,
  };
}

export function HeadersEditor({ entries, onChange }: { entries: HeaderEntry[]; onChange: (next: HeaderEntry[]) => void }) {
  const safeEntries = entries.length > 0 ? entries : [createHeaderEntry()];
  return (
    <div className="min-w-0 space-y-2 rounded-md border bg-background/40 p-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Label className="text-xs">Headers</Label>
        <Button type="button" variant="ghost" size="sm" className="h-7" onClick={() => onChange([...safeEntries, createHeaderEntry()])}>
          <Plus className="mr-1 h-3 w-3" />
          Add Header
        </Button>
      </div>
      {safeEntries.map((entry, index) => (
        <div key={entry.id} className="grid min-w-0 grid-cols-[minmax(0,1fr)_auto] gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
          <Input
            className="col-span-2 min-w-0 sm:col-span-1"
            placeholder="Header name"
            value={entry.key}
            onChange={(event) =>
              onChange(
                safeEntries.map((current, i) =>
                  i === index
                    ? {
                        ...current,
                        key: event.target.value,
                      }
                    : current,
                ),
              )
            }
          />
          <Input
            className="min-w-0"
            placeholder="Header value"
            value={entry.value}
            onChange={(event) =>
              onChange(
                safeEntries.map((current, i) =>
                  i === index
                    ? {
                        ...current,
                        value: event.target.value,
                      }
                    : current,
                ),
              )
            }
          />
          <Button
            type="button"
            size="icon"
            variant="ghost"
            className="h-9 w-9 text-destructive hover:text-destructive"
            aria-label={`Remove header ${index + 1}`}
            onClick={() => {
              const next = safeEntries.filter((_, i) => i !== index);
              onChange(next.length > 0 ? next : [createHeaderEntry()]);
            }}
          >
            <Trash2 className="h-4 w-4" />
          </Button>
        </div>
      ))}
    </div>
  );
}

const CLAUDE_OPUS = "Complex coding, long agentic tasks and careful review.";
const CLAUDE_SONNET = "Fast and capable: everyday coding and most agent work.";
const CLAUDE_HAIKU = "The fastest and cheapest: quick, simple tasks and short lookups.";
const GPT_ASTRA = "Complex coding and reasoning, and long agentic tasks.";
const GPT_SOL = "Everyday coding and most agent work.";
const GPT_LUNA = "The cheapest: quick, simple tasks and short lookups.";

/**
 * The models a new connection starts with, each by its own ID with
 * the efforts it accepts and its default effort. The user edits, removes or
 * adds models before creating the connection. An Anthropic connection starts
 * with Anthropic's current Opus, Sonnet and Haiku, each with the context
 * window, output limit, efforts and default effort Anthropic gives it: these
 * models think adaptively at every effort, so a large output limit leaves
 * room for thinking at the higher ones. An OpenAI connection starts with the
 * three models OpenAI recommends, in the same way but for the context window:
 * they have 1,050,000 tokens, and a request with more than 272,000 input tokens
 * costs twice as much, so a chat is compacted before it gets there. An
 * OpenAI-compatible endpoint starts empty: its models come from Load models or
 * are added by hand.
 * Bedrock uses the US geo inference profiles; another region's profiles start
 * with its own prefix (`eu.`, `apac.`) or `global.`.
 */
export function defaultCatalog(kind: AiProviderType): ModelCatalog {
  switch (kind) {
    case "anthropic_api_key":
      return {
        models: [
          { modelId: "claude-opus-5-6", displayName: "Claude Opus 5.6", description: CLAUDE_OPUS, efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 1_000_000, maxOutputTokens: 128_000 },
          { modelId: "claude-sonnet-5-6", displayName: "Claude Sonnet 5.6", description: CLAUDE_SONNET, efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 1_000_000, maxOutputTokens: 128_000 },
          { modelId: "claude-haiku-5-5", displayName: "Claude Haiku 5.5", description: CLAUDE_HAIKU, efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 1_000_000, maxOutputTokens: 128_000 },
        ],
      };
    case "openai_api_key":
      return {
        models: [
          { modelId: "gpt-6.3-astra", displayName: "GPT-6.3 Astra", description: GPT_ASTRA, efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 272_000, maxOutputTokens: 128_000 },
          { modelId: "gpt-6.2-sol", displayName: "GPT-6.2 Sol", description: GPT_SOL, efforts: ["low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 272_000, maxOutputTokens: 128_000 },
          { modelId: "gpt-6-luna", displayName: "GPT-6 Luna", description: GPT_LUNA, efforts: ["none", "low", "medium", "high", "xhigh", "max"], defaultEffort: "medium", contextWindow: 272_000, maxOutputTokens: 128_000 },
        ],
      };
    case "bedrock":
      return {
        models: [
          { modelId: "us.anthropic.claude-opus-4-6-v1", displayName: "Claude Opus 4.6", description: CLAUDE_OPUS, efforts: ["low", "medium", "high", "max"], defaultEffort: "high", contextWindow: 200_000 },
          { modelId: "us.anthropic.claude-sonnet-4-6", displayName: "Claude Sonnet 4.6", description: CLAUDE_SONNET, efforts: ["low", "medium", "high", "max"], defaultEffort: "high", contextWindow: 200_000 },
          { modelId: "us.anthropic.claude-haiku-4-5-20251001-v1:0", displayName: "Claude Haiku 4.5", description: CLAUDE_HAIKU, efforts: [], contextWindow: 200_000 },
        ],
      };
    case "openai_compatible":
      return { models: [] };
  }
}
