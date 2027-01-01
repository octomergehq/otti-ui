/**
 * The sidebar's list as this tab last read it (list-data.ts), whatever it is grouped, filtered or paged by. What opens
 * from the list shows what the list says of it until its own answer has come: a chat its name, its branch its marks.
 */
import { queryClient } from "@/api/client";
import type { SessionListResponse } from "../../../contract";

export function latestSessionList(): SessionListResponse | undefined {
  // Its own answers, not those of a table of chats, of Needs you or of New Chat, which have a name for their key.
  const lists = queryClient.getQueryCache().findAll({ queryKey: ["getRecentChats", "list"], predicate: ({ queryKey }) => typeof queryKey[2] === "object" });
  const latest = lists.reduce<(typeof lists)[number] | undefined>((last, list) => (list.state.data && list.state.dataUpdatedAt >= (last?.state.dataUpdatedAt ?? 0) ? list : last), undefined);
  return (latest?.state.data as { payload?: SessionListResponse } | undefined)?.payload;
}
