import { isErrorResponse } from "@/api/client";
import type { StatusTone } from "@/app/settings/settings-ui";
import {
  MCP_OAUTH_RESULT_CODES,
  MCP_OAUTH_RESULT_PARAM,
  MCP_OAUTH_SERVER_PARAM,
  MCP_SLUG_PATTERN,
  type McpAuthType,
  type McpOAuthResultCode,
  type McpServerHealth,
  type McpServerView,
  type McpToolView,
} from "../../../../shared/mcp-servers";

/** Mutations a server row or its details can run; one at a time per server. */
export type McpServerAction = "refresh" | "save" | "enabled" | "tools" | "token" | "oauth" | "disconnect" | "delete";
/** A server view replaces the cached one; `deleted` removes it; `redirecting`
 * keeps the card busy while the browser leaves for the authorization server. */
export type McpActionOutcome = McpServerView | { deleted: true } | { redirecting: true } | undefined;
export type McpFeedback = { kind: "error" | "notice"; text: string };
export type RunMcpServerAction = (
  action: McpServerAction,
  request: () => Promise<McpActionOutcome>,
  messages: { failure: string; success?: string },
) => Promise<boolean>;

/** Which part of a server's details opens first: from the row, Edit or Add token. */
export type McpDetailsMode = "view" | "edit" | "token";

export function isServerView(outcome: McpActionOutcome): outcome is McpServerView {
  return !!outcome && "id" in outcome;
}

/** "All projects", or the selected project names. */
export function describeProjectScope(server: Pick<McpServerView, "projectScope" | "projectIds">, projectLabels: ReadonlyMap<string, string>): string {
  if (server.projectScope === "all") return "All projects";
  if (server.projectIds.length === 0) return "No projects selected (unavailable to agents)";
  const names = server.projectIds.map((id) => projectLabels.get(id) ?? "Unknown project");
  const shown = names.slice(0, 3).join(", ");
  return names.length > 3 ? `${shown} and ${names.length - 3} more` : shown;
}

/** Pure view helpers for the MCP servers settings section. */

/** The error text to show for a failed settings request. Contract error
 * payloads carry `{ error }`; the RPC client's own fences throw plain
 * `Error`s with actionable messages (for example an unreachable service). */
export function mcpErrorMessage(cause: unknown, fallback: string): string {
  if (isErrorResponse(cause)) {
    const payload = cause.payload as { error?: unknown } | null;
    if (typeof payload?.error === "string" && payload.error.trim()) return payload.error;
    return fallback;
  }
  if (cause instanceof Error && cause.constructor === Error && cause.message) return cause.message;
  return fallback;
}

export const AUTH_TYPE_LABELS: Record<McpAuthType, string> = {
  none: "No authentication",
  bearer: "Bearer token",
  oauth: "OAuth",
};

export const HEALTH_LABELS: Record<McpServerHealth, string> = {
  unknown: "Not checked",
  ok: "Healthy",
  auth_required: "Authorization required",
  error: "Error",
};

export const HEALTH_TONES: Record<McpServerHealth, StatusTone> = {
  unknown: "muted",
  ok: "ok",
  auth_required: "warn",
  error: "error",
};

export function formatMcpTime(value: string | null | undefined): string | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

export function describeProtocol(protocol: NonNullable<McpServerView["protocol"]>): string {
  const era = protocol.era === "modern" ? "Modern MCP" : "Legacy MCP";
  const transport = protocol.transport === "streamable" ? "Streamable HTTP" : "HTTP+SSE";
  return [protocol.version ? `${era} ${protocol.version}` : era, transport].join(" · ");
}

export function describeServerSoftware(protocol: NonNullable<McpServerView["protocol"]>): string | null {
  if (!protocol.serverName) return null;
  return protocol.serverVersion ? `${protocol.serverName} ${protocol.serverVersion}` : protocol.serverName;
}

/** Suggests a valid slug from a display name ("My Server!" -> "my_server"). */
export function suggestSlug(name: string): string {
  let slug = name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/_+/g, "_")
    .replace(/^[^a-z]+/, "");
  slug = slug.slice(0, 16).replace(/_+$/, "");
  return MCP_SLUG_PATTERN.test(slug) ? slug : "";
}

export type OAuthResultNotice = { code: McpOAuthResultCode; serverId: string | null };

/** Reads the OAuth callback result the server appended to the settings URL.
 * Unknown codes are treated as failures; the values are fixed codes, never
 * text from the authorization server. */
export function readOAuthResult(search: string): OAuthResultNotice | null {
  const params = new URLSearchParams(search);
  const code = params.get(MCP_OAUTH_RESULT_PARAM);
  if (code === null) return null;
  const known = (MCP_OAUTH_RESULT_CODES as readonly string[]).includes(code) ? (code as McpOAuthResultCode) : "failed";
  return { code: known, serverId: params.get(MCP_OAUTH_SERVER_PARAM) || null };
}

/** The same URL without the OAuth result parameters, or null when there were none. */
export function stripOAuthResultParams(href: string): string | null {
  const url = new URL(href);
  if (!url.searchParams.has(MCP_OAUTH_RESULT_PARAM) && !url.searchParams.has(MCP_OAUTH_SERVER_PARAM)) return null;
  url.searchParams.delete(MCP_OAUTH_RESULT_PARAM);
  url.searchParams.delete(MCP_OAUTH_SERVER_PARAM);
  return `${url.pathname}${url.search}${url.hash}`;
}

export const OAUTH_RESULT_MESSAGES: Record<McpOAuthResultCode, string> = {
  connected: "OAuth connected. Agents can use this server's tools.",
  denied: "Authorization was denied or cancelled at the authorization server. Connect again to retry.",
  expired: "The authorization request expired before it completed. Connect again to start a new one.",
  issuer_mismatch:
    "The authorization response came from an unexpected issuer and was rejected. Check the server URL, then connect again.",
  failed: "The OAuth connection failed. Connect again, or refresh the server to see its health detail.",
};

/** Only follow http(s) authorization URLs: the authorization endpoint comes
 * from third-party metadata. */
export function safeAuthorizationUrl(value: string): string | null {
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

export type ToolBadge = { label: string; tone: "neutral" | "info" | "warning" | "danger"; title?: string };

export function toolBadges(tool: McpToolView): ToolBadge[] {
  const badges: ToolBadge[] = [];
  if (!tool.modelVisible) badges.push({ label: "App only", tone: "neutral", title: "Only MCP app views can call this tool; agents never see it." });
  if (tool.hasApp) badges.push({ label: "Has app view", tone: "info", title: "The tool declares an MCP Apps view." });
  if (tool.unavailableReason) badges.push({ label: "Unavailable", tone: "warning", title: tool.unavailableReason });
  const annotations = tool.annotations;
  if (annotations?.readOnlyHint) badges.push({ label: "Read-only", tone: "neutral" });
  if (annotations?.destructiveHint) badges.push({ label: "Destructive", tone: "danger" });
  if (annotations?.idempotentHint) badges.push({ label: "Idempotent", tone: "neutral" });
  if (annotations?.openWorldHint) badges.push({ label: "Open world", tone: "neutral" });
  return badges;
}

export const TOOL_BADGE_CLASSES: Record<ToolBadge["tone"], string> = {
  neutral: "border-border bg-background text-muted-foreground",
  info: "border-sky-600/30 bg-sky-500/10 text-sky-700 dark:text-sky-400",
  warning: "border-amber-600/30 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  danger: "border-destructive/30 bg-destructive/10 text-destructive",
};

/** The next `disabledTools` list after toggling one tool. */
export function toggleDisabledTool(disabledTools: readonly string[], toolName: string, enabled: boolean): string[] {
  const next = disabledTools.filter((name) => name !== toolName);
  if (!enabled) next.push(toolName);
  return next;
}

export function sameMembers(first: readonly string[], second: readonly string[]): boolean {
  if (first.length !== second.length) return false;
  const set = new Set(first);
  return second.every((value) => set.has(value));
}

/** The first validation message of a Zod-style issue list, prefixed by its field. */
export function firstIssueMessage(
  issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }>,
  labels: Record<string, string>,
): string {
  const issue = issues[0];
  if (!issue) return "Check the form and try again.";
  const field = typeof issue.path[0] === "string" ? labels[issue.path[0]] : undefined;
  return field ? `${field}: ${issue.message}` : issue.message;
}
