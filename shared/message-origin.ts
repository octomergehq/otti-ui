/**
 * Server-derived provenance of a user-role chat message.
 *
 * `origin` is authoritative: every server entrypoint overwrites whatever a
 * caller supplied with the identity it can prove from the authenticated
 * credential (browser session, user CLI credential, or an agent-shell worker
 * credential bound to a process run of one session). `sender` is only the
 * caller's display title and is never treated as identity or authorization.
 *
 * Kept dependency-free: the server, the agent worker thread, the CLI, and the
 * web UI all read it, and `mock.module` patches leak across test files. Its
 * one import, the message kinds, is dependency-free too.
 */

import { normalizeAgentMessageKind } from "@ricsam/r5d-api/message-kind";
import type { ModelSpeed } from "@ricsam/r5d-api/model-options";

/**
 * Who wrote a person's message that isn't the chat's owner: a teammate with the owner's prompt access, whose message is
 * the owner's, sent as the owner; or, in a team's own chat (`team`, its name), the member who wrote it. Server-derived
 * from the writer's sign-in like the rest of the origin; their name and handle as they were when they sent it.
 */
export type MessageSentBy = { userId: string; name: string; handle: string; team?: string };

export type MessageOrigin =
  /** A recovered assignment whose original author was not recorded. */
  | { kind: "unattributed" }
  /** A person: browser session, device login, or API key. A teammate's message sent with the owner's prompt access, and
   * a member's in a team's own chat, names its writer (`sentBy`); without it the conversation's owner wrote it. `othersBehind`: it came with a sign-in or a key
   * that someone else could have copied, who had prompt access to a chat of the owner's since it was made. */
  | { kind: "user"; sentBy?: MessageSentBy; othersBehind?: true }
  /** An agent shell whose worker credential is bound to exactly one session's process runs. `workerLabel` is empty for a
   * reader who isn't told it, as anyone who reads a published chat. `othersBehind`: someone else could have copied that
   * credential, or has had a hand in the session that sent it. */
  | { kind: "agent"; sessionId: string; sessionName?: string; workerLabel: string; othersBehind?: true }
  /** A worker-scoped credential with no single verifiable source session (system PTY, managed worker, ambiguous binding). */
  | { kind: "worker"; workerLabel: string }
  /** A notice the platform generated itself, optionally about a session (for example a finished sub-agent). */
  | { kind: "platform"; sessionId?: string; sessionName?: string };

/**
 * A message that moved its recipient to another worker before it was
 * delivered: `r5dctl session prompt --move-to` (and the answers'
 * `--move-to`), and a message or a reply from the chat that names
 * another worker for a chat that isn't running. Server-derived
 * like `origin`; `from` is null when the conversation had no worker. A
 * message delivered while the agent runs moves its recipient when it is
 * delivered and names no move.
 */
export type MessageWorkerMove = { from: string | null; to: string };

/**
 * A model a conversation runs on, as an agent names it: the catalog model's
 * ID, the effort it runs at (absent for a model without efforts), its speed
 * and Daybreak when they aren't the default, and its provider, the
 * connection's name (`otti get models` lists them all).
 */
export type MessageModelRun = { model: string; effort?: string; speed?: ModelSpeed; daybreak?: boolean; provider?: string };

/**
 * A delivered message that changed the model, effort or provider its
 * conversation runs on: what the conversation runs on from the message on
 * (`to`) and what it ran on before it (`from`, absent when that can no
 * longer be named). Server-derived when the message is delivered, like
 * `workerMove`: the selection the message runs on against the one in effect
 * before it, both resolved as `describe session` resolves them.
 */
export type MessageModelChange = { from?: MessageModelRun; to: MessageModelRun };

export type MessageAttributionInput = {
  origin?: MessageOrigin;
  sender?: string;
  /** Persisted display data: read through `normalizeMessageWorkerMove`. */
  workerMove?: unknown;
  /** What the message asks of its recipient, as its sender says.
   * Persisted display data: read through `normalizeAgentMessageKind`. */
  messageKind?: unknown;
  /** Persisted display data: read through `normalizeMessageModelChange`. */
  modelChange?: unknown;
};

const TITLE_LIMIT = 80;
const IDENTIFIER_LIMIT = 120;

/** Remove control characters and line breaks so a label can never open a new line or fake a header. */
function sanitizeInline(value: string, limit: number): string {
  let compact = "";
  for (const character of value) {
    const code = character.codePointAt(0) ?? 0;
    const control = code < 0x20 || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;
    compact += control ? " " : character;
  }
  compact = compact.replace(/\s+/g, " ").trim();
  if (compact.length > limit) compact = `${compact.slice(0, limit - 1)}…`;
  return compact;
}

/** Identifiers are shown unquoted; anything outside a conservative character set is replaced. */
function sanitizeIdentifier(value: string): string {
  const compact = sanitizeInline(value, IDENTIFIER_LIMIT).replace(/[^A-Za-z0-9._:@/+-]/g, "?");
  return compact || "?";
}

/** Free-text titles and names are always quoted, with quotes and backslashes escaped. */
function quoteTitle(value: string): string {
  return JSON.stringify(sanitizeInline(value, TITLE_LIMIT));
}

function isNonEmptyString(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}

function isMessageSentBy(value: unknown): value is MessageSentBy {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  return isNonEmptyString(record.userId) && typeof record.name === "string" && typeof record.handle === "string" && (record.team === undefined || typeof record.team === "string");
}

/** The recognised fields of a persisted teammate: whoever saved a draft or moved the chat with the owner's prompt access;
 * anything else is undefined. */
export function normalizeMessageSentBy(value: unknown): MessageSentBy | undefined {
  return isMessageSentBy(value) ? { userId: value.userId, name: value.name, handle: value.handle } : undefined;
}

export function isMessageOrigin(value: unknown): value is MessageOrigin {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const record = value as Record<string, unknown>;
  switch (record.kind) {
    case "unattributed":
      return true;
    case "user":
      return record.sentBy === undefined || isMessageSentBy(record.sentBy);
    case "agent":
      return (
        isNonEmptyString(record.sessionId) &&
        typeof record.workerLabel === "string" &&
        (record.sessionName === undefined || typeof record.sessionName === "string")
      );
    case "worker":
      return typeof record.workerLabel === "string";
    case "platform":
      return (
        (record.sessionId === undefined || isNonEmptyString(record.sessionId)) &&
        (record.sessionName === undefined || typeof record.sessionName === "string")
      );
    default:
      return false;
  }
}

/** A persisted move's recognised fields; anything else, or a "move" to the worker it came from, is undefined. A move whose
 * reader isn't told the workers names none (`to` empty). */
export function normalizeMessageWorkerMove(value: unknown): MessageWorkerMove | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const { from, to } = value as Record<string, unknown>;
  if (!(isNonEmptyString(to) || to === "") || !(from === null || isNonEmptyString(from)) || from === to) return undefined;
  return { from, to };
}

function normalizeMessageModelRun(value: unknown): MessageModelRun | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const { model, effort, speed, daybreak, provider } = value as Record<string, unknown>;
  if (!isNonEmptyString(model)) return undefined;
  return {
    model,
    ...(typeof effort === "string" && /^[a-z]{1,16}$/.test(effort) ? { effort } : {}),
    ...(speed === "fast" ? { speed } : {}),
    ...(daybreak === true ? { daybreak } : {}),
    ...(isNonEmptyString(provider) ? { provider } : {}),
  };
}

/** A persisted model change's recognised fields; anything else, or a "change" to the model it came from, is undefined. */
export function normalizeMessageModelChange(value: unknown): MessageModelChange | undefined {
  if (!value || typeof value !== "object" || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  const to = normalizeMessageModelRun(record.to);
  if (!to) return undefined;
  const from = normalizeMessageModelRun(record.from);
  if (from && from.model === to.model && from.effort === to.effort && from.speed === to.speed && from.daybreak === to.daybreak && from.provider === to.provider) return undefined;
  return { ...(from ? { from } : {}), to };
}

/** Copy only the recognised fields of a persisted or transported origin; unknown shapes become undefined. */
export function normalizeMessageOrigin(value: unknown): MessageOrigin | undefined {
  if (!isMessageOrigin(value)) return undefined;
  switch (value.kind) {
    case "unattributed":
      return { kind: "unattributed" };
    case "user":
      return value.sentBy
        ? { kind: "user", sentBy: { userId: value.sentBy.userId, name: value.sentBy.name, handle: value.sentBy.handle, ...(value.sentBy.team === undefined ? {} : { team: value.sentBy.team }) } }
        : { kind: "user", ...(value.othersBehind === true ? { othersBehind: true } : {}) };
    case "agent":
      return {
        kind: "agent",
        sessionId: value.sessionId,
        workerLabel: value.workerLabel,
        ...(isNonEmptyString(value.sessionName) ? { sessionName: value.sessionName } : {}),
        ...(value.othersBehind === true ? { othersBehind: true } : {}),
      };
    case "worker":
      return { kind: "worker", workerLabel: value.workerLabel };
    case "platform":
      return {
        kind: "platform",
        ...(isNonEmptyString(value.sessionId) ? { sessionId: value.sessionId } : {}),
        ...(isNonEmptyString(value.sessionName) ? { sessionName: value.sessionName } : {}),
      };
  }
}

/**
 * Identity equality for replay and dedupe checks. Display names are ignored:
 * a session can be named between two retries of the same message. A
 * teammate's message (`sentBy`) is theirs: neither the owner's nor another
 * teammate's.
 */
export function sameMessageOrigin(left: MessageOrigin | undefined, right: MessageOrigin | undefined): boolean {
  if (!left || !right) return left === right;
  if (left.kind !== right.kind) return false;
  switch (left.kind) {
    case "unattributed":
      return true;
    case "user":
      return right.kind === "user" && (left.sentBy?.userId ?? null) === (right.sentBy?.userId ?? null);
    case "agent":
      return right.kind === "agent" && left.sessionId === right.sessionId && left.workerLabel === right.workerLabel;
    case "worker":
      return right.kind === "worker" && left.workerLabel === right.workerLabel;
    case "platform":
      return right.kind === "platform" && (left.sessionId ?? null) === (right.sessionId ?? null);
  }
}

/**
 * A sender's key: two messages with an origin share it exactly when
 * `sameMessageOrigin` holds, so a session renamed between its messages is one
 * sender. A message without an origin is keyed by its caller-supplied
 * title, its only hint of a sender.
 */
export function messageSenderKey(input: MessageAttributionInput): string {
  const origin = input.origin;
  if (!origin) return `unverified:${isNonEmptyString(input.sender) ? input.sender.trim() : ""}`;
  switch (origin.kind) {
    case "unattributed":
      return origin.kind;
    case "user":
      return origin.sentBy ? `user:${origin.sentBy.userId}` : origin.kind;
    case "agent":
      return `agent:${origin.sessionId}:${origin.workerLabel}`;
    case "worker":
      return `worker:${origin.workerLabel}`;
    case "platform":
      return `platform:${origin.sessionId ?? ""}`;
  }
}

/** Historical sender titles prove no identity; untitled historical messages remain human. */
export function recordedMessageOrigin(input: { origin?: unknown; sender?: unknown }): MessageOrigin | undefined {
  return normalizeMessageOrigin(input.origin) ?? (isNonEmptyString(input.sender) ? undefined : { kind: "user" });
}

export function isVerifiedAgentOrigin(origin: MessageOrigin | undefined): origin is Extract<MessageOrigin, { kind: "agent" }> {
  return origin?.kind === "agent";
}

/** Who wrote a person's message that isn't the chat's owner; none for the owner's
 * own messages and for every other sender. */
export function messageSentBy(input: { origin?: MessageOrigin }): MessageSentBy | undefined {
  return input.origin?.kind === "user" ? input.origin.sentBy : undefined;
}

/** A teammate as a label names them: their name, else their handle. */
export function sentByName(sentBy: MessageSentBy): string {
  return sanitizeInline(sentBy.name, TITLE_LIMIT) || `@${sanitizeIdentifier(sentBy.handle)}`;
}

/** A teammate as the agent reads their name: `teammate "Priya Shah" (@priya)`. */
export function describeTeammate(person: { name: string; handle: string }): string {
  return `teammate ${quoteTitle(person.name || person.handle)} (@${sanitizeIdentifier(person.handle)})`;
}

/** The members of a team as the agent reads them: `anyone in team "Acme"`. */
export function describeTeamMembers(team: { name: string }): string {
  return `anyone in team ${quoteTitle(team.name)}`;
}

/** Who wrote a message that isn't the chat's owner, as the agent reads them: `teammate "Priya Shah" (@priya), who has
 * prompt access to this chat`, or, in a team's own chat, `team member "Priya Shah" (@priya)`. */
export function describeSentBy(sentBy: MessageSentBy): string {
  if (sentBy.team !== undefined) return `team member ${quoteTitle(sentBy.name || sentBy.handle)} (@${sanitizeIdentifier(sentBy.handle)})`;
  return `${describeTeammate(sentBy)}, who has prompt access to this chat`;
}

/** Whether a message came from a person rather than another agent, a worker shell, or the platform. */
export function isHumanMessageOrigin(input: MessageAttributionInput): boolean {
  if (input.origin) return input.origin.kind === "user";
  // Recorded before origin tracking: a caller-supplied title is the only hint of a non-human sender.
  return !isNonEmptyString(input.sender);
}

function describeSessionReference(sessionId: string, sessionName: string | undefined): string {
  const named = isNonEmptyString(sessionName) ? ` ${quoteTitle(sessionName)}` : "";
  return `session ${sanitizeIdentifier(sessionId)}${named}`;
}

/**
 * Whether an attribution names workers (`workers`, default true): a teammate's
 * read of a shared session names none, so its agents' messages, worker shells
 * and worker moves read without the worker's label. The recipient agent's own
 * header always names them.
 */
export type WorkerNaming = { workers?: boolean };
/** Whether an attribution says the sender's worker: its reader is told workers, and this one's label. */
const namesWorker = (origin: MessageOrigin | undefined, naming: WorkerNaming): boolean =>
  naming.workers !== false && !!origin && "workerLabel" in origin && origin.workerLabel !== "";

/** A label (`WORKER_LABEL_PATTERN`) where a template writes one bare: lazy,
 * so the words the template writes after it decide where it ends, and a
 * sentence's period is never part of it. */
const BARE_LABEL = "[A-Za-z0-9][A-Za-z0-9_.-]{0,62}?";
/** One such label or several, as a sentence lists them: "laptop", "laptop or server", "laptop, server and tower". */
const BARE_LABELS = `${BARE_LABEL}(?:(?:, ${BARE_LABEL})* (?:and|or) ${BARE_LABEL})?`;
/** Where an attribution's label ends: a separator, the header's bracket, a sentence's end. */
const ATTRIBUTION_END = "(?=[\\s;:,\\])]|\\.(?:\\s|$)|$)";
/** `WORKER_LABEL_PATTERN`'s rule (credential-scopes.ts), here since this module stays dependency-free. */
const WORKER_LABEL = /^[A-Za-z0-9][A-Za-z0-9_.-]{0,62}$/;
/** What a remote's command has before its own ID: `remote:laptop:agent:…`. */
const REMOTE_OF_RUN = "\\bremote:[A-Za-z0-9][A-Za-z0-9_.-]{0,62}:(?=agent:)";

/**
 * Where the product's own texts put a worker, each alternative named for
 * `withoutWorkerNames`: the templates of the statuses and the platform's
 * notices a teammate reads. A label anywhere else is never touched: a label
 * can also be an ordinary word ("main", "home", "a"), and a branch, a path or
 * a JSON value spelled like one names no worker. `known` are the workers the
 * conversation's records name, for the templates that quote one without the
 * word "worker"; every other position takes any label.
 */
function workerPositions(known: readonly string[]): RegExp {
  const labels = known.map((label) => label.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|");
  return new RegExp(
    [
      // Every quoted worker: "Paused: worker 'laptop' is offline", "Worker 'laptop' is not connected".
      `\\b(?<quoted>[Ww])orker '[^'\\n]*'`,
      // A shell run's notices: "Shell run … on laptop exited with code 0", "Interactive shell run … on laptop printed new output",
      // and one the platform ended, which names what the run was first: "Shell run … ("Tests": `bun test`) on laptop was cancelled",
      // The command it quotes may have several lines.
      `\\b(?<shell>[Ss]hell run \\S+(?: \\([^\\n]*?\\)| \\([\\s\\S]{0,2000}?\`\\))? on )${BARE_LABEL}(?= (?:exited|was cancelled|ended in|printed new output)\\b)`,
      // the run's ID by itself, which names its remote,
      `(?<run>${REMOTE_OF_RUN})`,
      // and an exit's while that worker is away: "laptop is not connected now; use shell_poll …".
      `(?<away>^|[.!?]\\s+)${BARE_LABEL}(?= is not connected now; use shell_poll\\b)`,
      // A worker holding a waiting agent's work: "Worker laptop has been disconnected since …", "… is connected again".
      `\\b(?<held>[Ww])orker ${BARE_LABEL}(?= (?:has been disconnected since|is connected again)\\b)`,
      // A machine an interrupted agent waits for: "Waiting for laptop to answer", "Waiting for the browser on laptop.local to answer".
      `(?<answer>^Waiting for )(?:the (?<answerBrowser>browser) on [^\\n]+?|${BARE_LABEL})(?= to answer(?:\\.|$))`,
      // The browser call that holds an agent, as `session status` says it: "Browser laptop.local: navigate is pending (12 s elapsed)".
      `(?<browserCall>^Browser )[^:\\n]+(?=: [^\\n]+? (?:is pending|has an unknown outcome) \\(\\d+ s elapsed\\))`,
      // Who asked for a compaction: "a shell on worker laptop shell", "agent Helper (3235247a) · laptop" ("agent session
      // Helper …" as an earlier server writes it).
      `(?<compactingShell>\\ba shell on )worker ${BARE_LABEL}(?: shell)?${ATTRIBUTION_END}`,
      `(?<compactingAgent>\\bagent (?:session )?(?:[^\\n·]*?\\([A-Za-z0-9_.:-]{1,8}\\)|[A-Za-z0-9_.:-]{1,8})) · ${BARE_LABEL}${ATTRIBUTION_END}`,
      // A sender as `describeMessageSender` names it, as in a detached child's notice: "… via worker laptop", "the worker laptop shell, source session unverified".
      `(?<via>) via worker ${BARE_LABEL}${ATTRIBUTION_END}`,
      `\\b(?<workerShell>(?:the )?)worker ${BARE_LABEL} shell(?=,)`,
      // The computer that the owner's own agent runs on, where the chat waits for it: "Paused until laptop or server reconnects",
      // "Paused: laptop went away while Codex was working", "Paused: Octomerge Connect on laptop stopped while …"; and where it
      // needs something there: "Codex's session for this chat is on laptop, which …", "Codex isn't signed in on laptop",
      // "In a terminal on laptop, run `…`",
      `(?<agentOn>^Paused until |^Paused: (?:[A-Z][A-Za-z ]* on )?|'s session for this chat is on |\\bisn't (?:signed in|installed) on |\\bIn (?:a terminal|PowerShell) on )(?<computers>${BARE_LABELS})(?= (?:reconnects|went away while|stopped while|now, where)\\b|, (?:which|where|run|and neither|and none)\\b|\\.(?:\\s|$))`,
      // and those it could run on: "None of your agent hosts with Codex is connected and signed in (laptop, server)."
      `(?<agentHosts>\\bis connected and signed in) \\([A-Za-z0-9_., -]+\\)`,
      ...(labels
        ? [
            // A worker the records name, quoted without the word where a refused switch's notice does (`workerSwitchHoldDetail`,
            // a queued switch's outcome): "the checkout on 'laptop'", "once 'laptop' has answered it", "Reconnect 'laptop'",
            // "The switch to 'laptop' was tried 3 times, and each time 'laptop' went away … stays on 'laptop'".
            `(?<after>\\b(?:checkout on|stays on|switch to|once|time|[Rr]econnect) )'(?:${labels})'`,
            // …or opening a sentence: "'laptop' answers it once it reconnects."
            `(?<opening>^|[.!?:]\\s+)'(?:${labels})'(?= answers it\\b)`,
          ]
        : []),
    ].join("|"),
    "gm",
  );
}

const positionsByLabels = new Map<string, RegExp>();

/**
 * A text of the product's own (a status, a platform notice) as a teammate
 * reads it: where the product's
 * templates put a worker (`workerPositions`), it reads "a worker" ("Paused:
 * worker 'laptop' is offline" becomes "Paused: a worker is offline", and
 * "Shell run … on laptop exited" becomes "Shell run … on a worker exited"),
 * and an attribution leaves the worker out. The computer that the owner's own
 * agent runs on reads "a computer". Everything else stays as it is,
 * also a word spelled like a label: a worker called "main" leaves the branch
 * main alone, one called "home" the path /home/…, one called "a" every "a".
 * One pass, so what one position writes is never read by another. `labels`
 * are the workers the conversation's records name.
 */
export function withoutWorkerNames(text: string, labels: readonly (string | null | undefined)[] = []): string {
  const known = [...new Set(labels.filter((label): label is string => typeof label === "string" && WORKER_LABEL.test(label)))].sort((a, b) => b.length - a.length);
  const key = known.join("\n");
  let positions = positionsByLabels.get(key);
  if (!positions) {
    if (positionsByLabels.size >= 64) positionsByLabels.clear();
    positions = workerPositions(known);
    positionsByLabels.set(key, positions);
  }
  return text.replace(positions, (match: string, ...rest: unknown[]) => {
    const at = rest.at(-1) as Record<string, string | undefined>;
    if (at.quoted !== undefined) return at.quoted === "W" ? "A worker" : "a worker";
    if (at.shell !== undefined) return `${at.shell.replace(new RegExp(REMOTE_OF_RUN), "")}a worker`;
    if (at.run !== undefined) return "";
    if (at.away !== undefined) return `${at.away}That worker`;
    if (at.held !== undefined) return at.held === "W" ? "A worker" : "a worker";
    if (at.answer !== undefined) return `${at.answer}${at.answerBrowser ? "a browser" : "a worker"}`;
    if (at.browserCall !== undefined) return "A browser";
    if (at.compactingShell !== undefined) return `${at.compactingShell}a worker`;
    if (at.compactingAgent !== undefined) return at.compactingAgent;
    if (at.via !== undefined) return "";
    if (at.workerShell !== undefined) return "a worker's shell";
    if (at.agentOn !== undefined) return `${at.agentOn}${at.computers?.includes(" and ") ? "several computers" : "a computer"}`;
    if (at.agentHosts !== undefined) return at.agentHosts;
    if (at.after !== undefined) return `${at.after}a worker`;
    if (at.opening !== undefined) return `${at.opening}A worker`;
    return match;
  });
}

/**
 * The attribution header such as
 * `[From: agent session 3235247a-… "Session ID Headers" via worker dev-vm]`:
 * one safe line, a second when the message moved its recipient to another
 * worker (`formatMessageWorkerMove`), and one more when it changed the
 * model its recipient runs on (`formatMessageModelChange`). A message whose
 * sender gave it a kind (`r5dctl session prompt --kind`) names it
 * last: `[From: …; kind: report]`. Without `workers` it names none.
 *
 * The header is derived from the server-verified origin; a caller-supplied
 * title is shown as a quoted title and explicitly marked unverified whenever
 * no origin vouches for it. A legacy message with a title but no origin is
 * never presented as a person.
 */
export function formatMessageAttribution(input: MessageAttributionInput, naming: WorkerNaming = {}): string {
  const move = formatMessageWorkerMove(input.workerMove, naming);
  const model = formatMessageModelChange(input.modelChange);
  const kind = normalizeAgentMessageKind(input.messageKind);
  return `[From: ${describeMessageSender(input, naming)}${kind ? `; kind: ${kind}` : ""}]${move ? `\n${move}` : ""}${model ? `\n${model}` : ""}`;
}

/**
 * What the recipient reads when a message changed the model its
 * conversation runs on, one safe line: `[Model: from this message on, this
 * conversation runs on claude-opus-5-6 at effort max instead of
 * claude-fable-5-2 at effort max. …]`. The providers are named when they
 * differ. An agent that looked its model up earlier (`describe session`)
 * would otherwise go on acting on the old one, for example name it for the
 * sub-agents it starts. Null when the message changed nothing.
 */
export function formatMessageModelChange(value: unknown): string | null {
  const change = normalizeMessageModelChange(value);
  if (!change) return null;
  const providers = !!change.from && change.from.provider !== change.to.provider;
  const run = (model: MessageModelRun) =>
    `${sanitizeIdentifier(model.model)}${model.effort ? ` at effort ${model.effort}` : ""}${model.speed ? ` at speed ${model.speed}` : ""}${model.daybreak ? " with Daybreak" : ""}${providers && model.provider ? ` (provider ${quoteTitle(model.provider)})` : ""}`;
  return `[Model: from this message on, this conversation runs on ${run(change.to)}${change.from ? ` instead of ${run(change.from)}` : ""}. Anything you looked up about this conversation's model before this message is out of date.]`;
}

/**
 * What the recipient reads when a message moved it to another worker,
 * one safe line: `[Moved: to deliver this message, its sender moved this
 * conversation from worker laptop to worker dev-vm …]`. Null when
 * the message moved nothing.
 */
export function formatMessageWorkerMove(value: unknown, naming: WorkerNaming = {}): string | null {
  const move = normalizeMessageWorkerMove(value);
  if (!move) return null;
  if (naming.workers === false || !move.to) return "[Moved: to deliver this message, its sender moved this conversation to another worker.]";
  const to = sanitizeIdentifier(move.to);
  if (!move.from) return `[Moved: to deliver this message, its sender selected worker ${to} for this conversation, which had none. Your commands and file tools run on ${to}.]`;
  const from = sanitizeIdentifier(move.from);
  return `[Moved: to deliver this message, its sender moved this conversation from worker ${from} to worker ${to}. Your commands and file tools now run on ${to}: host-specific paths and tools of ${from} no longer apply, re-read files before editing them, and shell runs, browser port forwards and sub-agents started earlier stay on ${from}.]`;
}

/** The move as UI chrome shows it: "Moved this chat from laptop to dev-vm" (without workers: "Moved this chat to another worker"). */
export function describeMessageWorkerMove(value: unknown, naming: WorkerNaming = {}): string | null {
  const move = normalizeMessageWorkerMove(value);
  if (!move) return null;
  if (naming.workers === false || !move.to) return "Moved this chat to another worker";
  const to = sanitizeIdentifier(move.to);
  return move.from ? `Moved this chat from ${sanitizeIdentifier(move.from)} to ${to}` : `Moved this chat to ${to}`;
}

/**
 * The sender as the attribution header names it, without the header's
 * brackets: `agent session 3235247a-… "Session ID Headers" via worker dev-vm`.
 * For lists of messages the recipient has not read yet, such as its queued
 * messages.
 */
export function describeMessageSender(input: MessageAttributionInput, naming: WorkerNaming = {}): string {
  const title = isNonEmptyString(input.sender) ? input.sender : undefined;
  const origin = input.origin;
  const workers = namesWorker(origin, naming);
  if (!origin) {
    return title
      ? `unverified sender; title ${quoteTitle(title)} (caller-supplied, not a verified identity)`
      : "unattributed (recorded before origin tracking)";
  }
  switch (origin.kind) {
    case "unattributed":
      return "unattributed (original sender not recorded)";
    case "user": {
      // A teammate's message, sent as the user with the prompt access the user gave them: the user's message,
      // which the agent can tell from the user's own words. In a team's own chat, every message names its writer.
      const writer = origin.sentBy ? `; written by ${describeSentBy(origin.sentBy)}` : "";
      return `user${writer}${title ? `; title ${quoteTitle(title)}` : ""}`;
    }
    case "agent": {
      // A title that reads like the verified name adds nothing. r5dctl's
      // default title is the session's name, shortened to the title's limit
      // when the name is longer; both show at most TITLE_LIMIT characters.
      const titleSuffix =
        title && quoteTitle(title) !== quoteTitle(origin.sessionName ?? "") ? `; title ${quoteTitle(title)} (caller-supplied)` : "";
      return `agent ${describeSessionReference(origin.sessionId, origin.sessionName)}${workers ? ` via worker ${sanitizeIdentifier(origin.workerLabel)}` : ""}${titleSuffix}`;
    }
    case "worker": {
      const titleSuffix = title ? `; title ${quoteTitle(title)} (caller-supplied, unverified)` : "";
      return `${workers ? `worker ${sanitizeIdentifier(origin.workerLabel)} shell` : "a worker's shell"}, source session unverified${titleSuffix}`;
    }
    case "platform": {
      // Shared with the app, which names the product itself: the platform says what it is without its name.
      const about = origin.sessionId ? ` about sub-agent ${describeSessionReference(origin.sessionId, origin.sessionName)}` : "";
      return `platform${about}`;
    }
  }
}

export type MessageOriginDescription = {
  /** Short label for compact renderers such as the chat bubble or a session list. */
  label: string;
  /** False when the label rests only on a caller-supplied title. */
  verified: boolean;
};

export type MessageOriginParts = {
  kind: MessageOrigin["kind"] | "unverified" | "unattributed";
  /**
   * The attribution without its kind word, for renderers that show the kind
   * as an icon: the session name/id and worker for an agent, the caller's
   * title for a person, the worker label for a shell.
   */
  subject: string;
  /** An agent's session by its name alone, or by the start of its ID when it has none. */
  name?: string;
  verified: boolean;
  /** Who wrote a person's message that isn't the chat's owner: their name, where the owner's reads "You". */
  writer?: string;
};

/** The pieces of the compact attribution; `describeMessageOrigin` joins them into one label. */
export function describeMessageOriginParts(input: MessageAttributionInput, naming: WorkerNaming = {}): MessageOriginParts {
  const title = isNonEmptyString(input.sender) ? sanitizeInline(input.sender, TITLE_LIMIT) : undefined;
  const origin = input.origin;
  const workers = namesWorker(origin, naming);
  if (!origin) {
    return title ? { kind: "unverified", subject: title, verified: false } : { kind: "unattributed", subject: "Unattributed", verified: false };
  }
  switch (origin.kind) {
    case "unattributed":
      return { kind: "unattributed", subject: "Unattributed", verified: false };
    case "user":
      return { kind: "user", subject: title ?? "", verified: true, ...(origin.sentBy ? { writer: sentByName(origin.sentBy) } : {}) };
    case "agent": {
      const shortId = sanitizeIdentifier(origin.sessionId).slice(0, 8);
      const name = isNonEmptyString(origin.sessionName) ? sanitizeInline(origin.sessionName, TITLE_LIMIT) : undefined;
      return { kind: "agent", subject: `${name ? `${name} (${shortId})` : shortId}${workers ? ` · ${sanitizeIdentifier(origin.workerLabel)}` : ""}`, name: name ?? shortId, verified: true };
    }
    case "worker":
      return {
        kind: "worker",
        subject: `${workers ? `${sanitizeIdentifier(origin.workerLabel)} shell` : "shell"}${title ? ` · ${title} (unverified)` : ""}`,
        verified: false,
      };
    case "platform":
      return { kind: "platform", subject: "Platform", verified: true };
  }
}

/** Compact form of the attribution for UI chrome; the full header is `formatMessageAttribution`. */
export function describeMessageOrigin(input: MessageAttributionInput, naming: WorkerNaming = {}): MessageOriginDescription {
  const parts = describeMessageOriginParts(input, naming);
  switch (parts.kind) {
    case "user": {
      const who = parts.writer ?? "You";
      return { label: parts.subject ? `${who} · ${parts.subject}` : who, verified: parts.verified };
    }
    case "agent":
      return { label: `Agent · ${parts.subject}`, verified: parts.verified };
    case "worker":
      return { label: `Worker ${parts.subject}`, verified: parts.verified };
    case "platform":
      return { label: parts.subject, verified: parts.verified };
    case "unverified":
      return { label: `${parts.subject} (unverified sender)`, verified: parts.verified };
    case "unattributed":
      return { label: parts.subject, verified: parts.verified };
  }
}
