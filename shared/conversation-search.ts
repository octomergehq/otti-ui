/** Conversation search across sessions:
 * the kinds of entries the index holds and the bounds of a query. */

/** `message`: a prompt (the user's, another agent's) or an agent's reply;
 * `tool`: a tool call, its name and input; `error`: a tool's error or a model
 * failure; `output`: a tool's output. */
export const CONVERSATION_SEARCH_KINDS = ["message", "tool", "error", "output"] as const;
export type ConversationSearchKind = (typeof CONVERSATION_SEARCH_KINDS)[number];

export const CONVERSATION_SEARCH_DEFAULT_LIMIT = 20;
export const CONVERSATION_SEARCH_MAX_LIMIT = 100;
export const CONVERSATION_SEARCH_MAX_QUERY_LENGTH = 256;

/** Whose matches a search keeps: `me`, only the caller's own messages (what
 * they typed or answered in their conversations); without it, every match. */
export const SEARCH_FROM = ["me"] as const;
export type SearchFrom = (typeof SEARCH_FROM)[number];

/**
 * The search page (`/search`): one
 * result per session, a page of `SESSION_SEARCH_PAGE_SIZE` at a time, each with
 * up to `SESSION_SEARCH_SNIPPETS` of its matches.
 *
 * - `best`: sessions whose name holds the words first, then those most about
 *   them (prompts count most), then the recent ones.
 * - `newest`: by each session's newest match.
 */
export const SESSION_SEARCH_SORTS = ["best", "newest"] as const;
export type SessionSearchSort = (typeof SESSION_SEARCH_SORTS)[number];
export const SESSION_SEARCH_PAGE_SIZE = 10;
/** Pages a search shows at most: further pages are refused, narrowing finds them. */
export const SESSION_SEARCH_MAX_PAGE = 50;
export const SESSION_SEARCH_SNIPPETS = 3;
