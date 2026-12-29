/**
 * Where the Git views read a branch: the owner's project routes, through the chat's
 * workspace (`workspaceApiForSession`), or, for a member of a team, the read-only routes of a session shared with the
 * team (`/api/teams/<team>/sessions/<session>/repository-…`), or, for anyone reading a
 * published conversation (`PUBLIC_READ_TEAM`), their public twins (`/api/public/sessions/<session>/repository-…`).
 * All answer the same shapes, so the views read any of them through `repositoryReads`.
 *
 * The owner's reads keep the query keys they always had (`["getProjectBranchRepositoryState", projectId, branchName,
 * sessionId]`, …), which the panel's own operations, the archive and the change feed invalidate, and keep the route's
 * answer in the cache (`{ status, payload }`); a view takes its payload (`select`). A team's reads are keyed under
 * `teamSessionRepositoryQueryKey`, so the two never share a cache entry.
 */
import type { z } from "zod";
import { useQuery } from "@tanstack/react-query";
import { apiUnavailable } from "@/api/api-error";
import { api, type workspaceApiForSession } from "@/api/client";
import type { contract } from "../../../contract";
import { isPublicReadTeam } from "../../../shared/public-sessions";

type WorkspaceApi = ReturnType<typeof workspaceApiForSession>;
type Answer<Name extends keyof typeof contract> = (typeof contract)[Name] extends { responses: { 200: infer Schema extends z.ZodType } }
  ? { status: 200; payload: z.infer<Schema> }
  : never;
type Payload<Name extends keyof typeof contract> = Answer<Name>["payload"];

export type RepositoryStatePayload = Payload<"getProjectBranchRepositoryState">;
export type RepositoryDiffPayload = Payload<"getProjectBranchRepositoryDiff">;
export type RepositoryFileDiffPayload = Payload<"getProjectBranchRepositoryFileDiff">;
export type RepositoryHistoryPayload = Payload<"getProjectBranchRepositoryHistory">;
export type RepositoryCommitPayload = Payload<"getProjectBranchRepositoryCommit">;
export type RepositoryComparePayload = Payload<"getProjectBranchRepositoryCompare">;
export type RepositoryRevisionFileDiffPayload = Payload<"getProjectBranchRepositoryRevisionFileDiff">;
/** What a reader's Git view starts from (`getTeamSessionRepository`): the session's branch, the project's primary
 * branch, why it is read-only, the branch's stored state and the two branches' stored heads. */
export type TeamRepositoryFacts = Payload<"getTeamSessionRepository">;

/**
 * - `owner`: the owner's branch of a project, through the workspace of the chat it is beside (`sessionId`: whose
 *   workspace headers its reads carry; none on the branch's own Git page).
 * - `team`: the branch of a session shared with `team`, read by a member of it. `primaryBranch` is what Compare
 *   compares it with (the only branch a reader compares with), null when the project has none.
 */
export type RepositorySource =
  | { kind: "owner"; api: WorkspaceApi; projectId: string; branchName: string; sessionId?: string }
  | { kind: "team"; team: string; sessionId: string; branchName: string; primaryBranch: string | null };

/** How often a read is repeated by itself (false: never). One that nobody could answer is repeated within seconds: the
 * server restarted, or the connection was gone for a moment. */
export const repeatRead = (milliseconds: number | false) => (query: { state: { status: string; error: unknown } }) =>
  query.state.status === "error" && apiUnavailable(query.state.error) ? 3_000 : milliseconds;

/** A read as TanStack Query takes it: its key, its request, whose answer the cache keeps, what the view takes of
 * the answer (`select`), and when it is repeated. */
export type RepositoryRead<T> = { queryKey: readonly unknown[]; queryFn: () => Promise<unknown>; select: (answer: unknown) => T; refetchInterval: ReturnType<typeof repeatRead> };

/** Names the source where a key isn't a query's: a diff's snapshot, the Working tree's acknowledgement of a
 * limited preview. The owner's is the project's ID, as it always was. */
export const repositorySourceKey = (source: RepositorySource) => (source.kind === "owner" ? source.projectId : `team:${source.team}:${source.sessionId}`);

const read = <A extends { payload: unknown }, T = A["payload"]>(
  queryKey: readonly unknown[],
  queryFn: () => Promise<A>,
  take: (answer: A) => T = (answer) => answer.payload as T,
): RepositoryRead<T> => ({ queryKey, queryFn, select: (answer) => take(answer as A), refetchInterval: repeatRead(false) });

/** Every team read of a shared session's branch is keyed under this: never an owner's key. */
export const teamSessionRepositoryQueryKey = (team: string, sessionId: string) => ["teamSessionRepository", team, sessionId] as const;

/** The reader's facts' one entry, and its request: the Git view, its heads and its choice of a branch to compare with
 * all read it. */
const teamFactsKey = (team: string, sessionId: string) => [...teamSessionRepositoryQueryKey(team, sessionId), "branch"] as const;
const teamFacts = (team: string, sessionId: string) => () => readerRepositoryApi(team, sessionId).facts();

/** A reader's routes of the session's branch: a team's, or (`PUBLIC_READ_TEAM`) a published conversation's public
 * twins, which answer the same. */
function readerRepositoryApi(team: string, sessionId: string) {
  if (isPublicReadTeam(team)) {
    const params = { sessionId };
    return {
      facts: () => api.getPublicSessionRepository.query({ params }),
      state: () => api.getPublicSessionRepositoryState.query({ params }),
      diff: () => api.getPublicSessionRepositoryDiff.query({ params }),
      fileDiff: (query: ReturnType<typeof fileDiffQuery>) => api.getPublicSessionRepositoryFileDiff.query({ params, query }),
      history: (limit: number) => api.getPublicSessionRepositoryHistory.query({ params, query: { limit } }),
      commit: (commitHash: string) => api.getPublicSessionRepositoryCommit.query({ params: { ...params, commitHash } }),
      compare: () => api.getPublicSessionRepositoryCompare.query({ params }),
      revisionFileDiff: (query: ReturnType<typeof revisionFileQuery>) => api.getPublicSessionRepositoryRevisionFileDiff.query({ params, query }),
    };
  }
  const params = { team, sessionId };
  return {
    facts: () => api.getTeamSessionRepository.query({ params }),
    state: () => api.getTeamSessionRepositoryState.query({ params }),
    diff: () => api.getTeamSessionRepositoryDiff.query({ params }),
    fileDiff: (query: ReturnType<typeof fileDiffQuery>) => api.getTeamSessionRepositoryFileDiff.query({ params, query }),
    history: (limit: number) => api.getTeamSessionRepositoryHistory.query({ params, query: { limit } }),
    commit: (commitHash: string) => api.getTeamSessionRepositoryCommit.query({ params: { ...params, commitHash } }),
    compare: () => api.getTeamSessionRepositoryCompare.query({ params }),
    revisionFileDiff: (query: ReturnType<typeof revisionFileQuery>) => api.getTeamSessionRepositoryRevisionFileDiff.query({ params, query }),
  };
}

/** A reader's facts of the session's branch (`getTeamSessionRepository`). */
export function teamRepositoryFactsRead(team: string, sessionId: string): RepositoryRead<TeamRepositoryFacts> {
  return read(teamFactsKey(team, sessionId), teamFacts(team, sessionId));
}

/** How often a reader's facts and Working tree are read again: nothing tells a reader that the owner's branch moved
 * (the change feed is the owner's), so they are polled while shown, as the owner's Git page polls its changes. */
export const TEAM_REPOSITORY_POLL_MS = 30_000;

/** A reader's facts of the session's branch, read while shown (`enabled`, false without a team). */
export function useTeamRepositoryFacts(team: string | null, sessionId: string) {
  return useQuery({ ...teamRepositoryFactsRead(team ?? "", sessionId), enabled: team !== null, refetchInterval: repeatRead(TEAM_REPOSITORY_POLL_MS) });
}

/** A reader's Working tree (`getTeamSessionRepositoryState`), the Git view's and the strip's Git badge's. */
export function teamRepositoryStateRead(team: string, sessionId: string, branchName: string): RepositoryRead<RepositoryStatePayload> {
  return read([...teamSessionRepositoryQueryKey(team, sessionId), branchName, "state"], () => readerRepositoryApi(team, sessionId).state());
}

export type FileDiffInput = { path?: string; branchId?: string; mirrorHead?: string; workspaceHead?: string; treeHash?: string };
export type RevisionFileInput = { from: string | null; to: string; path?: string; previousPath?: string | null };
export type StoredHeadsRow = { branchName: string; head: string | null; remoteHead: string | null };
/** A branch to compare with: its name, and when it was last active (the owner's branches only). */
export type BranchChoice = { name: string; recent: number };

/** The reads of the Git views, for `source`. */
export function repositoryReads(source: RepositorySource) {
  if (source.kind === "owner") {
    const { api: owner, projectId, branchName, sessionId } = source;
    const params = { projectId, branchName };
    return {
      /** Where the comparisons are keyed: Refresh invalidates them, and the panel's spinner follows them. */
      compareKey: ["getProjectBranchRepositoryCompare", projectId, branchName] as readonly unknown[],
      state: () => read(["getProjectBranchRepositoryState", projectId, branchName, sessionId], () => owner.getProjectBranchRepositoryState.query({ params })),
      diff: () => read(["getProjectBranchRepositoryDiff", projectId, branchName, sessionId], () => owner.getProjectBranchRepositoryDiff.query({ params })),
      fileDiff: (input: FileDiffInput) =>
        read(
          ["getProjectBranchRepositoryFileDiff", projectId, branchName, sessionId, input.path, input.branchId, input.mirrorHead, input.workspaceHead, input.treeHash],
          () => owner.getProjectBranchRepositoryFileDiff.query({ params, query: fileDiffQuery(input) }),
        ),
      history: (limit: number, heads: { head: string | null; remoteHead: string | null }) =>
        read(["getProjectBranchRepositoryHistory", projectId, branchName, sessionId, limit, heads.head, heads.remoteHead], () =>
          owner.getProjectBranchRepositoryHistory.query({ params, query: { limit } }),
        ),
      commit: (hash: string) =>
        read(["getProjectBranchRepositoryCommit", projectId, branchName, sessionId, hash], () =>
          owner.getProjectBranchRepositoryCommit.query({ params: { ...params, commitHash: hash } }),
        ),
      compare: (base: string | null, heads: { head: string | null; baseHead: string | null }) =>
        read(["getProjectBranchRepositoryCompare", projectId, branchName, sessionId, base, heads.head, heads.baseHead], () =>
          owner.getProjectBranchRepositoryCompare.query({ params, query: { base: base ?? "" } }),
        ),
      revisionFileDiff: (input: RevisionFileInput) =>
        read(["getProjectBranchRepositoryRevisionFileDiff", projectId, branchName, sessionId, input.from, input.to, input.path, input.previousPath], () =>
          owner.getProjectBranchRepositoryRevisionFileDiff.query({ params, query: revisionFileQuery(input) }),
        ),
      /** The project's stored heads (`getProjectBranchHeads`), which the change feed's `heads` family refreshes. */
      heads: () => read(["getProjectBranchHeads", projectId], () => owner.getProjectBranchHeads.query({ params: { projectId } }), (answer) => answer.payload.branches as readonly StoredHeadsRow[]),
      /** The project's other branches: its primary branch first, then by latest activity. */
      compareChoices: () =>
        read(["getProjectBranches", projectId, sessionId], () => owner.getProjectBranches.query({ params: { projectId } }), (answer): BranchChoice[] => {
          const { branches, primaryBranch } = answer.payload;
          return branches
            .filter((branch) => branch.branchName !== branchName && !branch.deletion)
            .map((branch) => ({ name: branch.branchName, recent: Date.parse(branch.lastSessionAt ?? branch.createdAt) || 0 }))
            .sort((left, right) => Number(right.name === primaryBranch) - Number(left.name === primaryBranch) || right.recent - left.recent || left.name.localeCompare(right.name));
        }),
    };
  }
  const { team, sessionId, branchName } = source;
  const reader = readerRepositoryApi(team, sessionId);
  const key = [...teamSessionRepositoryQueryKey(team, sessionId), branchName] as const;
  return {
    compareKey: [...key, "compare"] as readonly unknown[],
    state: () => teamRepositoryStateRead(team, sessionId, branchName),
    diff: () => read([...key, "diff"], () => reader.diff()),
    fileDiff: (input: FileDiffInput) =>
      read([...key, "fileDiff", input.path, input.branchId, input.mirrorHead, input.workspaceHead, input.treeHash], () => reader.fileDiff(fileDiffQuery(input))),
    history: (limit: number, heads: { head: string | null; remoteHead: string | null }) =>
      read([...key, "history", limit, heads.head, heads.remoteHead], () => reader.history(limit)),
    commit: (hash: string) => read([...key, "commit", hash], () => reader.commit(hash)),
    // A reader compares with the primary branch alone, which the route names itself.
    compare: (base: string | null, heads: { head: string | null; baseHead: string | null }) =>
      read([...key, "compare", base, heads.head, heads.baseHead], () => reader.compare()),
    revisionFileDiff: (input: RevisionFileInput) =>
      read([...key, "revisionFileDiff", input.from, input.to, input.path, input.previousPath], () => reader.revisionFileDiff(revisionFileQuery(input))),
    /** The heads of the session's branch and the primary branch, from the reader's facts. */
    heads: () => read(teamFactsKey(team, sessionId), teamFacts(team, sessionId), (answer) => answer.payload.heads as readonly StoredHeadsRow[]),
    /** The primary branch alone, unless the session's branch is the primary branch. */
    compareChoices: () =>
      read(teamFactsKey(team, sessionId), teamFacts(team, sessionId), (answer): BranchChoice[] => {
        const primary = answer.payload.primaryBranch;
        return primary && primary !== branchName ? [{ name: primary, recent: 0 }] : [];
      }),
  };
}

function fileDiffQuery(input: FileDiffInput) {
  return {
    path: input.path ?? "",
    expectedBranchId: input.branchId ?? "",
    expectedMirrorHead: input.mirrorHead ?? "",
    expectedWorkspaceHead: input.workspaceHead ?? "",
    expectedTreeHash: input.treeHash ?? "",
  };
}

function revisionFileQuery(input: RevisionFileInput) {
  return { ...(input.from ? { from: input.from } : {}), to: input.to, path: input.path ?? "", ...(input.previousPath ? { previousPath: input.previousPath } : {}) };
}
