import { z } from "zod";

/**
 * MCP Apps (SEP-1865, stable 2026-01-26): the shapes shared by the r5d web
 * server and the chat UI host (`src/app/chat/mcp-apps/`).
 */

/** The only UI resource type a host renders (spec: `RESOURCE_MIME_TYPE`). */
export const MCP_APP_RESOURCE_MIME_TYPE = "text/html;profile=mcp-app";

export const MCP_APP_LIMITS = {
  /** Largest decoded UI resource rendered as a view; larger views fall back to text. */
  htmlBytes: 4 * 1024 * 1024,
  /** Largest JSON `params` of one view-initiated request. */
  requestBytes: 256 * 1024,
  /** Largest JSON result of one view-initiated request returned to a view. */
  resultBytes: 8 * 1024 * 1024,
  /** Budget of a view-initiated `tools/call`. */
  toolCallTimeoutMs: 60_000,
  /** Budget of a UI resource read or a view-initiated `resources/read`. */
  resourceReadTimeoutMs: 20_000,
  /** Declared CSP sources kept per directive list; the rest are dropped. */
  cspEntries: 16,
  /** Longest declared CSP source kept. */
  cspEntryChars: 256,
  /** View-initiated requests admitted per view and minute (per web process). */
  requestsPerMinute: 120,
  /** View-initiated requests in flight per view (per web process). */
  concurrentRequests: 4,
} as const;

export type McpAppDisplayMode = "inline" | "fullscreen" | "pip";
export type McpAppToolCallStatus = "running" | "completed" | "cancelled" | "unknown";

/** `_meta.ui.csp` of a UI resource: origins the view may reach. */
export interface McpAppCsp {
  connectDomains?: string[];
  resourceDomains?: string[];
  frameDomains?: string[];
  baseUriDomains?: string[];
}
/** `_meta.ui.permissions` of a UI resource (the permissions r5d may delegate). */
export type McpAppPermissions = z.infer<typeof mcpAppGrantedPermissionsSchema>;

/**
 * The transcript output the MCP client records for a `call_mcp`:
 * the server (`serverSlug` is the name the call gave it) and the tool's own
 * name. `app` is present when the tool declares `_meta.ui.resourceUri`.
 */
export interface McpToolOutput {
  type: "mcp";
  serverId: string;
  serverSlug: string;
  serverName: string;
  tool: string;
  title?: string;
  isError?: boolean;
  outcome?: string;
  /** The model-visible content parts (the server's `McpContentPart`). */
  content: unknown[];
  /** The images model requests deliver (at most 8), by artifact path and the
   * sha256 of their bytes, which names the copy the server stored for the model. */
  modelImages?: unknown[];
  /** Error text of a tool error, JSON-RPC error or refusal. */
  error?: string;
  app?: { resourceUri: string };
  /** The call waits for the user: the server asked them for input (an
   * elicitation). An open request to the user: the agent goes on, and
   * the call continues when they answer. The chat reads the request by tool
   * call ID; a later result of the call replaces this one. */
  userRequest?: string;
  elicitation?: { id: string; round: number; requests: number };
  /** How the user answered the server's requests during the call. */
  userInput?: { action: string; asked: number; note: string };
}

export function isMcpToolOutput(value: unknown): value is McpToolOutput {
  if (!value || typeof value !== "object") return false;
  const output = value as Record<string, unknown>;
  return (
    output.type === "mcp" &&
    typeof output.serverId === "string" &&
    typeof output.serverName === "string" &&
    typeof output.tool === "string" &&
    Array.isArray(output.content)
  );
}

/** Whether a transcript output is a call waiting for the user's answer to
 * its server's request: it carries the request round, which a later result of
 * the call (its continuation) does not. */
export function mcpToolOutputWaitsForUser(output: Pick<McpToolOutput, "elicitation">): boolean {
  return !!output.elicitation && typeof output.elicitation === "object" && typeof output.elicitation.id === "string";
}

/** The resource URI of a transcript output's view, when it has one. A call
 * that waits for the user has no result to show in a view yet. */
export function mcpToolOutputResourceUri(output: McpToolOutput): string | null {
  if (mcpToolOutputWaitsForUser(output)) return null;
  const uri = output.app?.resourceUri;
  return typeof uri === "string" && uri.startsWith("ui://") ? uri : null;
}

/**
 * Whether a recorded MCP output shows that its call involves the user:
 * its tool has an interactive view (a `ui://` resource), its server
 * asked the user for input (an open request), or the user answered the
 * server during the call (`userInput`; when r5d declined every request
 * itself, `asked` is 0 and the user saw nothing). The transcript shows such a
 * call on its own; every other MCP call is tool work. Persisted outputs are
 * untrusted display data: an unexpected `userInput` counts, a missing or
 * malformed view or request does not. The server's backfill of conversation
 * facts decides it the same way in SQL.
 */
export function mcpToolOutputInteractive(output: unknown): boolean {
  if (!isRecord(output)) return false;
  const app = output.app;
  if (isRecord(app) && typeof app.resourceUri === "string" && app.resourceUri.startsWith("ui://")) return true;
  if (output.userRequest === "open" || (isRecord(output.elicitation) && typeof output.elicitation.id === "string")) return true;
  const input = output.userInput;
  return isRecord(input) && !(typeof input.asked === "number" && input.asked < 1);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/**
 * r5d's two MCP tools, the same in every conversation: `lookup_mcp`
 * lists the conversation's MCP servers and their tools, and `call_mcp` calls
 * one of those tools by its server (the server's slug) and its own name. The
 * servers' tools are never tools of their own in a request, so a change in a
 * server or its tool list changes neither the tools nor the system prompt.
 */
export const MCP_LOOKUP_TOOL = "lookup_mcp";
export const MCP_CALL_TOOL = "call_mcp";

/** The server and tool a `call_mcp` names, for display while the call has
 * no output yet. Persisted inputs are untrusted display data: anything else
 * is null. */
export function mcpCallTarget(input: unknown): { server: string; tool: string } | null {
  if (!isRecord(input)) return null;
  const { server, tool } = input;
  return typeof server === "string" && server.trim() && typeof tool === "string" && tool.trim() ? { server, tool } : null;
}

/** Model tool call IDs as providers issue them; anything else is not a view's tool call. */
export const mcpAppToolCallIdSchema = z.string().regex(/^[A-Za-z0-9_.:-]{1,128}$/);

const jsonObject = z.record(z.string(), z.unknown());

export const mcpAppToolSchema = z.object({
  name: z.string(),
  title: z.string().optional(),
  description: z.string().optional(),
  inputSchema: jsonObject,
  _meta: jsonObject.optional(),
});

/** An MCP tool call as a view sees it: the stored call, never a re-execution. */
export const mcpAppToolCallSchema = z.object({
  toolCallId: z.string(),
  serverId: z.string(),
  serverName: z.string(),
  tool: mcpAppToolSchema,
  input: jsonObject,
  status: z.enum(["running", "completed", "cancelled", "unknown"]),
  /** The complete stored `CallToolResult`, including `structuredContent`. */
  result: jsonObject.nullable(),
  resourceUri: z.string().nullable(),
});
export type McpAppToolCall = z.infer<typeof mcpAppToolCallSchema>;

/** The CSP a view actually runs with: declared sources after sanitization. */
export const mcpAppEffectiveCspSchema = z.object({
  connectDomains: z.array(z.string()),
  resourceDomains: z.array(z.string()),
  frameDomains: z.array(z.string()),
  baseUriDomains: z.array(z.string()),
});
export type McpAppEffectiveCsp = z.infer<typeof mcpAppEffectiveCspSchema>;

export const mcpAppGrantedPermissionsSchema = z.object({
  camera: z.object({}).optional(),
  microphone: z.object({}).optional(),
  geolocation: z.object({}).optional(),
  clipboardWrite: z.object({}).optional(),
});

export const MCP_APP_UNAVAILABLE_REASONS = [
  "sandbox_unconfigured",
  "no_view",
  "unsupported_resource",
  "resource_too_large",
  "resource_unreadable",
] as const;
export type McpAppUnavailableReason = (typeof MCP_APP_UNAVAILABLE_REASONS)[number];

export const mcpAppViewSchema = z.discriminatedUnion("available", [
  z.object({
    available: z.literal(true),
    toolCall: mcpAppToolCallSchema,
    resource: z.object({
      uri: z.string(),
      mimeType: z.literal(MCP_APP_RESOURCE_MIME_TYPE),
      html: z.string(),
      csp: mcpAppEffectiveCspSchema,
      /** Declared permissions the host delegates to the view. */
      permissions: mcpAppGrantedPermissionsSchema,
      /** Declared permissions the host does not delegate. */
      deniedPermissions: z.array(z.string()),
      prefersBorder: z.boolean().nullable(),
    }),
    sandbox: z.object({ origin: z.string(), url: z.string() }),
  }),
  z.object({
    available: z.literal(false),
    toolCall: mcpAppToolCallSchema.nullable(),
    reason: z.enum(MCP_APP_UNAVAILABLE_REASONS),
    message: z.string(),
  }),
]);
export type McpAppView = z.infer<typeof mcpAppViewSchema>;

export const MCP_APP_PROXIED_METHODS = ["tools/call", "resources/read"] as const;
export type McpAppProxiedMethod = (typeof MCP_APP_PROXIED_METHODS)[number];

export const mcpAppRpcRequestSchema = z.object({
  method: z.enum(MCP_APP_PROXIED_METHODS),
  params: jsonObject,
});
export type McpAppRpcRequest = z.infer<typeof mcpAppRpcRequestSchema>;

/** Stable reasons a view-initiated request is refused or fails. */
export const MCP_APP_RPC_ERROR_CODES = [
  "invalid_request",
  "not_app_visible",
  "request_too_large",
  "result_too_large",
  "rate_limited",
  "timeout",
  "upstream_error",
  "not_found",
  "forbidden",
] as const;
export type McpAppRpcErrorCode = (typeof MCP_APP_RPC_ERROR_CODES)[number];

export const mcpAppRpcErrorSchema = z.object({ error: z.string(), code: z.enum(MCP_APP_RPC_ERROR_CODES).optional() });
export const mcpAppRpcResultSchema = z.object({ result: jsonObject });
export const mcpAppsConfigSchema = z.object({ enabled: z.boolean() });
