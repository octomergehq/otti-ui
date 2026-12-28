import { z } from "zod";
import { BRANCH_NAME_MAX_BYTES } from "@ricsam/r5d-api/branch-names";

/**
 * What an agent's model context is made of, as the chat's context panel shows
 * it.
 *
 * The runner assembles each model request's system prompt from the sections
 * below, in this order, and its tools from the core tools plus r5d's MCP
 * tools (`mcp`: `lookup_mcp` and `call_mcp`) or, for an automatic
 * workspace remediation only, the remediation tools. Every section is fixed
 * text: what the conversation is, fixed when it starts or changed by
 * the user's settings and instructions, and how to look up what changes while
 * it runs (workers, its name, the shown plan, claims, team sharing, the
 * environment, the skills) with r5dctl or a tool, as `live`, `environment`
 * and `skills` say. The MCP servers and their tools are looked up with
 * `lookup_mcp`, never listed. So a provider can reuse its prompt cache across
 * requests. Every part is sent: a conversation can't leave one out (a chat's
 * context panel shows its context, it doesn't edit it). Which MCP servers
 * reach a conversation is decided in Settings: a server's switch, its projects
 * and its tools.
 *
 * Each model request records its composition (`ContextComposition`) on its
 * request node: every part with its size, so the panel can show any part's
 * text from the request's stored system prompt and tools. New Chat and the
 * launch dialog show a preview of what a new conversation's first request
 * would hold (`ContextPreview`).
 */

export const CONTEXT_SECTION_IDS = [
  "base",
  "memory",
  "account-instructions",
  "project-instructions",
  "private-instructions",
  "skills",
  "guidance",
  "conversation",
  "live",
  "environment",
] as const;
export type ContextSectionId = (typeof CONTEXT_SECTION_IDS)[number];

export type ContextSectionInfo = {
  label: string;
  /** What the section tells the agent, for the panel. */
  description: string;
};

export const CONTEXT_SECTIONS: Record<ContextSectionId, ContextSectionInfo> = {
  base: { label: "Base prompt", description: "The installation's base instructions for its coding agent." },
  memory: { label: "Chat memory", description: "Where the agent keeps working notes for this chat, and when to use them." },
  "account-instructions": { label: "Account AGENTS.md", description: "Your account instructions." },
  "project-instructions": { label: "Project AGENTS.md", description: "The root AGENTS.md of this chat's project checkout." },
  "private-instructions": { label: "Private AGENTS.md", description: "Your private instructions for this project, kept outside its repository." },
  skills: { label: "Skills", description: "How the agent finds your account and project skills and uses one: it reads a skill's SKILL.md before following it." },
  guidance: {
    label: "Platform guidance",
    description: "How to work here: scope, files, Git, credentials, browser safety, sub-agents, plans and shared resources.",
  },
  conversation: {
    label: "This chat",
    description: "Its project, its parent agent and Git attribution.",
  },
  live: {
    label: "Live state",
    description: "How the agent looks up what changes while it works: workers and remotes, this chat's name, worker, branch, working directory and shown plan, the models it can use and the one it runs on, the MCP servers, another branch's claim on its checkout, and the teams the chat is shared with.",
  },
  environment: { label: "Environment", description: "How the agent looks up the names and descriptions, never the values, of your account and project environment." },
};

/** r5d's MCP tools' entry: `lookup_mcp` and `call_mcp`, a tool group
 * of their own in every conversation but an automatic workspace remediation,
 * whatever servers the user connected. */
export const MCP_TOOLS_ID = "mcp";
export const MCP_TOOLS_INFO: ContextSectionInfo = {
  label: "MCP servers",
  description:
    "The lookup and call tools (lookup_mcp, call_mcp), through which the agent finds your MCP servers' tools and calls them, with the rules for their third-party content. A server's tools are looked up when needed, not sent with every request.",
};

/** The `computer` tool's entry: a tool group of its own, which an account's
 * conversations have once one of its workers ever reached a screen. */
export const COMPUTER_TOOLS_ID = "computer";

/** The system prompt's one entry in a published chat's composition, in place of its sections: it only says that the
 * system prompt isn't shown there. */
export const PUBLISHED_SYSTEM_ID = "system-prompt";

/** The core tools' entry in a composition. */
export const CORE_TOOLS_ID = "tools";
/** The workspace remediation tools' entry: offered only to an automatic
 * workspace remediation. */
export const REMEDIATION_TOOLS_ID = "remediation";
export const MCP_ENTRY_PREFIX = "mcp:";
/** An MCP server's entry: `mcp:<server id>`, which the MCP tools reach. In
 * requests of older releases it is a tool group (in even older ones, a
 * section too). */
const MCP_SERVER_ENTRY = /^mcp:[A-Za-z0-9][A-Za-z0-9_-]{0,127}$/;

export const mcpContextEntryId = (serverId: string) => `${MCP_ENTRY_PREFIX}${serverId}`;
export const isContextSectionId = (id: string): id is ContextSectionId => Object.hasOwn(CONTEXT_SECTIONS, id);
export const isMcpServerContextEntry = (id: string) => MCP_SERVER_ENTRY.test(id);

const Count = z.number().int().nonnegative();
const EntryId = z.string().min(1).max(140);

/**
 * What one model request was made of, recorded on its `model-request` node.
 * Sizes are UTF-16 code units of the exact text: of each section (the system
 * prompt joins them with a blank line), of each tool group's canonical JSON
 * definitions and of the canonical JSON of the messages after the system
 * prompt. `servers` are the MCP servers the request's MCP tools reach,
 * which are not part of the request. A request recorded while chats could
 * turn parts off may have left some out: its sections' text can't be read
 * then (`sectionText`), nor the tools of a group it left out (`groupTools`).
 */
export const contextCompositionSchema = z.object({
  sections: z
    .array(
      z.object({
        id: EntryId,
        /** The MCP server's name, for `mcp:<id>`. */
        label: z.string().max(200).optional(),
        /** A file path or count shown under the label. */
        detail: z.string().max(1000).optional(),
        chars: Count,
      }),
    )
    .max(256),
  tools: z
    .array(
      z.object({
        id: EntryId,
        label: z.string().max(200).optional(),
        /** The names of the group's tools, such as the MCP tools'
         * `call_mcp` and `lookup_mcp`, which `groupTools` finds them by among
         * the request's tools. The core tools' entry has none: they come first. */
        names: z.array(EntryId).max(256).optional(),
        /** What the panel says of the group; never sent to the model. */
        detail: z.string().max(1000).optional(),
        count: Count,
        chars: Count,
      }),
    )
    .max(256),
  /** The MCP servers the conversation's MCP tools reach, from their
   * cached tool lists: `count` tools `lookup_mcp` lists for it, `detail` its
   * status as the panel says it. Not part of the request: the agent reads a
   * server's tools in the lookup's result. */
  servers: z
    .array(
      z.object({
        id: EntryId,
        label: z.string().max(200),
        detail: z.string().max(1000).optional(),
        count: Count,
      }),
    )
    .max(256)
    .optional(),
  messages: z.object({ count: Count, chars: Count }),
});
export type ContextComposition = z.infer<typeof contextCompositionSchema>;

/** Where a new conversation would be created, for its preview: a project's branch (both given), or neither for a
 * workspace chat, in no project. */
export const contextPreviewQuerySchema = z.object({
  projectId: z.string().min(1).optional(),
  branchName: z.string().min(1).max(BRANCH_NAME_MAX_BYTES).optional(),
});
export type ContextPreviewQuery = z.infer<typeof contextPreviewQuerySchema>;

/**
 * What the first model request of a new conversation in a project's branch,
 * or of a workspace chat, would hold: its instructions, the skills, guidance,
 * live-state and environment lookups and tools, and the MCP servers its MCP
 * tools would reach.
 * Estimated outside the runner, so it leaves out the parts only the runner
 * knows: the base prompt and the conversation's own facts. Messages are
 * empty. A workspace chat's has no project or branch.
 */
export const contextPreviewSchema = z.object({
  projectSlug: z.string().nullable(),
  branchName: z.string().nullable(),
  composition: contextCompositionSchema,
});
export type ContextPreview = z.infer<typeof contextPreviewSchema>;

/** Which request a context read names: a model step's (`step`, the session's `contextStepId`), or the first
 * request of a context reset's fresh context (`reset`, its `contextResetId`), which no step has sent yet. A part's read
 * names one of them. */
export const contextTargetQuerySchema = z.object({
  step: z.string().min(1).max(300).optional(),
  reset: z.string().min(1).max(300).optional(),
});
export type ContextTargetQuery = z.infer<typeof contextTargetQuerySchema>;

/** The context panel's view of a conversation: the latest model request's
 * composition, or after a context reset the fresh context's first request
 * as the runner recorded it at the reset (`resetId`, no step yet); null
 * before the first request, and after a reset recorded before resets kept
 * their next request. */
export const contextViewSchema = z.object({
  request: z
    .object({
      /** The model step that sent it; null for a fresh context's first request, which no step has sent yet. */
      stepId: z.string().nullable(),
      /** That fresh context's reset, for a request no step has sent yet. */
      resetId: z.string().nullable(),
      /** The provider's input token count for this request, when it reported one. */
      inputTokens: z.number().int().nonnegative().nullable(),
      /** The runner's estimate of its tokens (`ContextEstimate`), for a request no provider measured. */
      estimatedTokens: z.number().int().nonnegative().nullable(),
      contextWindow: z.number().int().positive().nullable(),
      /** Null for a request recorded before compositions were. */
      composition: contextCompositionSchema.nullable(),
    })
    .nullable(),
});
export type ContextView = z.infer<typeof contextViewSchema>;

export const contextToolDefinitionSchema = z.object({ name: z.string(), description: z.string().optional(), inputSchema: z.unknown().optional() });
export type ContextToolDefinition = z.infer<typeof contextToolDefinitionSchema>;

/** The text or tool definitions of one part of the latest request. */
export const contextPartSchema = z.object({
  id: z.string(),
  text: z.string().nullable(),
  tools: z.array(contextToolDefinitionSchema).nullable(),
  /** Why the text or tools are missing. */
  note: z.string().optional(),
});
export type ContextPart = z.infer<typeof contextPartSchema>;

/**
 * Approximate characters per token of system prompt text, of canonical tool
 * JSON and of message JSON, fitted to measured requests (16 requests of
 * one conversation, 32k to 44k tokens, were within 2.3% of the provider's
 * counts). Estimates only: when the provider measured a request, every part
 * is scaled by the same factor, so the parts add up to its count. Images in
 * messages have no characters and are spread over the parts.
 */
const CHARS_PER_TOKEN = { text: 4.8, tools: 5.2, messages: 3.45 } as const;

/** An estimate for text of this many characters, before any scaling. */
export const estimateTokensOf = (chars: number, kind: keyof typeof CHARS_PER_TOKEN) => Math.round(chars / CHARS_PER_TOKEN[kind]);

/**
 * A request's estimated size, which the runner records where no provider has
 * measured it yet: on each `model-request` node, and for a fresh context's
 * first request on its `context-reset` node (`nextRequest`). `tokens` is its
 * composition's estimate (`estimateContextTokens`) times `factor`, the
 * conversation's calibration: the provider's count of an earlier request over
 * that request's own estimate (`contextEstimateFactor`), so the estimate counts
 * as the conversation's model does. `contextWindow` is that model's window.
 */
export const contextEstimateSchema = z.object({
  tokens: Count,
  factor: z.number().positive().optional(),
  contextWindow: z.number().int().positive().optional(),
});
export type ContextEstimate = z.infer<typeof contextEstimateSchema>;

/** The calibration factors an estimate accepts: a request whose count is further from its composition's estimate
 * measured something else (an agent's own context, cumulative counts), and leaves the estimate unscaled. */
const CONTEXT_ESTIMATE_FACTORS = { min: 0.25, max: 4 } as const;

/** A valid calibration factor, else undefined. */
export function contextEstimateFactorOf(value: unknown): number | undefined {
  return typeof value === "number" && Number.isFinite(value) && value >= CONTEXT_ESTIMATE_FACTORS.min && value <= CONTEXT_ESTIMATE_FACTORS.max ? value : undefined;
}

/** The factor that scales a composition's estimate to what the model counts: the provider's count of the request
 * over the estimate of the request's composition; undefined when either is missing or they are too far apart. */
export function contextEstimateFactor(measuredTokens: number, composition: ContextComposition): number | undefined {
  const estimated = estimateContextTokens(composition).total;
  if (!(measuredTokens > 0) || !(estimated > 0)) return undefined;
  return contextEstimateFactorOf(measuredTokens / estimated);
}

/** A request's estimate: its composition's, times the calibration `factor` when there is one. */
export function contextEstimate(composition: ContextComposition, factor: number | undefined, contextWindow: number | undefined): ContextEstimate {
  const scale = contextEstimateFactorOf(factor);
  return {
    tokens: Math.round(estimateContextTokens(composition).total * (scale ?? 1)),
    ...(scale ? { factor: Math.round(scale * 10_000) / 10_000 } : {}),
    ...(contextWindow && Number.isSafeInteger(contextWindow) && contextWindow > 0 ? { contextWindow } : {}),
  };
}

export type ContextTokenEstimates = {
  sections: Map<string, number>;
  tools: Map<string, number>;
  messages: number;
  /** The request's size: the provider's count, or the sum of the parts' estimates. */
  total: number;
  /** True when the provider measured the request. */
  measured: boolean;
};

export function estimateContextTokens(composition: ContextComposition, inputTokens?: number | null): ContextTokenEstimates {
  const sections = new Map(composition.sections.map((section) => [section.id, section.chars / CHARS_PER_TOKEN.text]));
  const tools = new Map(composition.tools.map((group) => [group.id, group.chars / CHARS_PER_TOKEN.tools]));
  const messages = composition.messages.chars / CHARS_PER_TOKEN.messages;
  const estimated = [...sections.values()].reduce((sum, value) => sum + value, 0) + [...tools.values()].reduce((sum, value) => sum + value, 0) + messages;
  const measured = typeof inputTokens === "number" && inputTokens > 0;
  const factor = measured && estimated > 0 ? inputTokens / estimated : 1;
  for (const [id, value] of sections) sections.set(id, Math.round(value * factor));
  for (const [id, value] of tools) tools.set(id, Math.round(value * factor));
  return { sections, tools, messages: Math.round(messages * factor), total: measured ? inputTokens : Math.round(estimated), measured };
}

/** 950 → "950", 1234 → "1.2k", 98765 → "99k". */
export function formatTokenCount(tokens: number): string {
  if (tokens < 1000) return String(Math.round(tokens));
  if (tokens < 10_000) return `${(tokens / 1000).toFixed(1).replace(/\.0$/, "")}k`;
  if (tokens < 1_000_000) return `${Math.round(tokens / 1000)}k`;
  return `${(tokens / 1_000_000).toFixed(1).replace(/\.0$/, "")}M`;
}
