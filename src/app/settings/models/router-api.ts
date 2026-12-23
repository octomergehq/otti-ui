/**
 * Open LLM Router connections in Settings → Models
 * and the onboarding's Models step: starting a connection, the
 * callback's result on the page's URL, and the queries a change refreshes.
 */
import { queryClient } from "@/api/client";
import { rewriteAddress } from "@/app/navigation/app-history";
import {
  OPEN_LLM_ROUTER_FLOW_PARAM,
  OPEN_LLM_ROUTER_RESULT_PARAM,
  OPEN_LLM_ROUTER_RESULTS,
  OPEN_LLM_ROUTER_START_PATH,
  type OpenLlmRouterAccountSchema,
  type OpenLlmRouterResult,
  type OpenLlmRouterReturnTarget,
} from "../../../../shared/open-llm-router";
import { refreshAiProviderQueries } from "./provider-api";
import { PRODUCT_NAME } from "@/app/product-name";

/** What the callback's result codes mean, shown on Settings → Models and in the onboarding. */
export const ROUTER_RESULT_TEXT: Record<OpenLlmRouterResult, string> = {
  denied: "The connection wasn't approved in Open LLM Router, so nothing was connected.",
  expired: "That connection attempt expired or was already used. Connect again.",
  other_account: `That connection was started by another ${PRODUCT_NAME} account. Connect again from this one.`,
  other_browser: "That connection was started in another browser. Connect again from this one.",
  signed_out: `Sign in to ${PRODUCT_NAME}, then connect again.`,
  issuer_mismatch: "The answer didn't come from the configured Open LLM Router, so it was refused. Connect again.",
  manifest_invalid: `Open LLM Router's list of models can't be used, so ${PRODUCT_NAME} revoked the connection. Connect again.`,
  other_app: `Another Open LLM Router account was approved than the one being reconnected, so ${PRODUCT_NAME} revoked it. Reconnect with the same account.`,
  not_configured: "Open LLM Router isn't configured on this installation.",
  failed: "Connecting failed and nothing was saved. Connect again.",
};

/** The callback's `routerFlow` or `routerResult` on the page's URL; an unknown result reads as `failed`. */
export function readRouterCallback(search: string): { flowId: string | null; result: OpenLlmRouterResult | null } {
  const params = new URLSearchParams(search);
  const result = params.get(OPEN_LLM_ROUTER_RESULT_PARAM);
  return {
    flowId: params.get(OPEN_LLM_ROUTER_FLOW_PARAM),
    result: result === null ? null : (OPEN_LLM_ROUTER_RESULTS as readonly string[]).includes(result) ? (result as OpenLlmRouterResult) : "failed",
  };
}

/** Removes the callback's parameters from the address, so a reload doesn't show them again. */
export function clearRouterCallback() {
  const url = new URL(window.location.href);
  if (!url.searchParams.has(OPEN_LLM_ROUTER_FLOW_PARAM) && !url.searchParams.has(OPEN_LLM_ROUTER_RESULT_PARAM)) return;
  url.searchParams.delete(OPEN_LLM_ROUTER_FLOW_PARAM);
  url.searchParams.delete(OPEN_LLM_ROUTER_RESULT_PARAM);
  rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
}

/**
 * Starts a flow: the server sets this browser's flow cookie, and with
 * `returnTo` the cookie naming where the callback returns (Settings → Models
 * without it). Answers the flow's ID and the router's consent page. Rejects
 * with the server's message.
 */
export async function requestRouterAuthorization(body: { reconnectConnectionId?: string; returnTo?: OpenLlmRouterReturnTarget } = {}): Promise<{ flowId: string; authorizationUrl: string }> {
  const response = await fetch(OPEN_LLM_ROUTER_START_PATH, {
    method: "POST",
    credentials: "same-origin",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const answer = (await response.json().catch(() => null)) as { flowId?: unknown; authorizationUrl?: unknown; error?: unknown } | null;
  if (!response.ok || typeof answer?.authorizationUrl !== "string" || typeof answer.flowId !== "string")
    throw new Error(typeof answer?.error === "string" ? answer.error : "Connecting could not be started");
  const target = new URL(answer.authorizationUrl);
  if (target.protocol !== "https:" && target.protocol !== "http:") throw new Error(`Open LLM Router answered with an address ${PRODUCT_NAME} won't open`);
  return { flowId: answer.flowId, authorizationUrl: target.href };
}

/**
 * Settings → Models: starts a flow, then opens the router's consent page in
 * this tab. `reconnectConnectionId` connects that connection again. Rejects
 * with the server's message.
 */
export async function startRouterConnection(reconnectConnectionId?: string) {
  const { authorizationUrl } = await requestRouterAuthorization(reconnectConnectionId ? { reconnectConnectionId } : {});
  window.location.assign(authorizationUrl);
}

/** The router's connections and previews, and the connection list, after a change. */
export const refreshRouterQueries = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["getOpenLlmRouter"] }), refreshAiProviderQueries()]);

/** "Connected as Ada (ada@example.com)", or null when the router doesn't name its account. */
export function connectedAs(account: OpenLlmRouterAccountSchema | null | undefined): string | null {
  if (!account) return null;
  return account.email && account.email !== account.name ? `${account.name} (${account.email})` : account.name;
}
