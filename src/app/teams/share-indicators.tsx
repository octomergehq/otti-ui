import { createContext, useContext, useMemo, type ReactNode } from "react";
import { api } from "@/api/client";
import type { ShareScope } from "../../../shared/teams";
import { OWN_SHARES_QUERY_KEY, type ShareReach } from "./share-dialog";

/**
 * Where sharing shows. The owner's chat header has a "Shared" indicator (MobileChatHeader), and in the sidebar a
 * row's card says who reads a session and the project's chip names its team (a row has no share mark of its own).
 *
 * The app reads every share of the user's work once (`listOwnShares`, `OwnSharesProvider` in the root layout, so the
 * sidebar and the branch pages share it) and derives what reaches a session the way the server's coverage does
 * (`sessionShareCoverage`): a session is readable through a share of itself or of a session that started it (its
 * listed ancestors), of their branches or of their projects.
 */

/** A share of the user's work; an account workspace conversation's names no project (`projectId` null). */
export type OwnShare = { id: string; kind: ShareScope; team: { id: string; slug: string; name: string }; projectId: string | null; branchName: string | null; sessionId: string | null };
/** A share as it reaches a row (see ShareReach), nearest first. */
export type RowShare = ShareReach & { id: string; team: OwnShare["team"] };

type OwnShareIndex = {
  project: (projectId: string) => readonly OwnShare[];
  branch: (projectId: string, branchName: string) => readonly OwnShare[];
  session: (sessionId: string) => readonly OwnShare[];
  /** The shares have been read: until then the index has none, which says nothing yet. */
  loaded: boolean;
};
export type { OwnShareIndex };

const NONE: readonly OwnShare[] = [];
const branchKey = (projectId: string, branchName: string) => `${projectId}\u0000${branchName}`;

function indexShares(shares: readonly OwnShare[], loaded: boolean): OwnShareIndex {
  const projects = new Map<string, OwnShare[]>();
  const branches = new Map<string, OwnShare[]>();
  const sessions = new Map<string, OwnShare[]>();
  const add = (map: Map<string, OwnShare[]>, key: string, share: OwnShare) => map.set(key, [...(map.get(key) ?? []), share]);
  for (const share of shares) {
    if (share.kind === "project" && share.projectId) add(projects, share.projectId, share);
    else if (share.kind === "branch" && share.projectId && share.branchName) add(branches, branchKey(share.projectId, share.branchName), share);
    else if (share.kind === "session" && share.sessionId) add(sessions, share.sessionId, share);
  }
  return {
    project: (projectId) => projects.get(projectId) ?? NONE,
    branch: (projectId, branchName) => branches.get(branchKey(projectId, branchName)) ?? NONE,
    session: (sessionId) => sessions.get(sessionId) ?? NONE,
    loaded,
  };
}

const OwnSharesContext = createContext<OwnShareIndex | null>(null);

/** Reads the user's shares once for everything below it: the sidebar's rows, cards and chips, and the branch pages.
 * `enabled`: signed in. */
export function OwnSharesProvider({ enabled = true, children }: { enabled?: boolean; children: ReactNode }) {
  const query = api.listOwnShares.useQuery({ queryKey: [...OWN_SHARES_QUERY_KEY], queryData: {}, retry: false, enabled });
  const loaded = query.data?.status === 200;
  const shares = query.data?.status === 200 ? query.data.payload.shares : NONE;
  const index = useMemo(() => indexShares(shares, loaded), [shares, loaded]);
  return <OwnSharesContext.Provider value={index}>{children}</OwnSharesContext.Provider>;
}

/** The user's shares, indexed, for hooks that derive what reaches several sessions at once; null outside the provider. */
export function useOwnShareIndex(): OwnShareIndex | null {
  return useContext(OwnSharesContext);
}

export type ChainSession = {
  id: string;
  name: string | null;
  target: { type: string; projectId?: string; branchName?: string };
};

/** Every share that reaches a session row, nearest first: `chain` is the
 * session and then its listed ancestors, nearest first. */
export function useSessionShares(chain: readonly ChainSession[]): RowShare[] {
  const index = useContext(OwnSharesContext);
  return index ? sessionSharesOf(index, chain) : [];
}

/** What useSessionShares returns, for a caller that holds the index (`useOwnShareIndex`). */
export function sessionSharesOf(index: OwnShareIndex, chain: readonly ChainSession[]): RowShare[] {
  const result: RowShare[] = [];
  const seen = new Set<string>();
  for (const [depth, session] of chain.entries()) {
    const { projectId, branchName } = session.target;
    // A workspace chat is reached by its own shares alone.
    const reaching = session.target.type === "project" && projectId && branchName
      ? [...index.session(session.id), ...index.branch(projectId, branchName), ...index.project(projectId)]
      : session.target.type === "workspace" ? index.session(session.id) : null;
    if (!reaching) break;
    for (const share of reaching) {
      if (seen.has(share.id)) continue;
      seen.add(share.id);
      result.push({ id: share.id, kind: share.kind, team: share.team, depth, branchName: share.branchName, sharedSessionName: depth > 0 ? session.name?.trim() || null : null });
    }
  }
  return result;
}
