/**
 * Settings → Your agents' routes (shared/agent-hosts.ts): the person's agent
 * hosts, read and changed with their session. They are routes of their own
 * outside the API contract, so the page calls them with fetch and keeps the
 * list in React Query under `AGENT_HOSTS_QUERY_KEY`. Changes put the server's
 * answer in that list, then read it again.
 *
 * A check of the agents (`checkAgentHosts`, `useAgentChecks`) asks the
 * computers' connectors to check their agents now, as Octomerge Connect otherwise
 * does every three minutes: someone who just signed an agent in, in a
 * terminal, sees it here within moments.
 */
import { useEffect, useRef } from "react";
import { useQuery } from "@tanstack/react-query";
import { queryClient } from "@/api/client";
import { httpFailureMessage, readJsonResponse } from "../../../../shared/http-response";
import {
  AGENT_HOSTS_PATH,
  type AgentInstall,
  type AgentKind,
  type AgentHostOrder,
  type AgentHostPatch,
  type AgentHostsCheck,
  type AgentHostsResponse,
  type AgentHostView,
} from "../../../../shared/agent-hosts";

export const AGENT_HOSTS_QUERY_KEY = ["getAgentHosts"] as const;
/** How often a page that polls the hosts reads them while a check it asked for is under way: its answer takes seconds. */
const CHECKING_POLL_MS = 1_000;
/** And while a computer downloads an agent, which takes from seconds to minutes. */
const DOWNLOADING_POLL_MS = 3_000;
/** A page asks for a check by itself when it comes back into view at most this often (`useAgentChecks`). */
export const AUTO_CHECK_MS = 15_000;
/** How often the composer's menu without a model asks while it shows: someone is signing an agent in right then. */
export const SIGN_IN_CHECK_MS = 10_000;

export class AgentHostsRequestError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

async function request<T>(path: string, fallback: string, init: RequestInit = {}): Promise<T> {
  const response = await fetch(path, {
    credentials: "same-origin",
    ...init,
    headers: init.body === undefined ? init.headers : { "content-type": "application/json", ...init.headers },
  });
  if (response.status === 204) return undefined as T;
  const body = await readJsonResponse<unknown>(response, fallback);
  if (!response.ok) {
    const error = (body as { error?: unknown } | null)?.error;
    throw new AgentHostsRequestError(response.status, typeof error === "string" && error ? error : httpFailureMessage(response, fallback));
  }
  return body as T;
}

const INVALID = "The server returned an invalid list of agent hosts. Please retry.";

/** The list as the page shows it: a host without agents or turned-on agents has none. */
function readHosts(body: unknown): AgentHostsResponse {
  const response = body as Partial<AgentHostsResponse> | null;
  if (!response || typeof response.available !== "boolean" || !Array.isArray(response.hosts) || !response.tested || typeof response.connectCommand !== "string") throw new Error(INVALID);
  return {
    ...response,
    hosts: response.hosts.map(readHost),
    tested: { connector: typeof response.tested.connector === "string" ? response.tested.connector : null, agents: response.tested.agents ?? {} },
  } as AgentHostsResponse;
}

function readHost(host: AgentHostView): AgentHostView {
  if (!host || typeof host.id !== "string") throw new Error(INVALID);
  return {
    ...host,
    agents: Array.isArray(host.agents) ? host.agents : [],
    connector: host.connector ?? { name: "", version: "", protocol: 0 },
    connectorCurrent: typeof host.connectorCurrent === "boolean" ? host.connectorCurrent : null,
    checksAgents: host.checksAgents === true,
    agentsCheckedAt: typeof host.agentsCheckedAt === "string" ? host.agentsCheckedAt : null,
    agentsChecking: host.agentsChecking === true,
    keepAwake: typeof host.keepAwake?.on === "boolean" ? { on: host.keepAwake.on, awakeSince: typeof host.keepAwake.awakeSince === "string" ? host.keepAwake.awakeSince : null } : null,
  };
}

export async function fetchAgentHosts(signal?: AbortSignal): Promise<AgentHostsResponse> {
  return readHosts(await request<unknown>(AGENT_HOSTS_PATH, "Could not load your agent hosts", { signal }));
}

/** How soon a page that polls the hosts every `usual` ms reads them again: sooner while a check of the agents is under
 * way, or a download. */
function pollMs(data: AgentHostsResponse | undefined, usual: number): number {
  if (data?.hosts.some((host) => host.agentsChecking)) return Math.min(CHECKING_POLL_MS, usual);
  if (data?.hosts.some((host) => host.agents.some((agent) => agent.download?.running))) return Math.min(DOWNLOADING_POLL_MS, usual);
  return usual;
}

/**
 * The agent hosts. `refetchInterval` keeps them current where the page shows
 * whether each is connected and signed in; while a check of the agents is
 * under way, such a page reads them every second, so the check's answer shows
 * as soon as it comes, and while an agent is downloaded every three seconds.
 */
export function useAgentHosts({ refetchInterval = false, enabled = true }: { refetchInterval?: number | false; enabled?: boolean } = {}) {
  return useQuery({
    queryKey: AGENT_HOSTS_QUERY_KEY,
    queryFn: ({ signal }) => fetchAgentHosts(signal),
    enabled,
    refetchInterval: refetchInterval === false ? false : (query) => pollMs(query.state.data, refetchInterval),
  });
}

const hostPath = (id: string) => `${AGENT_HOSTS_PATH}/${encodeURIComponent(id)}`;

/** Renames an agent host (`label`), or changes whether its computer is kept awake (`keepAwake`). */
export async function patchAgentHost(id: string, patch: AgentHostPatch): Promise<AgentHostView> {
  const body = await request<{ host?: AgentHostView } | undefined>(hostPath(id), "Could not change the agent host", { method: "PATCH", body: JSON.stringify(patch) });
  if (!body?.host) throw new Error(INVALID);
  return readHost(body.host);
}

/** Turns on or off that the computer is kept awake while agents work on it, and shows the page how it stands. */
export async function keepAgentHostAwake(id: string, on: boolean): Promise<void> {
  const host = await patchAgentHost(id, { keepAwake: on });
  await queryClient.cancelQueries({ queryKey: AGENT_HOSTS_QUERY_KEY });
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, (current) => (current ? { ...current, hosts: current.hosts.map((other) => (other.id === id ? host : other)) } : current));
}

/** Has a connected computer download an agent it doesn't have, and shows the page that it is on its way. */
export async function downloadAgent(hostId: string, kind: AgentKind): Promise<void> {
  const asked: AgentInstall = { kind };
  const body = await request<{ host?: AgentHostView } | undefined>(`${hostPath(hostId)}/install`, "Could not ask for the download", { method: "POST", body: JSON.stringify(asked) });
  if (!body?.host) throw new Error(INVALID);
  const host = readHost(body.host);
  await queryClient.cancelQueries({ queryKey: AGENT_HOSTS_QUERY_KEY });
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, (current) => (current ? { ...current, hosts: current.hosts.map((other) => (other.id === hostId ? host : other)) } : current));
}

/** The order turns try hosts in, all of them, first first. */
export async function orderAgentHosts(hostIds: string[]): Promise<AgentHostsResponse> {
  const order: AgentHostOrder = { hostIds };
  return readHosts(await request<unknown>(`${AGENT_HOSTS_PATH}/order`, "Could not change the order", { method: "POST", body: JSON.stringify(order) }));
}

/** Forgets the host and revokes its sign-in: the computer has to be approved again. */
export async function forgetAgentHost(id: string): Promise<void> {
  await request<{ deleted: true }>(hostPath(id), "Could not forget the agent host", { method: "DELETE" });
}

/** The hosts a check of the agents can be asked of: connected, with a connector that takes it. */
export const checkableHosts = (hosts: readonly AgentHostView[]) => hosts.filter((host) => host.connected && host.checksAgents);

/**
 * Asks the connected computers (the named ones, or all) to check their agents now, and puts the list as the server
 * answered it, with the checks under way, in place of the one shown; a poll under way gives way to it.
 */
export async function checkAgentHosts(hostIds?: string[]): Promise<AgentHostsResponse> {
  const check: AgentHostsCheck = hostIds ? { hostIds } : {};
  const response = readHosts(await request<unknown>(`${AGENT_HOSTS_PATH}/check`, "Could not ask for a check of your agents", { method: "POST", body: JSON.stringify(check) }));
  await queryClient.cancelQueries({ queryKey: AGENT_HOSTS_QUERY_KEY });
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, response);
  return response;
}

/**
 * Asks for a check of the agents by itself, where a page shows their sign-ins: when it shows, and whenever it comes
 * back into view (the window gets the focus, or the tab shows again), as someone who just signed an agent in in a
 * terminal comes back to it, at most every AUTO_CHECK_MS; with `every`, also at that interval while it is in view,
 * unless another request went out within half of it (a timer fires a little early or late, and a throttle as long as
 * its period would skip every other tick). Only while a connected computer takes checks. A request that fails is
 * left: the page's own polls go on.
 */
export function useAgentChecks(hosts: readonly AgentHostView[] | undefined, { enabled = true, every }: { enabled?: boolean; every?: number } = {}) {
  const last = useRef(0);
  const checkable = enabled && !!hosts && checkableHosts(hosts).length > 0;
  useEffect(() => {
    if (!checkable) return;
    /** A request, unless the page is out of view or the last one went out less than `gap` ago. */
    const ask = (gap: number) => {
      if (document.visibilityState !== "visible" || Date.now() - last.current < gap) return;
      last.current = Date.now();
      checkAgentHosts().catch(() => {});
    };
    const inView = () => ask(AUTO_CHECK_MS);
    inView();
    const timer = every ? window.setInterval(() => ask(every / 2), every) : undefined;
    window.addEventListener("focus", inView);
    document.addEventListener("visibilitychange", inView);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("focus", inView);
      document.removeEventListener("visibilitychange", inView);
    };
  }, [checkable, every]);
}

/** The list with the server's answer for one host, read again behind it. */
export function storeAgentHost(host: AgentHostView) {
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, (data) => (data ? { ...data, hosts: data.hosts.map((entry) => (entry.id === host.id ? host : entry)) } : data));
  return refreshAgentHosts();
}

/** The list as the server answered a change of the order, read again behind it. */
export function storeAgentHosts(response: AgentHostsResponse) {
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, response);
  return refreshAgentHosts();
}

/** The list without a forgotten host, read again behind it. */
export function dropAgentHost(id: string) {
  queryClient.setQueryData<AgentHostsResponse>(AGENT_HOSTS_QUERY_KEY, (data) => (data ? { ...data, hosts: data.hosts.filter((entry) => entry.id !== id) } : data));
  return refreshAgentHosts();
}

/**
 * Reads the list again; a poll already under way gives way, so an answer from before a change can't land after it.
 * Each change of the hosts also brings the connection Your agents up to date, so Settings →
 * Models and the model menu read theirs again too: the queries `refreshAiProviderQueries` refreshes, which this
 * module doesn't import, as that would close an import cycle through the Settings index's statuses.
 */
export const refreshAgentHosts = () =>
  Promise.all([AGENT_HOSTS_QUERY_KEY, ["getAiProviderSettings"], ["getModelProviders"]].map((queryKey) => queryClient.invalidateQueries({ queryKey })));

/** The message of a failed request, for a toast. */
export const agentHostsErrorMessage = (error: unknown, fallback: string) => (error instanceof Error && error.message ? error.message : fallback);
