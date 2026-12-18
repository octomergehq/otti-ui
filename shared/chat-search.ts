import type { MessageOrigin } from "./message-origin";

/** Search offsets are UTF-16 offsets within snippet, suitable for String.slice. */
export interface ChatSearchResult {
  id: string;
  role: "user" | "assistant";
  origin?: MessageOrigin;
  sender?: string;
  snippet: string;
  matchStart: number;
  matchEnd: number;
}

export interface ChatSearchPage {
  results: ChatSearchResult[];
  nextCursor: string | null;
}

export const CHAT_SEARCH_DEFAULT_LIMIT = 20;
export const CHAT_SEARCH_MAX_LIMIT = 50;
export const CHAT_SEARCH_MAX_QUERY_LENGTH = 256;
