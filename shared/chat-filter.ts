/**
 * The list's filter: which conversations the sidebar lists, by their main
 * chat's title, whether it is unseen, whether the user saved a draft
 * in it, what their agents do, the pull request of their branch, their
 * project, their branch's name, and when they were last active or created. A
 * small query language shared by the sidebar, whose head and View build it and
 * where it can be written, whose sections have rules in it
 * (sidebar-sections.ts), and the API, which compiles it to SQL (and evaluates
 * it for teammates' sessions, `chatFilterMatches`).
 *
 *   bug, "fix the bug"   the main chat's title contains the text, ignoring
 *                        case
 *   needs-you            the user's own conversation that is theirs to act
 *                        on: it has a to-do for them that is due, an agent of
 *                        it asked them something, its recovery waits for them,
 *                        or it failed and they haven't opened it (also
 *                        is:needs-you); never a teammate's
 *   done                 a conversation that stands in Done: it has nothing
 *                        left for the user (also is:done)
 *   unseen, seen         unseen or seen chats (also is:unseen, is:seen,
 *                        is:unread, is:read)
 *   draft                a chat of the conversation, the main chat or a
 *                        subagent, has the user's saved draft (also
 *                        is:draft)
 *   asking               an agent of the conversation, the main chat's or a
 *                        subagent's, asked the user something that is still
 *                        open, whatever it does meanwhile (also is:asking)
 *   running              ... is working: running, starting, stopping or
 *                        continuing after an interruption (also is:running)
 *   waiting              ... waits to continue by itself: for a timer, its
 *                        subagents, the model provider or its worker (also
 *                        is:waiting)
 *   stopped              ... stopped before finishing: the user stopped it,
 *                        its model failed, or its recovery waits for the
 *                        user (also is:stopped)
 *   finished             the main chat's agent finished its task: its last
 *                        run completed and it asks nothing (also is:finished);
 *                        unlike the statuses above, its subagents don't
 *                        count
 *   pr:open              the pull request of the main chat's branch is open,
 *                        as a draft too; also pr:draft, pr:merged, pr:closed,
 *                        and pr:none: its branch has none, or it is on no
 *                        branch. One known only by its link, whose state
 *                        nobody knows, is none of these
 *   project:storefront   the main chat is in the project the list calls so,
 *                        ignoring case; a team's also by its repository, as in
 *                        project:acme/api; project:none, it has no project
 *   branch:login         its branch's name contains the text, ignoring case
 *   active:7d            the conversation was last active within the last 7
 *                        days; also 1h, 1d, 30d, 90d, and today, the person's
 *                        own day
 *   created:7d           the main chat was created within them
 *   not x, -x, !x        everything but x
 *   x y, x and y, x & y  both
 *   x or y, x | y        either
 *   ( … )                grouping
 *
 * `not` binds tightest, then `and`, then `or`: `a or b not c` means
 * `a or (b and not c)`. Keywords are case-insensitive; to search for a
 * keyword, quote it, as in `"running"`. After a colon, quotes hold what a word
 * can't, as in `branch:"fix (part 2)"`, and a project whose name is none, as in
 * `project:"none"`. A quote inside quotes is written twice: `"the ""new"" one"`.
 */
import type { BranchReview } from "./branch-state";
import { SESSION_TABLE_PERIOD_MS, SESSION_TABLE_PERIODS } from "./session-table";

/** What a conversation's agents do, as the list filters by it. `finished` is the main chat's alone. */
export const CHAT_STATUSES = ["asking", "running", "waiting", "stopped", "finished"] as const;
export type ChatStatus = (typeof CHAT_STATUSES)[number];
/** The pull request of a chat's branch, as the list filters by it: `open` takes drafts too, `none` is a chat without one. */
export const CHAT_REVIEW_STATES = ["open", "draft", "merged", "closed", "none"] as const;
export type ChatReviewState = (typeof CHAT_REVIEW_STATES)[number];
/** Since when a chat was active, or created: the last hour, day, 7, 30 or 90 days, or the person's own day. */
export const CHAT_PERIODS = [...SESSION_TABLE_PERIODS, "today"] as const;
export type ChatPeriod = (typeof CHAT_PERIODS)[number];

/** One word of a filter: what isn't `not`, `and` or `or`. */
export type ChatFilterTerm =
  | { type: "text"; text: string }
  | { type: "needs-you" }
  | { type: "done" }
  | { type: "unseen" }
  | { type: "draft" }
  | { type: "status"; status: ChatStatus }
  | { type: "review"; state: ChatReviewState }
  /** Null: no project. */
  | { type: "project"; project: string | null }
  | { type: "branch"; text: string }
  | { type: "period"; of: "active" | "created"; within: ChatPeriod };
export type ChatFilter =
  | ChatFilterTerm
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
/** What starts a word that has a value after its colon. */
const FIELD = /^(pr|project|branch|active|created):/i;
const OPERATORS = new Set(["and", "or", "not"]);
const STATES = new Map<string, ChatFilter>([
  ["needs-you", { type: "needs-you" }],
  ["is:needs-you", { type: "needs-you" }],
  ["done", { type: "done" }],
  ["is:done", { type: "done" }],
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

function wordToken(raw: string): Token {
  const word = raw.toLowerCase();
  if (OPERATORS.has(word)) return { kind: word as "and" | "or" | "not", text: raw };
  const state = STATES.get(word);
  if (state) return { kind: "term", filter: state };
  if (word.startsWith("is:"))
    throw new FilterSyntaxError(`Unknown filter "${raw}": use is:needs-you, is:done, is:unseen, is:seen, is:draft, is:asking, is:running, is:waiting, is:stopped or is:finished, or quote it to search for it`);
  return { kind: "term", filter: { type: "text", text: raw } };
}

const orList = (words: readonly string[]) => `${words.slice(0, -1).join(", ")} or ${words.at(-1)}`;

/** The term of a field with its value, as typed: a word, which may be missing, or what stood in quotes. */
function fieldTerm(field: string, value: string, quoted: boolean): ChatFilterTerm {
  const name = field.toLowerCase(), word = value.toLowerCase();
  const oneOf = <T extends string>(values: readonly T[]): T => {
    const known = values.find((candidate) => candidate === word);
    if (known === undefined) throw new FilterSyntaxError(`Unknown filter "${field}:${value}": use ${orList(values.map((candidate) => `${name}:${candidate}`))}, or quote it to search for it`);
    return known;
  };
  switch (name) {
    case "pr":
      return { type: "review", state: oneOf(CHAT_REVIEW_STATES) };
    case "project":
      if (!value) throw new FilterSyntaxError("Write a project's name after project:, or project:none");
      return { type: "project", project: word === "none" && !quoted ? null : value };
    case "branch":
      if (!value) throw new FilterSyntaxError("Write some of the branch's name after branch:");
      return { type: "branch", text: value };
    default:
      return { type: "period", of: name === "active" ? "active" : "created", within: oneOf(CHAT_PERIODS) };
  }
}

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let rest = input;
  /** What stands between the quote `rest` starts with and the one that ends it, which it goes on after. Two in a row are a
   * quote in the text. */
  const quoted = () => {
    const [written] = /^"(?:[^"]|"")*"(?!")/.exec(rest) ?? [];
    if (written === undefined) throw new FilterSyntaxError('A " is missing its closing "');
    const text = written.slice(1, -1).replaceAll('""', '"').trim();
    if (!text) throw new FilterSyntaxError("Put some text between the quotes");
    rest = rest.slice(written.length);
    return text;
  };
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
    } else if (char === '"') {
      tokens.push({ kind: "term", filter: { type: "text", text: quoted() } });
    } else {
      const field = FIELD.exec(rest)?.[1];
      if (field) rest = rest.slice(field.length + 1);
      if (field && rest[0] === '"') {
        tokens.push({ kind: "term", filter: fieldTerm(field, quoted(), true) });
        continue;
      }
      const word = WORD.exec(rest)?.[0] ?? "";
      tokens.push(field ? { kind: "term", filter: fieldTerm(field, word, false) } : wordToken(word));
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

/** The filter the user typed, or what is wrong with it. Blank text filters nothing. */
export function parseChatFilter(input: string): ChatFilterParse {
  if (input.length > CHAT_FILTER_MAX_LENGTH) return { ok: false, error: `Use at most ${CHAT_FILTER_MAX_LENGTH} characters` };
  try {
    const tokens = tokenize(input);
    if (!tokens.length) return { ok: true, filter: null };
    const filter = parseTokens(tokens);
    if (termsOf(filter).length > CHAT_FILTER_MAX_TERMS) return { ok: false, error: `Use at most ${CHAT_FILTER_MAX_TERMS} words and states` };
    return { ok: true, filter };
  } catch (error) {
    if (error instanceof FilterSyntaxError) return { ok: false, error: error.message };
    throw error;
  }
}

/** Text that reads back as the same search word; anything else is quoted. A word that starts with `#` is too: a server
 * from before `#` was an ordinary character reads a bare one another way. */
function isPlainWord(text: string): boolean {
  const word = text.toLowerCase();
  return /^[^\s()&|"!#-][^\s()&|"]*$/.test(text) && !OPERATORS.has(word) && !STATES.has(word) && !word.startsWith("is:") && !FIELD.test(text);
}

const quote = (text: string) => `"${text.replaceAll('"', '""')}"`;
/** What stands after a field's colon: a word, or in quotes what isn't one. */
const fieldValue = (value: string) => (WORD.exec(value)?.[0] === value ? value : quote(value));

/** A term as it is written. */
function termText(term: ChatFilterTerm): string {
  switch (term.type) {
    case "text":
      return isPlainWord(term.text) ? term.text : quote(term.text);
    case "status":
      return term.status;
    case "review":
      return `pr:${term.state}`;
    case "project":
      return `project:${term.project === null ? "none" : term.project.toLowerCase() === "none" ? quote(term.project) : fieldValue(term.project)}`;
    case "branch":
      return `branch:${fieldValue(term.text)}`;
    case "period":
      return `${term.of}:${term.within}`;
    default:
      return term.type;
  }
}

const PRECEDENCE = { or: 1, and: 2, not: 3, term: 4 } as const;

/** The filter as text that parses back to it, with parentheses only where they are needed. */
export function formatChatFilter(filter: ChatFilter | null): string {
  if (!filter) return "";
  const format = (node: ChatFilter, outer: number): string => {
    const write = (own: number, text: string) => (own < outer ? `(${text})` : text);
    switch (node.type) {
      case "not":
        return node.operand.type === "unseen" ? "seen" : write(PRECEDENCE.not, `not ${format(node.operand, PRECEDENCE.not)}`);
      case "and":
      case "or":
        return write(PRECEDENCE[node.type], node.operands.map((operand) => format(operand, PRECEDENCE[node.type])).join(node.type === "and" ? " " : " or "));
      default:
        return termText(node);
    }
  };
  return format(filter, 0);
}

/** The filter's terms, whatever stands before or between them. */
function termsOf(filter: ChatFilter | null): ChatFilterTerm[] {
  if (!filter) return [];
  if (filter.type === "not") return termsOf(filter.operand);
  if (filter.type === "and" || filter.type === "or") return filter.operands.flatMap(termsOf);
  return [filter];
}
const mentions = (filter: ChatFilter | null, ...types: ChatFilterTerm["type"][]) => termsOf(filter).some((term) => types.includes(term.type));

/** Whether the filter depends on what the user has seen. */
export function chatFilterUsesSeen(filter: ChatFilter | null): boolean {
  return mentions(filter, "unseen", "needs-you", "done");
}

/** Whether the filter asks which chats are done. */
export function chatFilterUsesDone(filter: ChatFilter | null): boolean {
  return mentions(filter, "done");
}

/** Whether the filter asks where chats stand: which are done, or which need the user. */
export function chatFilterUsesStanding(filter: ChatFilter | null): boolean {
  return mentions(filter, "needs-you", "done");
}

/** Whether the filter depends on the user's drafts. */
export function chatFilterUsesDraft(filter: ChatFilter | null): boolean {
  return mentions(filter, "draft");
}

/** Whether the filter depends on the pull requests of the chats' branches. */
export function chatFilterUsesReview(filter: ChatFilter | null): boolean {
  return mentions(filter, "review");
}

/** Whether the filter depends on the names of the chats' branches. */
export function chatFilterUsesBranch(filter: ChatFilter | null): boolean {
  return mentions(filter, "branch");
}

/** The periods the filter depends on: what it lets in changes as time passes, and with `today` by the person's own day. */
export function chatFilterPeriods(filter: ChatFilter | null): Set<ChatPeriod> {
  return new Set(termsOf(filter).flatMap((term) => (term.type === "period" ? [term.within] : [])));
}

/** The agent statuses the filter depends on. */
export function chatFilterStatuses(filter: ChatFilter | null): Set<ChatStatus> {
  return new Set(termsOf(filter).flatMap((term): ChatStatus[] => (term.type === "status" ? [term.status] : term.type === "needs-you" ? ["asking", "stopped"] : [])));
}

/** Whether the filter depends on what the agents do. */
export function chatFilterUsesStatus(filter: ChatFilter | null): boolean {
  return chatFilterStatuses(filter).size > 0;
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
 * sidebar shows the subagents a filter matches through). `name` is
 * its main chat's for a conversation, the session's own name for a subagent;
 * `statuses` are what its agents do (`executionChatStatuses`).
 */
export type ChatFilterFacts = {
  name: string | null;
  /** The user's to act on (`needs-you`): never a teammate's. */
  needsYou: boolean;
  done: boolean;
  unseen: boolean;
  draft: boolean;
  statuses: ReadonlySet<ChatStatus>;
  /** The review of its branch, as its row shows it: null for none, as for a primary branch and a chat on no branch. */
  review: Pick<BranchReview, "state"> | null;
  /** The names of the project it is in: a reader's own project has one, a team's several, and null is among them for a
   * chat without a project, which has a name in the list where it is a teammate's (`teamProjectFilterNames`). */
  projects: ReadonlyArray<string | null>;
  /** Its branch's name. */
  branch: string | null;
  /** The conversation's last activity and its main chat's creation, in epoch milliseconds. */
  activeAt: number;
  createdAt: number;
};

/** What periods are counted from, in epoch milliseconds: now, and when the person's day began. */
export type ChatFilterClock = { now: number; today: number };
/** When a period began. */
export const chatFilterSince = (within: ChatPeriod, clock: ChatFilterClock): number => (within === "today" ? clock.today : clock.now - SESSION_TABLE_PERIOD_MS[within]);

/** Whether a conversation (or one session, see ChatFilterFacts) matches the filter. No filter matches everything. */
export function chatFilterMatches(filter: ChatFilter | null, facts: ChatFilterFacts, clock: ChatFilterClock): boolean {
  if (!filter) return true;
  switch (filter.type) {
    case "text":
      return !!facts.name?.toLowerCase().includes(filter.text.toLowerCase());
    case "needs-you":
      return facts.needsYou;
    case "done":
      return facts.done;
    case "unseen":
      return facts.unseen;
    case "draft":
      return facts.draft;
    case "status":
      return facts.statuses.has(filter.status);
    case "review":
      return filter.state === "none" ? !facts.review : facts.review?.state === filter.state || (filter.state === "open" && facts.review?.state === "draft");
    case "project": {
      const project = filter.project?.toLowerCase() ?? null;
      return facts.projects.some((name) => (name?.toLowerCase() ?? null) === project);
    }
    case "branch":
      return !!facts.branch?.toLowerCase().includes(filter.text.toLowerCase());
    case "period":
      return (filter.of === "active" ? facts.activeAt : facts.createdAt) >= chatFilterSince(filter.within, clock);
    case "not":
      return !chatFilterMatches(filter.operand, facts, clock);
    case "and":
      return filter.operands.every((operand) => chatFilterMatches(operand, facts, clock));
    case "or":
      return filter.operands.some((operand) => chatFilterMatches(operand, facts, clock));
  }
}

/** The execution facts the statuses read (shared/session-execution.ts `SessionExecution`). */
type StatusFacts = { status: string; waitKind?: string; pauseReason?: string; requests?: number; aside?: object };

/** Whether one session's agent asks its owner something that they didn't put aside. */
export const executionAsks = (execution: StatusFacts): boolean => (execution.requests ?? 0) > 0 || (execution.status === "waiting" && execution.waitKind === "interactive");

/** Whether one session's agent waits for its owner: it asked them something, or its recovery is theirs to start. */
export function executionNeedsOwner(execution: StatusFacts): boolean {
  return executionAsks(execution) || (execution.status === "paused" && execution.pauseReason === "recovery");
}

/**
 * The statuses one session's execution counts for, as the server's SQL
 * (`STATUS_SQL`) reads them from runtime facts:
 * asking while requests to the user are open, also those they put aside; running while it works,
 * starts, stops or recovers; waiting on a wait it ends by itself; stopped
 * after a Stop, a model failure or a recovery that waits for its owner;
 * finished when its last run completed and it asks nothing. `finished` counts for a
 * conversation only on its main session (`root`).
 */
export function executionChatStatuses(execution: StatusFacts, { root }: { root: boolean }): Set<ChatStatus> {
  const statuses = new Set<ChatStatus>();
  const asking = executionAsks(execution) || !!execution.aside;
  if (asking) statuses.add("asking");
  if (execution.status === "running" || execution.status === "queued" || execution.status === "recovering" || execution.status === "stopping") statuses.add("running");
  if (execution.status === "waiting" && execution.waitKind !== "interactive") statuses.add("waiting");
  if (execution.status === "stopped" || (execution.status === "paused" && execution.pauseReason === "recovery")) statuses.add("stopped");
  if (root && execution.status === "completed" && !asking) statuses.add("finished");
  return statuses;
}
