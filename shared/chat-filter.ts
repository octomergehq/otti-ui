/**
 * The list's filter: which conversations the sidebar lists, by their main
 * chat's title and tags, whether it is unseen, whether the user saved a draft
 * in it, and what their agents do. A small query language shared by the
 * sidebar, whose head and More build it and where it can be written, and the
 * API, which compiles it to SQL (and evaluates it for teammates' sessions,
 * `chatFilterMatches`).
 *
 *   bug, "fix the bug"   the main chat's title or one of its tags' names
 *                        contains the text, ignoring case
 *   #done                tagged done (exactly)
 *   unseen, seen         unseen or seen chats (also is:unseen, is:seen,
 *                        is:unread, is:read)
 *   draft                a chat of the conversation, the main chat or a
 *                        subagent, has the user's saved draft (also
 *                        is:draft)
 *   asking               an agent of the conversation, the main chat's or a
 *                        subagent's, asked the user something that is still
 *                        open, whatever it does meanwhile (also is:asking)
 *   running              ... is working: running, starting, stopping or
 *                        recovering interrupted work (also is:running)
 *   waiting              ... waits to continue by itself: for a timer, its
 *                        subagents, the model provider or its worker (also
 *                        is:waiting)
 *   stopped              ... stopped before finishing: the user stopped it,
 *                        its model failed, or its recovery waits for the
 *                        user (also is:stopped)
 *   done                 the main chat's agent finished its task: its last
 *                        run completed and it asks nothing (also is:done);
 *                        unlike the statuses above, its subagents don't
 *                        count
 *   not x, -x, !x        everything but x
 *   x y, x and y, x & y  both
 *   x or y, x | y        either
 *   ( … )                grouping
 *
 * `not` binds tightest, then `and`, then `or`: `#a or #b not #c` means
 * `#a or (#b and not #c)`. Keywords are case-insensitive; to search for a
 * keyword, quote it, as in `"running"`.
 */
import { isValidChatTagName } from "./chat-tags";

/** What a conversation's agents do, as the list filters by it. `done` is the main chat's alone. */
export const CHAT_STATUSES = ["asking", "running", "waiting", "stopped", "done"] as const;
export type ChatStatus = (typeof CHAT_STATUSES)[number];

export type ChatFilter =
  | { type: "text"; text: string }
  | { type: "tag"; name: string }
  | { type: "unseen" }
  | { type: "draft" }
  | { type: "status"; status: ChatStatus }
  | { type: "not"; operand: ChatFilter }
  | { type: "and"; operands: ChatFilter[] }
  | { type: "or"; operands: ChatFilter[] };

export type ChatFilterParse = { ok: true; filter: ChatFilter | null } | { ok: false; error: string };

export const CHAT_FILTER_MAX_LENGTH = 300;
export const CHAT_FILTER_MAX_TERMS = 16;
const MAX_DEPTH = 8;

type OperatorToken = { kind: "and" | "or" | "not" | "(" | ")"; text: string };
type Token = { kind: "term"; filter: ChatFilter } | OperatorToken;

class FilterSyntaxError extends Error {}

/** A word runs to whitespace, a parenthesis, `&`, `|` or a quote. */
const WORD = /^[^\s()&|"]+/;
const OPERATORS = new Set(["and", "or", "not"]);
const STATES = new Map<string, ChatFilter>([
  ["unseen", { type: "unseen" }],
  ["is:unseen", { type: "unseen" }],
  ["is:unread", { type: "unseen" }],
  ["seen", { type: "not", operand: { type: "unseen" } }],
  ["is:seen", { type: "not", operand: { type: "unseen" } }],
  ["is:read", { type: "not", operand: { type: "unseen" } }],
  ["draft", { type: "draft" }],
  ["is:draft", { type: "draft" }],
  ...CHAT_STATUSES.flatMap((status): Array<[string, ChatFilter]> => [
    [status, { type: "status", status }],
    [`is:${status}`, { type: "status", status }],
  ]),
]);

function tagTerm(raw: string): ChatFilter {
  const name = raw.toLowerCase();
  if (!name) throw new FilterSyntaxError("Type a tag name after #");
  if (!isValidChatTagName(name)) throw new FilterSyntaxError(`"${raw}" is not a tag name: use letters, digits and single dashes`);
  return { type: "tag", name };
}

function wordToken(raw: string): Token {
  const word = raw.toLowerCase();
  if (OPERATORS.has(word)) return { kind: word as "and" | "or" | "not", text: raw };
  const state = STATES.get(word);
  if (state) return { kind: "term", filter: state };
  if (word.startsWith("is:"))
    throw new FilterSyntaxError(`Unknown filter "${raw}": use is:unseen, is:seen, is:draft, is:asking, is:running, is:waiting, is:stopped or is:done, or quote it to search for it`);
  return { kind: "term", filter: { type: "text", text: raw } };
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let rest = input;
  while ((rest = rest.trimStart())) {
    const char = rest[0]!;
    if (char === "(" || char === ")") {
      tokens.push({ kind: char, text: char });
      rest = rest.slice(1);
    } else if (char === "&" || char === "|") {
      const doubled = rest[1] === char;
      tokens.push({ kind: char === "&" ? "and" : "or", text: doubled ? char + char : char });
      rest = rest.slice(doubled ? 2 : 1);
    } else if (char === "!" || char === "-") {
      // A leading ! or - negates; inside a word it is part of the word.
      tokens.push({ kind: "not", text: char });
      rest = rest.slice(1);
    } else if (char === "#") {
      const name = WORD.exec(rest.slice(1))?.[0] ?? "";
      tokens.push({ kind: "term", filter: tagTerm(name) });
      rest = rest.slice(1 + name.length);
    } else if (char === '"') {
      const end = rest.indexOf('"', 1);
      if (end === -1) throw new FilterSyntaxError('A " is missing its closing "');
      const text = rest.slice(1, end).trim();
      if (!text) throw new FilterSyntaxError("Put some text between the quotes");
      tokens.push({ kind: "term", filter: { type: "text", text } });
      rest = rest.slice(end + 1);
    } else {
      const word = WORD.exec(rest)![0];
      tokens.push(wordToken(word));
      rest = rest.slice(word.length);
    }
  }
  return tokens;
}

function negate(filter: ChatFilter): ChatFilter {
  return filter.type === "not" ? filter.operand : { type: "not", operand: filter };
}

function combine(type: "and" | "or", operands: ChatFilter[]): ChatFilter {
  const flat = operands.flatMap((operand) => (operand.type === type ? operand.operands : [operand]));
  return flat.length === 1 ? flat[0]! : { type, operands: flat };
}

function parseTokens(tokens: Token[]): ChatFilter {
  let index = 0;
  const peek = () => tokens[index];
  const startsTerm = (token: Token | undefined) => token?.kind === "term" || token?.kind === "not" || token?.kind === "(";
  function primary(depth: number): ChatFilter {
    const token = tokens[index++];
    if (!token) throw new FilterSyntaxError("The filter ends too early");
    if (token.kind === "term") return token.filter;
    if (token.kind === "(") {
      if (depth >= MAX_DEPTH) throw new FilterSyntaxError(`Nest at most ${MAX_DEPTH} parentheses`);
      if (peek()?.kind === ")") throw new FilterSyntaxError("Put something between ( and )");
      const inner = or(depth + 1);
      if (tokens[index++]?.kind !== ")") throw new FilterSyntaxError("A ( is missing its )");
      return inner;
    }
    if (token.kind === ")") throw new FilterSyntaxError("A ) has no (");
    throw new FilterSyntaxError(`"${token.text}" needs something before it`);
  }
  function unary(depth: number): ChatFilter {
    if (peek()?.kind !== "not") return primary(depth);
    index++;
    return negate(unary(depth));
  }
  function and(depth: number): ChatFilter {
    const operands = [unary(depth)];
    for (;;) {
      const token = peek();
      if (token?.kind === "and") {
        index++;
        if (!startsTerm(peek())) throw new FilterSyntaxError(`"${token.text}" needs something after it`);
        operands.push(unary(depth));
      } else if (startsTerm(token)) operands.push(unary(depth));
      else return combine("and", operands);
    }
  }
  function or(depth: number): ChatFilter {
    const operands = [and(depth)];
    while (peek()?.kind === "or") {
      const token = tokens[index++] as OperatorToken;
      if (!startsTerm(peek())) throw new FilterSyntaxError(`"${token.text}" needs something after it`);
      operands.push(and(depth));
    }
    return combine("or", operands);
  }
  const filter = or(0);
  if (index < tokens.length) {
    const token = tokens[index]!;
    throw new FilterSyntaxError(token.kind === ")" ? "A ) has no (" : "Unexpected text at the end");
  }
  return filter;
}

function countTerms(filter: ChatFilter): number {
  if (filter.type === "not") return countTerms(filter.operand);
  if (filter.type === "and" || filter.type === "or") return filter.operands.reduce((sum, operand) => sum + countTerms(operand), 0);
  return 1;
}

/** The filter the user typed, or what is wrong with it. Blank text filters nothing. */
export function parseChatFilter(input: string): ChatFilterParse {
  if (input.length > CHAT_FILTER_MAX_LENGTH) return { ok: false, error: `Use at most ${CHAT_FILTER_MAX_LENGTH} characters` };
  try {
    const tokens = tokenize(input);
    if (!tokens.length) return { ok: true, filter: null };
    const filter = parseTokens(tokens);
    if (countTerms(filter) > CHAT_FILTER_MAX_TERMS) return { ok: false, error: `Use at most ${CHAT_FILTER_MAX_TERMS} words, tags and states` };
    return { ok: true, filter };
  } catch (error) {
    if (error instanceof FilterSyntaxError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Text that reads back as the same search word; anything else is quoted. */
function isPlainWord(text: string): boolean {
  const word = text.toLowerCase();
  return /^[^\s()&|"!#-][^\s()&|"]*$/.test(text) && !OPERATORS.has(word) && !STATES.has(word) && !word.startsWith("is:");
}

const PRECEDENCE = { or: 1, and: 2, not: 3, text: 4, tag: 4, unseen: 4, draft: 4, status: 4 } as const;

/** The filter as text that parses back to it, with parentheses only where they are needed. */
export function formatChatFilter(filter: ChatFilter | null): string {
  if (!filter) return "";
  const format = (node: ChatFilter, outer: number): string => {
    const text =
      node.type === "text"
        ? isPlainWord(node.text)
          ? node.text
          : `"${node.text}"`
        : node.type === "tag"
          ? `#${node.name}`
          : node.type === "unseen" || node.type === "draft"
            ? node.type
            : node.type === "status"
              ? node.status
              : node.type === "not"
                ? node.operand.type === "unseen"
                  ? "seen"
                  : `not ${format(node.operand, PRECEDENCE.not)}`
                : node.operands.map((operand) => format(operand, PRECEDENCE[node.type])).join(node.type === "and" ? " " : " or ");
    const own = node.type === "not" && node.operand.type === "unseen" ? PRECEDENCE.unseen : PRECEDENCE[node.type];
    return own < outer ? `(${text})` : text;
  };
  return format(filter, 0);
}

function mentions(filter: ChatFilter | null, type: "text" | "tag" | "unseen" | "draft"): boolean {
  if (!filter) return false;
  if (filter.type === "not") return mentions(filter.operand, type);
  if (filter.type === "and" || filter.type === "or") return filter.operands.some((operand) => mentions(operand, type));
  return filter.type === type;
}

/** Whether the filter depends on what the user has seen. */
export function chatFilterUsesSeen(filter: ChatFilter | null): boolean {
  return mentions(filter, "unseen");
}

/** Whether the filter depends on the user's drafts. */
export function chatFilterUsesDraft(filter: ChatFilter | null): boolean {
  return mentions(filter, "draft");
}

/** The agent statuses the filter mentions. */
export function chatFilterStatuses(filter: ChatFilter | null): Set<ChatStatus> {
  const statuses = new Set<ChatStatus>();
  const visit = (node: ChatFilter) => {
    if (node.type === "status") statuses.add(node.status);
    else if (node.type === "not") visit(node.operand);
    else if (node.type === "and" || node.type === "or") node.operands.forEach(visit);
  };
  if (filter) visit(filter);
  return statuses;
}

/** Whether the filter depends on what the agents do. */
export function chatFilterUsesStatus(filter: ChatFilter | null): boolean {
  return chatFilterStatuses(filter).size > 0;
}

/** The tag names the filter mentions with #. */
export function chatFilterTagNames(filter: ChatFilter | null): string[] {
  if (!filter) return [];
  if (filter.type === "tag") return [filter.name];
  if (filter.type === "not") return chatFilterTagNames(filter.operand);
  if (filter.type === "and" || filter.type === "or") return [...new Set(filter.operands.flatMap(chatFilterTagNames))];
  return [];
}

/** Filters that all must match (`and`), leaving out the absent ones; null when none is left. */
export function allOfChatFilters(filters: ReadonlyArray<ChatFilter | null | undefined>): ChatFilter | null {
  const present = filters.filter((filter): filter is ChatFilter => !!filter);
  return present.length ? combine("and", present) : null;
}

/** Filters of which one must match (`or`), leaving out the absent ones; null when none is left. */
export function anyOfChatFilters(filters: ReadonlyArray<ChatFilter | null | undefined>): ChatFilter | null {
  const present = filters.filter((filter): filter is ChatFilter => !!filter);
  return present.length ? combine("or", present) : null;
}

/**
 * What the filter can know of a conversation outside SQL: a teammate's (the
 * server evaluates them, getSessionList) and one subagent of the user's (the
 * sidebar shows the subagents a filter matches through). `name` and `tags` are
 * its main chat's for a conversation, the session's own name for a subagent;
 * `statuses` are what its agents do (`executionChatStatuses`).
 */
export type ChatFilterFacts = {
  name: string | null;
  tags: readonly string[];
  unseen: boolean;
  draft: boolean;
  statuses: ReadonlySet<ChatStatus>;
};

/** A text term as the SQL compiles it: in the name, or in a tag's name with dashes for spaces and underscores. */
function textMatches(text: string, facts: ChatFilterFacts): boolean {
  const needle = text.toLowerCase();
  if (facts.name?.toLowerCase().includes(needle)) return true;
  const tagNeedle = needle.replace(/[\s_]+/g, "-");
  return facts.tags.some((tag) => tag.toLowerCase().includes(tagNeedle));
}

/** Whether a conversation (or one session, see ChatFilterFacts) matches the filter. No filter matches everything. */
export function chatFilterMatches(filter: ChatFilter | null, facts: ChatFilterFacts): boolean {
  if (!filter) return true;
  switch (filter.type) {
    case "text":
      return textMatches(filter.text, facts);
    case "tag":
      return facts.tags.includes(filter.name);
    case "unseen":
      return facts.unseen;
    case "draft":
      return facts.draft;
    case "status":
      return facts.statuses.has(filter.status);
    case "not":
      return !chatFilterMatches(filter.operand, facts);
    case "and":
      return filter.operands.every((operand) => chatFilterMatches(operand, facts));
    case "or":
      return filter.operands.some((operand) => chatFilterMatches(operand, facts));
  }
}

/** The execution facts the statuses read (shared/session-execution.ts `SessionExecution`). */
type StatusFacts = { status: string; waitKind?: string; pauseReason?: string; requests?: number };

/**
 * The statuses one session's execution counts for, as the server's SQL
 * (`STATUS_SQL`) reads them from runtime facts:
 * asking while requests to the user are open; running while it works,
 * starts, stops or recovers; waiting on a wait it ends by itself; stopped
 * after a Stop, a model failure or a recovery that waits for its owner; done
 * when its last run completed and it asks nothing. `done` counts for a
 * conversation only on its main session (`root`).
 */
export function executionChatStatuses(execution: StatusFacts, { root }: { root: boolean }): Set<ChatStatus> {
  const statuses = new Set<ChatStatus>();
  const asking = (execution.requests ?? 0) > 0 || (execution.status === "waiting" && execution.waitKind === "interactive");
  if (asking) statuses.add("asking");
  if (execution.status === "running" || execution.status === "queued" || execution.status === "recovering" || execution.status === "stopping") statuses.add("running");
  if (execution.status === "waiting" && execution.waitKind !== "interactive") statuses.add("waiting");
  if (execution.status === "stopped" || (execution.status === "paused" && execution.pauseReason === "recovery")) statuses.add("stopped");
  if (root && execution.status === "completed" && !asking) statuses.add("done");
  return statuses;
}
