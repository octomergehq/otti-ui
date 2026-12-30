/**
 * Open LLM Router connections in Settings → Models: starting a connection, the
 * callback's result on the page's URL, what the desktop app leaves to the
 * browser, and the queries a change refreshes.
 */
import { queryClient } from "@/api/client";
import { openInBrowser } from "@/app/desktop/browser-only";
import { rewriteAddress } from "@/app/navigation/app-history";
import {
  OPEN_LLM_ROUTER_FLOW_PARAM,
  OPEN_LLM_ROUTER_RESULT_PARAM,
  OPEN_LLM_ROUTER_RESULTS,
  OPEN_LLM_ROUTER_SETTINGS_PATH,
  OPEN_LLM_ROUTER_START_PATH,
  type OpenLlmRouterAccountSchema,
  type OpenLlmRouterResult,
} from "../../../../shared/open-llm-router";
import { refreshAiProviderQueries } from "./provider-api";
import { PRODUCT_NAME } from "@/app/product-name";
import { confirmedFetch } from "@/app/confirmation/questions";

/** What the callback's result codes mean, shown on Settings → Models. */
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

/**
 * What the server lets only a browser session do: a connection is bound to the browser that starts it, and no other
 * sign-in changes one. The desktop app's window has none, so there each of these opens this page in the person's
 * browser with what they chose on its URL, and the page does it.
 */
const ROUTER_ACTIONS = ["connect", "reconnect", "refresh", "disconnect"] as const;
export type RouterAction = (typeof ROUTER_ACTIONS)[number];
/** What is done with a connection there is. */
export type RouterConnectionAction = Exclude<RouterAction, "connect">;
const ACTION_PARAM = "routerAction";
const CONNECTION_PARAM = "routerConnection";
const pageInBrowser = (params: Record<string, string>) => openInBrowser(`${OPEN_LLM_ROUTER_SETTINGS_PATH}?${new URLSearchParams(params)}`);

/** Has the person's browser do `action`, with the connection it is for (none for `connect`). Answers whether it opened. */
export const routerActionInBrowser = (action: RouterAction, connectionId?: string) =>
  pageInBrowser({ [ACTION_PARAM]: action, ...(connectionId ? { [CONNECTION_PARAM]: connectionId } : {}) });
/** Shows a preview that waits for Finish or Cancel in the person's browser. */
export const routerPreviewInBrowser = (flowId: string) => pageInBrowser({ [OPEN_LLM_ROUTER_FLOW_PARAM]: flowId });

/** What the person chose in the desktop app, on the page's URL. */
export function readRouterAction(search: string): { action: RouterAction; connectionId: string | null } | null {
  const params = new URLSearchParams(search);
  const action = ROUTER_ACTIONS.find((known) => known === params.get(ACTION_PARAM));
  return action ? { action, connectionId: params.get(CONNECTION_PARAM) } : null;
}

/** Removes the callback's parameters and the desktop app's from the address, so a reload doesn't show or do it again. */
export function clearRouterParams() {
  const url = new URL(window.location.href);
  const present = [OPEN_LLM_ROUTER_FLOW_PARAM, OPEN_LLM_ROUTER_RESULT_PARAM, ACTION_PARAM, CONNECTION_PARAM].filter((name) => url.searchParams.has(name));
  if (!present.length) return;
  for (const name of present) url.searchParams.delete(name);
  rewriteAddress(`${url.pathname}${url.search}${url.hash}`);
}

/**
 * Starts a flow, for which the server sets this browser's flow cookie, then
 * opens the router's consent page in this tab. The person may have to confirm
 * it's them first. `reconnectConnectionId` connects that connection again.
 * Rejects with the server's message.
 */
export async function startRouterConnection(reconnectConnectionId?: string) {
  const response = await confirmedFetch(OPEN_LLM_ROUTER_START_PATH, { method: "POST", body: reconnectConnectionId ? { reconnectConnectionId } : {} });
  const answer = (await response.json().catch(() => null)) as { authorizationUrl?: unknown; error?: unknown } | null;
  if (!response.ok || typeof answer?.authorizationUrl !== "string")
    throw new Error(typeof answer?.error === "string" ? answer.error : "Connecting could not be started");
  const target = new URL(answer.authorizationUrl);
  if (target.protocol !== "https:" && target.protocol !== "http:") throw new Error(`Open LLM Router answered with an address ${PRODUCT_NAME} won't open`);
  window.location.assign(target.href);
}

/** The router's connections and previews, and the connection list, after a change. */
export const refreshRouterQueries = () => Promise.all([queryClient.invalidateQueries({ queryKey: ["getOpenLlmRouter"] }), refreshAiProviderQueries()]);

/** "Connected as Ada (ada@example.com)", or null when the router doesn't name its account. */
export function connectedAs(account: OpenLlmRouterAccountSchema | null | undefined): string | null {
  if (!account) return null;
  return account.email && account.email !== account.name ? `${account.name} (${account.email})` : account.name;
}
