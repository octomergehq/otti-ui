import { ProtocolError } from "@modelcontextprotocol/client";
import { McpAppsApiError } from "./api";

/** The JSON-RPC error a view receives when r5d refuses or fails one of its requests. */
export function protocolErrorFor(error: unknown): ProtocolError {
  if (error instanceof ProtocolError) return error;
  if (error instanceof McpAppsApiError) {
    if (error.code === "not_app_visible" || error.code === "forbidden") return new ProtocolError(-32602, error.message || "This tool is not available to the view");
    if (error.code === "invalid_request" || error.code === "request_too_large" || error.status === 400) return new ProtocolError(-32602, error.message);
    if (error.code === "timeout") return new ProtocolError(-32001, "The MCP server did not answer in time");
    if (error.code === "rate_limited") return new ProtocolError(-32000, "Too many requests from this view");
    return new ProtocolError(-32603, error.message || "The request failed");
  }
  return new ProtocolError(-32603, "The request failed");
}
