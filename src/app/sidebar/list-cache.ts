/**
 * The sidebar's list as this tab last read it (list-data.ts), whatever it is grouped, filtered or paged by. What opens
 * from the list shows what the list says of it until its own answer has come: a chat its name, its branch its marks.
 */
import { queryClient } from "@/api/client";
import type { SessionListResponse } from "../../../contract";

const LISTS = ["getRecentChats", "list"] as const;

export function latestSessionList(): SessionListResponse | undefined {
  // Its own answers, not those of a table of chats, of Needs you or of New Chat, which have a name for their key.
  const lists = queryClient.getQueryCache().findAll({ queryKey: [...LISTS], predicate: ({ queryKey }) => typeof queryKey[2] === "object" });
  const latest = lists.reduce<(typeof lists)[number] | undefined>((last, list) => (list.state.data && list.state.dataUpdatedAt >= (last?.state.dataUpdatedAt ?? 0) ? list : last), undefined);
  return (latest?.state.data as { payload?: SessionListResponse } | undefined)?.payload;
}

/** What the list says of a chat and its branch, for a page that hasn't the list: the iPhone app's own sidebar is a view apart
 * from it (phone/sidebar-view.ts). Null for a chat the list doesn't have. */
export function listedChat(sessionId: string): SessionListResponse | null {
  const list = latestSessionList();
  const chat = list?.sessions.find(({ id }) => id === sessionId);
  if (!list || !chat) return null;
  const { target } = chat;
  const branches = target.type === "project" ? list.branches.filter(({ projectId, branchName }) => projectId === target.projectId && branchName === target.branchName) : [];
  return { sessions: [chat], teammates: [], groups: [], roots: [], total: 0, counts: { asking: 0, running: 0, flagged: 0, needsYou: 0, scope: 0 }, hidden: 0, teams: [], branches };
}

/** Takes it in that page for the list as it was last read. */
export function takeListedChat(list: unknown) {
  if (typeof list !== "object" || list === null || !Array.isArray((list as SessionListResponse).sessions) || !Array.isArray((list as SessionListResponse).branches)) return;
  queryClient.setQueryData([...LISTS, { opened: true }], { status: 200, payload: list });
}
