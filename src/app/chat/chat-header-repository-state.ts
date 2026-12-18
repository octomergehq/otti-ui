import type { ChatHeaderRepositoryState } from "@/app/components/MobileChatHeader";

/** The fields of a repository-state response the chat header presents. */
export type ChatHeaderRepositoryPayload = {
  additions: number;
  deletions: number;
  filesChanged: number;
  /** The server read an older attested workspace head because the current head does not attest this branch yet. */
  stale: boolean;
  remote: { behind: number | null; ahead: number | null; exists: boolean | null; error: string | null };
};

export const CHAT_HEADER_STALE_SNAPSHOT_REASON =
  "Repository status is read from an older synchronized snapshot; the newest synchronization is not verified for this branch yet";

/**
 * Header state for a branch's repository status. A snapshot the server marked
 * stale is presented as stale even though the request succeeded, and a failed
 * refresh keeps presenting the last snapshot as stale with the failure.
 */
export function resolveChatHeaderRepositoryState(input: {
  payload: ChatHeaderRepositoryPayload | undefined;
  error: string | null;
  isPending: boolean;
}): ChatHeaderRepositoryState {
  const { payload, error } = input;
  if (!payload) {
    return {
      additions: 0,
      deletions: 0,
      filesChanged: 0,
      remoteBehind: null,
      remoteAhead: null,
      remoteExists: null,
      isLoading: input.isPending,
      error,
    };
  }
  return {
    additions: payload.additions,
    deletions: payload.deletions,
    filesChanged: payload.filesChanged,
    remoteBehind: payload.remote.behind,
    remoteAhead: payload.remote.ahead,
    remoteExists: payload.remote.exists,
    remoteError: payload.remote.error,
    isStale: payload.stale || Boolean(error),
    staleReason: payload.stale ? CHAT_HEADER_STALE_SNAPSHOT_REASON : undefined,
    error,
  };
}
