import { api } from "@/api/client";
import { failedReadInterval } from "@/app/chat/chat-session-registry";
import type { PublicSession } from "../../../contract";
import type { BranchReview } from "../../../shared/branch-state";

/** A published conversation's page head, as a team's shared session's has it: the session,
 * the publication that publishes it (its own, or one of the conversation that started it; `code`: anyone reads its
 * branch's code and Git), its parent and sub-agents a publication covers, and its branch's review. */
export type PublicSessionInfo = {
  session: PublicSession;
  publication: { sessionId: string; sessionName: string | null; depth: number; publishedAt: string; code: boolean };
  parent: PublicSession | null;
  subagents: PublicSession[];
  unreadableSubagents: number;
  review: BranchReview | null;
  /** The address a reader writes to about the page; null where the installation names none. */
  reportTo: string | null;
};

export const publicSessionInfoQueryKey = (sessionId: string) => ["getPublicSessionInfo", sessionId] as const;

/** The page and its header read the same head, from the public route anyone reads (no sign-in). */
export function usePublicSessionInfo(sessionId: string, enabled = true) {
  return api.getPublicSessionInfo.useQuery({
    queryKey: [...publicSessionInfoQueryKey(sessionId)],
    queryData: { params: { sessionId } },
    refetchInterval: failedReadInterval(15_000),
    retry: false,
    enabled,
  });
}
