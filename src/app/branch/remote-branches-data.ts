/**
 * A project's remote branches in the web app: the list as the server last read it, asking for a read when a list opens
 * while the project's remote is connected, and on Refresh (what the read finds comes through the change feed's
 * `remoteBranches` family: nothing polls), what a pasted link names, and adding a remote branch to r5d under its own
 * name (a fork's pull request under the name r5d proposes), with New Chat opening on it where a new chat is asked for.
 * The Only on <remote> view (Add to <the product's name>) and All projects' New chat on ▸ share the add
 * (`addRemoteBranch`), so a row says "Adding to <the product's name>…" whichever of them started it. Its texts name the
 * product by `PRODUCT_NAME`.
 */
import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { useNavigate } from "@richie-router/react";
import { api, client, queryClient } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { lostAnswerReason, operationGoesOn, requestOutcomeUnknown } from "@/api/request-outcome";
import { openNewChat, refreshNewChatBranches } from "@/app/chat/new-chat-selection";
import { PRODUCT_NAME } from "@/app/product-name";
import { toast } from "@/components/ui/toast";
import type { RemoteBranchFilter, RemoteBranchSource } from "../../../shared/remote-branches";

export type RemoteBranchListPayload = Awaited<ReturnType<typeof client.getProjectRemoteBranches>>["payload"];
export type RemoteBranchRow = RemoteBranchListPayload["branches"][number];
export type RemoteBranchLinkPayload = Awaited<ReturnType<typeof client.resolveProjectRemoteBranch>>["payload"];

/** The list's query key: the change feed refreshes every query under `["getProjectRemoteBranches", projectId]`. */
export const remoteBranchesKey = (projectId: string) => ["getProjectRemoteBranches", projectId] as const;

/** The project's remote branches as last read: the filter's and the query's matches, newest first. The previous
 * answer stays in view while another query loads (typing in a field). */
export function useRemoteBranches(projectId: string | undefined, options: { filter: RemoteBranchFilter; q?: string; limit?: number; enabled?: boolean }) {
  const q = options.q?.trim() ?? "";
  const limit = options.limit ?? 100;
  return api.getProjectRemoteBranches.useQuery({
    queryKey: [...remoteBranchesKey(projectId ?? ""), options.filter, q, String(limit)],
    queryData: { params: { projectId: projectId ?? "" }, query: { filter: options.filter, ...(q ? { q } : {}), limit } },
    enabled: !!projectId && (options.enabled ?? true),
    placeholderData: (previous) => previous,
    retry: false,
  });
}

/** The count the Branches page's switch shows beside Only on <remote>: the branches not merged, none while there are
 * none, with the remote's name as its provider says it ("GitHub", a host); null without a remote. */
export function useRemoteBranchSummary(projectId: string | undefined, enabled = true) {
  const list = useRemoteBranches(projectId, { filter: "not_merged", limit: 1, enabled });
  const payload = list.data?.status === 200 ? list.data.payload : undefined;
  return useMemo(() => (payload?.remote ? { remoteName: payload.remote.name, notMerged: payload.counts.notMerged } : null), [payload]);
}

/** When this tab last asked for a read of each project's list, so lists opened one after another ask once. */
const askedAt = new Map<string, number>();
const ASK_AGAIN_MS = 30_000;

/**
 * Whether the project's remote is connected, as the project list says (`repositoryConnectionSummary`, which the
 * change feed refreshes when the remote's state changes): not for a project without a remote, nor while its remote
 * is still being set up or is invalid, whose reads the server refuses; nor before the list has loaded. Read while
 * `enabled`, from the list the sidebar keeps.
 */
function useRemoteConnected(projectId: string | undefined, enabled: boolean): boolean {
  const projects = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {}, enabled: enabled && !!projectId });
  const list = projects.data?.status === 200 ? projects.data.payload : undefined;
  return !!projectId && !!list?.some((project) => project.id === projectId && project.repositoryConnectionSummary.connected);
}

/**
 * Asks for a read of the project's remote branches while a list is shown (`enabled`) and the project's remote is
 * connected: when it opens, or when the remote connects while it is open (the server skips it if one succeeded in the
 * last three minutes) and, with `repeat` (the Only on <remote> view only: a read costs the provider's API), every
 * three minutes while it stays open. Nothing is asked for a project without a remote, or while its remote is being
 * set up or is invalid: the server would refuse it, and the list says what there is itself. `refresh` asks anew
 * whatever the remote's state (Refresh: the server skips it if one ran in the last ten seconds, longer after
 * failures), and rejects with the server's reason when it refuses.
 */
export function useRemoteBranchRead(projectId: string | undefined, enabled = true, options: { repeat?: boolean } = {}) {
  const repeat = options.repeat === true;
  const connected = useRemoteConnected(projectId, enabled);
  useEffect(() => {
    if (!enabled || !projectId || !connected) return;
    const ask = () => {
      const now = Date.now();
      if (now - (askedAt.get(projectId) ?? 0) < ASK_AGAIN_MS) return;
      askedAt.set(projectId, now);
      void client.requestProjectRemoteBranches({ params: { projectId }, body: {} })
        .then(() => queryClient.invalidateQueries({ queryKey: remoteBranchesKey(projectId) }))
        .catch(() => {});
    };
    ask();
    if (!repeat) return;
    const timer = window.setInterval(ask, 3 * 60_000 + 1_000);
    return () => window.clearInterval(timer);
  }, [projectId, enabled, repeat, connected]);
  return useCallback(async () => {
    if (!projectId) return;
    askedAt.set(projectId, Date.now());
    try {
      await client.requestProjectRemoteBranches({ params: { projectId }, body: { force: true } });
    } finally {
      void queryClient.invalidateQueries({ queryKey: remoteBranchesKey(projectId) });
    }
  }, [projectId]);
}

/** Whether a field's text is a link to look up rather than a name to find. */
export function looksLikeLink(text: string): boolean {
  return /^https?:\/\/\S+$/i.test(text.trim());
}

/** What a pasted link names in the project's remote (a branch, or a review and its branch); not asked for text that
 * isn't a link, and asked once the text has stood still for `LINK_SETTLE_MS`, so a link typed a character at a time
 * isn't looked up at each keystroke. */
export function useRemoteBranchLink(projectId: string | undefined, text: string, enabled = true) {
  const typed = text.trim();
  const [url, setUrl] = useState(typed);
  useEffect(() => {
    if (typed === url) return;
    const timer = window.setTimeout(() => setUrl(typed), LINK_SETTLE_MS);
    return () => window.clearTimeout(timer);
  }, [typed, url]);
  const settled = url === typed;
  const query = api.resolveProjectRemoteBranch.useQuery({
    queryKey: ["resolveProjectRemoteBranch", projectId ?? "", url],
    queryData: { params: { projectId: projectId ?? "" }, query: { url } },
    enabled: enabled && settled && !!projectId && looksLikeLink(url),
    staleTime: 30_000,
    retry: false,
  });
  // While the text settles the answer is pending, not the last link's.
  return settled ? { data: query.data, isPending: query.isPending, isError: query.isError, error: query.error } : { data: undefined, isPending: true, isError: false, error: null };
}
const LINK_SETTLE_MS = 400;

/** A branch name looked up on the remote (a name the list doesn't hold), when `name` is set. */
export function useRemoteBranchLookup(projectId: string | undefined, name: string | null) {
  return api.resolveProjectRemoteBranch.useQuery({
    queryKey: ["resolveProjectRemoteBranch", projectId ?? "", "name", name ?? ""],
    queryData: { params: { projectId: projectId ?? "" }, query: { name: name ?? "" } },
    enabled: !!projectId && !!name,
    staleTime: 30_000,
    retry: false,
  });
}

// ---------------------------------------------------------------- Adding a remote branch

/** What Add to r5d (and New chat on ▸ in All projects) adds: a branch of r5d named `branchName`, from the
 * remote's branch of that name (or a review's head, `source.pullRequest`), in project `projectId`. `trust`: the person
 * confirmed a fork's pull request (ForkTrustDialog), which the server asks for; `existing`: r5d has the branch
 * already, so New Chat only opens on it. `row`: the remote list's row it was added from, which the list keeps showing
 * while the add runs (the list leaves out a name r5d creates). */
export type RemoteBranchAddTarget = { projectId: string; branchName: string; source: RemoteBranchSource; trust?: "fork"; existing?: boolean; row?: RemoteBranchRow };
/** Where an add is: adding the branch, added, or failed with the reason (Retry asks again). `session`: whether New Chat
 * opens on the branch once it is there. `requestId`: the creation it asks for, the same whenever it asks again (Retry
 * included), so a lost answer never makes two and a creation that succeeded is answered as such. */
export type RemoteBranchAddState = {
  phase: "adding" | "added" | "failed"; session: boolean; progress: string | null; error: string | null; target: RemoteBranchAddTarget;
  requestId?: string;
};

const states = new Map<string, RemoteBranchAddState>();
const listeners = new Set<() => void>();
let snapshot: ReadonlyMap<string, RemoteBranchAddState> = new Map();
const keyOf = (projectId: string, branchName: string) => `${projectId}\u0000${branchName}`;
function setState(key: string, state: RemoteBranchAddState | null) {
  if (state) states.set(key, state);
  else states.delete(key);
  snapshot = new Map(states);
  for (const listener of listeners) listener();
}
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const read = () => snapshot;

/** How long a creation whose answer was lost is asked for again, with the same request id: the server continues the
 * same creation and answers its outcome (a long fetch can outlast one request's wait for it). */
const REPEAT_MS = 10 * 60_000;
const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** A message as a sentence: with a full stop unless it ends in one already, so another sentence can follow it (a
 * refusal's "Choose it again to retry.", a failed read's "This is the list read 4 min ago."). */
export const sentence = (text: string) => (/[.!?…]["”')\]]?$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

type Navigate = ReturnType<typeof useNavigate>;

/**
 * Adds a remote branch: `createProjectBranch` from the remote's branch of the same name, clean (a fork's
 * pull request: from its head, under the name r5d proposes, with the person's `trust`), then, with `session` (New
 * chat on ▸ in All projects, a link card's New chat), New Chat opens with the project and the branch chosen
 * (`openNewChat`), where the chat's first message starts it. A branch r5d has already (`existing`) only opens New
 * Chat. A branch of the remote's name r5d has by then (`branch_exists`: added meanwhile, from another tab) is used as
 * it is; one of another name (a fork's `pr/<n>-…`) may be an unrelated branch, so that refusal stands. A lost answer
 * asks again with the same request, which continues the same creation; a refusal stops with its reason, kept on the
 * target's state for the row or the menu to show, with Retry, which asks with the same creation.
 * `announce`, for a menu that closes as it starts (New chat on ▸): a toast says it is being added, and another why
 * it failed.
 */
export async function addRemoteBranch(navigate: Navigate, target: RemoteBranchAddTarget, options: { session: boolean; announce?: boolean }) {
  const key = keyOf(target.projectId, target.branchName);
  const current = states.get(key);
  if (current?.phase === "adding") return;
  if (!target.existing) {
    const requestId = current?.requestId ?? crypto.randomUUID();
    const update = (patch: Partial<RemoteBranchAddState>) => setState(key, { ...(states.get(key) ?? { phase: "adding", session: options.session, progress: null, error: null, target, requestId }), ...patch });
    const fail = (error: string) => {
      update({ phase: "failed", progress: null, error: sentence(error) });
      if (options.announce) toast.error(`Couldn't add ${target.branchName} to ${PRODUCT_NAME}`, sentence(error));
    };
    update({ phase: "adding", session: options.session, progress: null, error: null, target, requestId });
    if (options.announce) toast.info(`Adding ${target.branchName} to ${PRODUCT_NAME}…`, options.session ? "New Chat opens on it once it is there." : undefined);
    const body = { requestId, branchName: target.branchName, source: target.source, workingTree: "clean" as const, ...(target.trust ? { trust: target.trust } : {}) };
    const ownName = target.source.branchName === target.branchName && !target.source.pullRequest;
    const until = Date.now() + REPEAT_MS;
    for (let attempt = 0; ; attempt++) {
      try {
        const created = await client.createProjectBranch({ params: { projectId: target.projectId }, body });
        // `queued` answers only a request that asked to wait; the web app never does.
        if (created.status !== 200) return fail(created.payload.message);
        break;
      } catch (error) {
        if (ownName && apiErrorCode(error) === "branch_exists") break;
        if (requestOutcomeUnknown(error) && Date.now() < until) {
          // The creation goes on (it outlasted the request's wait): the row shows its step, and asking again
          // waits for it. Any other lost answer says so.
          const goesOn = operationGoesOn(error);
          update({ progress: goesOn ? null : `No answer yet (${lostAnswerReason(error)}). Asking again…` });
          await pause(goesOn ? 1_000 : Math.min(10_000, 1_000 * 2 ** attempt));
          continue;
        }
        void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", target.projectId] });
        return fail(apiErrorMessage(error, `${target.branchName} could not be added to ${PRODUCT_NAME}`));
      }
    }
    void queryClient.invalidateQueries({ queryKey: remoteBranchesKey(target.projectId) });
    void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", target.projectId] });
    // New Chat opens on the branch once the branch list it reads has it.
    if (options.session) await refreshNewChatBranches(target.projectId);
  }
  setState(key, null);
  if (options.session) openNewChat(navigate, { projectId: target.projectId, branchName: target.branchName });
  else toast(`Added ${target.branchName} to ${PRODUCT_NAME}`, { description: `It is under In ${PRODUCT_NAME}, ready for a chat.` });
}

/** Forgets a failed add (its row stops showing the reason). */
export function dismissRemoteBranchAdd(projectId: string, branchName: string) {
  const state = states.get(keyOf(projectId, branchName));
  if (state?.phase === "failed") setState(keyOf(projectId, branchName), null);
}

/** Every add in this tab, by project and branch name (`remoteBranchAddStateOf`). */
export function useRemoteBranchAddStates(): ReadonlyMap<string, RemoteBranchAddState> {
  return useSyncExternalStore(subscribe, read, read);
}
export const remoteBranchAddStateOf = (states: ReadonlyMap<string, RemoteBranchAddState>, projectId: string, branchName: string) => states.get(keyOf(projectId, branchName)) ?? null;

/** Add to r5d, and New chat on ▸'s add-then-New-Chat, for one project, with the router's navigation bound. */
export function useRemoteBranchAdd() {
  const navigate = useNavigate();
  const states = useRemoteBranchAddStates();
  return {
    states,
    stateOf: (projectId: string, branchName: string) => remoteBranchAddStateOf(states, projectId, branchName),
    start: (target: RemoteBranchAddTarget, options: { session: boolean; announce?: boolean } = { session: true }) => void addRemoteBranch(navigate, target, options),
    dismiss: dismissRemoteBranchAdd,
  };
}
