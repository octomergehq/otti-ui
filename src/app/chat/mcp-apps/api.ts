import { client, isErrorResponse } from "@/api/client";
import type { McpAppProxiedMethod, McpAppToolCall, McpAppView } from "../../../../shared/mcp-apps";
import type { McpElicitationAction, McpElicitationView } from "../../../../shared/mcp-elicitations";
import { PRODUCT_NAME } from "@/app/product-name";

/** A refused or failed MCP Apps request, with the server's stable `code` when it sent one. */
export class McpAppsApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
    readonly code?: string,
  ) {
    super(message);
  }
}

function apiError(error: unknown): McpAppsApiError {
  if (error instanceof McpAppsApiError) return error;
  if (isErrorResponse(error)) {
    const payload = (error.payload ?? {}) as { error?: unknown; code?: unknown };
    return new McpAppsApiError(error.status, typeof payload.error === "string" ? payload.error : "Request failed", typeof payload.code === "string" ? payload.code : undefined);
  }
  if (error && typeof error === "object" && "status" in error && typeof error.status === "number") return new McpAppsApiError(error.status, "Request failed");
  if (error instanceof DOMException && error.name === "AbortError") return new McpAppsApiError(0, "Request cancelled", "cancelled");
  return new McpAppsApiError(0, `The ${PRODUCT_NAME} server could not be reached`);
}

export async function fetchMcpAppsConfig(): Promise<{ enabled: boolean }> {
  try {
    const response = await client.getMcpAppsConfig({});
    return response.payload;
  } catch (error) {
    throw apiError(error);
  }
}

export async function fetchMcpAppToolCall(sessionId: string, toolCallId: string, signal?: AbortSignal): Promise<McpAppToolCall> {
  try {
    const response = await client.getMcpAppToolCall({ params: { sessionId, toolCallId }, abortSignal: signal });
    return response.payload;
  } catch (error) {
    throw apiError(error);
  }
}

export async function fetchMcpAppView(sessionId: string, toolCallId: string, signal?: AbortSignal): Promise<McpAppView> {
  try {
    const response = await client.getMcpAppView({ params: { sessionId, toolCallId }, abortSignal: signal });
    return response.payload;
  } catch (error) {
    throw apiError(error);
  }
}

/** A view-initiated `tools/call` or `resources/read`, proxied by r5d to the view's own server. */
export async function mcpAppRpc(
  sessionId: string,
  toolCallId: string,
  method: McpAppProxiedMethod,
  params: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  try {
    const response = await client.mcpAppRpc({ params: { sessionId, toolCallId }, body: { method, params }, abortSignal: signal });
    return response.payload.result;
  } catch (error) {
    throw apiError(error);
  }
}

/** The URL-mode elicitation requests of one MCP tool call, newest first. */
export async function fetchMcpElicitations(sessionId: string, toolCallId: string, signal?: AbortSignal): Promise<McpElicitationView[]> {
  try {
    const response = await client.listMcpElicitations({ params: { sessionId, toolCallId }, abortSignal: signal });
    return response.payload.elicitations;
  } catch (error) {
    throw apiError(error);
  }
}

/** The user's answer to a pending request (Continue, Decline or Cancel). */
export async function respondMcpElicitation(sessionId: string, elicitationId: string, action: McpElicitationAction, content?: Record<string, import("../../../../shared/mcp-elicitation-form").McpFormContent>): Promise<McpElicitationView> {
  try {
    const response = await client.respondMcpElicitation({ params: { sessionId, elicitationId }, body: { action, ...(content ? { content } : {}) } });
    return response.payload;
  } catch (error) {
    throw apiError(error);
  }
}
