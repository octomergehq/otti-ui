import type { UserRequestSummary } from "./user-requests";

/**
 * One agent execution status for every catalog surface.
 *
 * The server derives `status` with `sessionExecutionStatus()` from durable
 * runtime facts, the same function r5dctl and child listings use. Catalog
 * rows return it next to the older `agentRunning`/`agentWaiting` booleans,
 * which are derived from it.
 * This module owns everything the UI does with that status: normalization of
 * wire values (tolerating older servers and future statuses), the indicator
 * (icon, label, tone) shared by the sidebar, recent chats, workspace chats,
 * project rows and the branch-deletion guard, aggregation for branch/project
 * rows, and the exact correspondence with the chat page's own status line.
 *
 * `requests` counts the requests to the user that are open in the session,
 * whatever its status: an agent that asked and goes on working,
 * waits, ended its turn or was stopped. A session with open requests shows
 * the question icon, also while its agent works: its label says so. In the
 * lists of the person it asks, one whose requests they all put aside
 * (`aside`) looks like a session that asks nothing.
 *
 * `draft` marks a session that holds one of its owner's drafts (saved by the
 * owner or by an agent with otti), whatever its status. Only the owner's catalog
 * lists carry it, never team views. Like open requests, it is a state of the
 * chat the sidebar shows: the draft icon, also while the agent works, unless
 * the agent asked something. Group rows show a draft last,
 * only when nothing else marks them (`groupExecution`).
 *
 * `arriving` marks a chat that New Chat created and still brings its first
 * message to (shared/session-draft.ts): the message is being sent, which takes
 * as long as its files need, or that stopped. Whoever is told of its drafts is
 * told.
 *
 * Statuses are written for whoever reads them: a teammate reading a
 * shared session reads "Waiting for Priya" where its owner reads "Waiting
 * for your answer" (`IndicatorOptions.ownerName`), and lists that mark
 * finished work show the done check (`done`), which the owner's chat page
 * and lists leave out. `sessionStatusWords` says the status in words.
 */
import type { SessionResumeState } from "./chat-session";
import { DRAFT_ARRIVING_STATES, type DraftArrivingState } from "./session-draft";

export const EXECUTION_STATUSES = ["running", "recovering", "paused", "stopping", "queued", "waiting", "stopped", "completed", "idle"] as const;
export type ExecutionStatus = (typeof EXECUTION_STATUSES)[number];
/** durable: runtime `waiting` (timer, wake input or child completion); provider:
 * durable wait parked on an unavailable model provider; interactive: the run
 * ended or waits while the user is asked something (questions,
 * environment values, an MCP server's request). */
export const EXECUTION_WAIT_KINDS = ["durable", "interactive", "provider"] as const;
export type ExecutionWaitKind = (typeof EXECUTION_WAIT_KINDS)[number];
/** recovery: an interrupted operation needs reconciliation (runtime `blocked`);
 * remediation: a workspace incident holds the session's worker (`needsUser`
 * says when its remediation waits for the user);
 * worker_update: the session's worker is switching to a new release;
 * maintenance: a maintenance pause covers the session;
 * worker_offline: the session's worker is offline, or connected but takes no
 * work (its keeper doesn't renew its authority), and its next run waits for it
 * to be back. Its status message names which;
 * agent_host_away: the computer that its agent of Your agents runs on isn't
 * connected, and its next run waits for that one to be back
 * (agent-host-away.ts).
 * With status `running`, `worker_update` and `maintenance` mean the agent is
 * pausing: it stops at its next step boundary and continues automatically. */
export const EXECUTION_PAUSE_REASONS = ["recovery", "remediation", "worker_update", "maintenance", "worker_offline", "agent_host_away"] as const;
export type ExecutionPauseReason = (typeof EXECUTION_PAUSE_REASONS)[number];

export type SessionExecution = {
  status: ExecutionStatus;
  waitKind?: ExecutionWaitKind;
  pauseReason?: ExecutionPauseReason;
  /** Paused for a workspace remediation that no agent works on: it waits for
   * the user, and the session with it. */
  needsUser?: boolean;
  /** The runtime still holds execution (an active run or a non-idle runtime
   * state). The server refuses branch and project deletion while this is true. */
  busy: boolean;
  /** Requests to the user open in the session (questions, environment values,
   * an MCP server's request), whatever its status. Absent when none. */
  requests?: number;
  /** The reader put everything it asks aside in Needs you: they snoozed it
   * `until` then, or took it off their list for good (null). Its status and
   * `requests` are those of a session that asks nothing, though its chat still
   * does. Only the lists of the person it asks set it; absent otherwise. */
  aside?: { until: string | null };
  /** The session holds one of its owner's drafts (saved by the owner or by an
   * agent), whatever its status. Only the owner's catalog lists set it; absent otherwise. */
  draft?: boolean;
  /** How far the chat's first message is that New Chat brings. Set where `draft` is, and in its place. */
  arriving?: DraftArrivingState;
};

/** Wire shape (contract `sessionExecutionSchema`): strings, so that a client
 * never rejects a response carrying a status added by a newer server. */
export type SessionExecutionWire = { status: string; waitKind?: string; pauseReason?: string; needsUser?: boolean; busy?: boolean; requests?: number; aside?: { until?: string | null }; draft?: boolean; arriving?: string };

/** A wire count of open requests: a positive integer, or nothing. */
function requestCount(value: unknown): number | undefined {
  return typeof value === "number" && Number.isInteger(value) && value > 0 ? Math.min(value, 1000) : undefined;
}

const isStatus = (value: unknown): value is ExecutionStatus => (EXECUTION_STATUSES as readonly unknown[]).includes(value);

/** Normalizes a wire value. Unknown statuses return null so callers fall back to
 * the legacy booleans, which every server version sends. */
export function normalizeSessionExecution(value: SessionExecutionWire | null | undefined): SessionExecution | null {
  if (!value || !isStatus(value.status)) return null;
  const status = value.status;
  const waitKind: ExecutionWaitKind | undefined =
    status !== "waiting" ? undefined : (EXECUTION_WAIT_KINDS as readonly string[]).includes(value.waitKind ?? "") ? (value.waitKind as ExecutionWaitKind) : "durable";
  const pauseReason: ExecutionPauseReason | undefined =
    status === "running"
      ? value.pauseReason === "worker_update" || value.pauseReason === "maintenance" ? value.pauseReason : undefined
      : status !== "paused" ? undefined : (EXECUTION_PAUSE_REASONS as readonly string[]).includes(value.pauseReason ?? "") ? (value.pauseReason as ExecutionPauseReason) : "recovery";
  // Every server that sends `execution` sends `busy`; the default only keeps a
  // malformed value on the safe side of the deletion guard.
  const busy =
    value.busy ??
    (["running", "recovering", "stopping", "queued"].includes(status) ||
      (status === "waiting" && waitKind !== "interactive") ||
      (status === "paused" && (pauseReason === "recovery" || pauseReason === "worker_update" || pauseReason === "maintenance" || pauseReason === "worker_offline" || pauseReason === "agent_host_away")));
  const requests = requestCount(value.requests);
  const needsUser = pauseReason === "remediation" && value.needsUser === true;
  return {
    status,
    ...(waitKind ? { waitKind } : {}),
    ...(pauseReason ? { pauseReason } : {}),
    ...(needsUser ? { needsUser } : {}),
    busy,
    ...(requests ? { requests } : {}),
    ...(value.aside ? { aside: { until: value.aside.until ?? null } } : {}),
    ...(value.draft === true ? { draft: true } : {}),
    ...((DRAFT_ARRIVING_STATES as readonly unknown[]).includes(value.arriving) ? { arriving: value.arriving as DraftArrivingState } : {}),
  };
}

/** The execution of a catalog row: the unified status when the server sent one,
 * otherwise (older server during blue-green overlap) the legacy booleans. */
export function sessionExecutionOf(row: { execution?: SessionExecutionWire | null; agentRunning?: boolean; agentWaiting?: boolean }): SessionExecution {
  const execution = normalizeSessionExecution(row.execution);
  if (execution) return execution;
  if (row.agentRunning) return { status: "running", busy: true };
  if (row.agentWaiting) return { status: "waiting", waitKind: "durable", busy: true };
  return { status: "idle", busy: false };
}

/** Legacy booleans for older bundles, derived from the unified status. */
export function legacyAgentFlags(execution: Pick<SessionExecution, "status">): { agentRunning: boolean; agentWaiting: boolean } {
  return {
    agentRunning: ["running", "recovering", "stopping", "queued"].includes(execution.status),
    agentWaiting: execution.status === "waiting",
  };
}

export type SessionIndicatorKind =
  | "running"
  | "pausing"
  | "starting"
  | "recovering"
  | "paused"
  | "held"
  | "heldForUser"
  | "updating"
  | "offline"
  | "computerAway"
  | "maintenance"
  | "maintenancePausing"
  | "stopping"
  | "waiting"
  | "provider"
  | "question"
  | "questionRunning"
  | "draft"
  | "draftRunning"
  | "sending"
  | "unsent"
  | "todo"
  | "snoozed"
  | "stopped"
  | "finished"
  | "idle";
export type SessionIndicatorIcon = "spinner" | "recovering" | "pause" | "wait" | "question" | "draft" | "sending" | "unsent" | "todo" | "snoozed" | "stop" | "done" | "none";
/** active: work in progress; attention: needs the user or is blocked; input: waiting for the user's answer, or something for them to do; draft: the user's saved draft; done: a finished task; muted: informational. */
export type SessionIndicatorTone = "active" | "attention" | "input" | "draft" | "done" | "muted" | "none";
export type SessionStatusIndicator = {
  kind: SessionIndicatorKind;
  icon: SessionIndicatorIcon;
  tone: SessionIndicatorTone;
  animated: boolean;
  /** Short accessible name. */
  label: string;
  /** Tooltip. */
  description: string;
};

const indicators: Record<SessionIndicatorKind, SessionStatusIndicator> = {
  running: { kind: "running", icon: "spinner", tone: "active", animated: true, label: "Agent running", description: "The agent is working." },
  pausing: { kind: "pausing", icon: "spinner", tone: "muted", animated: true, label: "Pausing for worker update", description: "The worker is switching to a new release. The agent pauses after its current step and continues automatically; running processes keep running." },
  starting: { kind: "starting", icon: "spinner", tone: "muted", animated: true, label: "Agent starting", description: "Queued; the agent starts automatically when a slot is available." },
  recovering: { kind: "recovering", icon: "recovering", tone: "attention", animated: true, label: "Continuing after an interruption", description: "The agent was interrupted, or a machine it uses isn't answering. It continues by itself." },
  paused: { kind: "paused", icon: "pause", tone: "attention", animated: false, label: "Paused — action needed", description: "Automatic recovery stopped. Open the chat to reconcile and resume." },
  held: { kind: "held", icon: "pause", tone: "muted", animated: false, label: "Paused for workspace remediation", description: "The chat's worker is being repaired. The task continues automatically once that is done." },
  heldForUser: { kind: "heldForUser", icon: "pause", tone: "attention", animated: false, label: "Paused: its worker's repair needs you", description: "The repair of the chat's worker waits for you. The task continues automatically once it is done." },
  updating: { kind: "updating", icon: "pause", tone: "muted", animated: false, label: "Paused for worker update", description: "The worker is switching to a new release. The task continues automatically once it is back; running processes keep running." },
  offline: { kind: "offline", icon: "pause", tone: "muted", animated: false, label: "Waiting for its worker", description: "The chat's worker is offline, or connected but taking no work. The task continues automatically once the worker is back." },
  computerAway: { kind: "computerAway", icon: "pause", tone: "muted", animated: false, label: "Waiting for its computer", description: "The computer that the agent runs on isn't connected. The task continues automatically once it is back." },
  maintenance: { kind: "maintenance", icon: "pause", tone: "muted", animated: false, label: "Paused for maintenance", description: "Maintenance is in progress. The task continues automatically when it ends; running processes keep running." },
  maintenancePausing: { kind: "maintenancePausing", icon: "spinner", tone: "muted", animated: true, label: "Pausing for maintenance", description: "Maintenance is starting. The agent pauses after its current step and continues automatically when it ends; running processes keep running." },
  stopping: { kind: "stopping", icon: "spinner", tone: "muted", animated: true, label: "Stopping", description: "Stop accepted; waiting for the agent to settle." },
  waiting: { kind: "waiting", icon: "wait", tone: "attention", animated: false, label: "Agent waiting", description: "Agent waiting — will resume when the wait ends" },
  provider: { kind: "provider", icon: "wait", tone: "attention", animated: false, label: "Waiting for the model provider", description: "The model provider is unavailable; the agent retries automatically." },
  question: { kind: "question", icon: "question", tone: "input", animated: false, label: "Waiting for your answer", description: "The agent asked for your input. Open the chat to answer." },
  questionRunning: {
    kind: "questionRunning",
    icon: "question",
    tone: "input",
    animated: false,
    label: "Waiting for your answer, agent working",
    description: "The agent asked for your input and goes on with work that doesn't need it. Open the chat to answer.",
  },
  draft: { kind: "draft", icon: "draft", tone: "draft", animated: false, label: "Draft saved", description: "A draft waits here. Open the chat to read and send it." },
  draftRunning: {
    kind: "draftRunning",
    icon: "draft",
    tone: "draft",
    animated: false,
    label: "Draft saved, agent working",
    description: "A draft waits here, and the agent is working. Open the chat to read and send it.",
  },
  sending: { kind: "sending", icon: "sending", tone: "active", animated: true, label: "Sending the first message", description: "The first message is being sent from the browser it was written in." },
  unsent: { kind: "unsent", icon: "unsent", tone: "attention", animated: false, label: "Not sent", description: "The first message isn't sent. The browser it was written in goes on with it, or open the chat to send it from here." },
  todo: { kind: "todo", icon: "todo", tone: "input", animated: false, label: "To do", description: "The agent left you something to do. Open the chat to see it." },
  snoozed: { kind: "snoozed", icon: "snoozed", tone: "muted", animated: false, label: "Snoozed", description: "What you have to do here is snoozed." },
  stopped: { kind: "stopped", icon: "stop", tone: "muted", animated: false, label: "Stopped", description: "The agent stopped before finishing. Open the chat to resume." },
  finished: { kind: "finished", icon: "done", tone: "done", animated: false, label: "Finished", description: "The agent finished its task." },
  idle: { kind: "idle", icon: "none", tone: "none", animated: false, label: "Idle", description: "No agent work is in progress." },
};

type IndicatorFacts = Pick<SessionExecution, "status" | "waitKind" | "pauseReason" | "needsUser"> & Partial<Pick<SessionExecution, "requests" | "draft" | "arriving">>;

/**
 * Who reads a status, and how a finished task shows.
 *
 * - `ownerName`: the reader is not the session's owner, such as a teammate
 *   reading a shared session. Texts that address the owner name them
 *   instead: "Waiting for Priya", never "Waiting for your answer", and
 *   nothing tells the reader to open the chat to answer or resume it. That
 *   a draft waits in it is its owner's alone to be told, so it never shows.
 * - `member`: the session is a team's own and the reader is in that team.
 *   Every member answers its questions, resumes it and has its drafts, also
 *   while the agent works for somebody else (`ownerName`).
 * - `finished`: a finished task shows its check. Without it, a finished
 *   task looks idle, as the owner's chat page shows it.
 * - `todo`: what the reader has to do in the chat, in words, and `snoozed`,
 *   until when it is snoozed where nothing is due. Either shows once the
 *   agent is at rest and nothing else is asked of the reader.
 */
export type IndicatorOptions = { ownerName?: string; member?: boolean; finished?: boolean; todo?: string; snoozed?: string };

/** The name a status calls someone by: their first name ("Priya" of "Priya Shah"). */
export function personFirstName(name: string): string {
  const trimmed = name.trim();
  return trimmed.split(/\s+/)[0] || trimmed;
}

/** An indicator as someone other than the owner reads it (`ownerName`). */
function readerIndicator(kind: SessionIndicatorKind, ownerName: string): SessionStatusIndicator {
  const first = personFirstName(ownerName);
  const indicator = indicators[kind];
  switch (kind) {
    case "question":
      return { ...indicator, label: `Waiting for ${first}`, description: `The agent asked ${ownerName} for input. Only ${first} can answer.` };
    case "questionRunning":
      return { ...indicator, label: `Waiting for ${first}, agent working`, description: `The agent asked ${ownerName} for input and goes on with work that doesn't need it. Only ${first} can answer.` };
    case "paused":
      return { ...indicator, label: `Paused until ${first} acts`, description: `Automatic recovery stopped. ${first} reconciles and resumes it in the chat.` };
    case "heldForUser":
      return { ...indicator, label: `Paused until ${first} acts`, description: `The repair of the chat's worker waits for ${first}. The task continues automatically once it is done.` };
    case "stopped":
      return { ...indicator, description: "The agent stopped before finishing." };
    default:
      return indicator;
  }
}

/** An indicator of a team's own session as a member reads it, whoever the agent works for (`ownerName`, unless that is the
 * reader). */
function memberIndicator(kind: SessionIndicatorKind, ownerName: string | undefined): SessionStatusIndicator {
  const indicator = indicators[kind];
  switch (kind) {
    case "question":
      return ownerName ? { ...indicator, label: `Waiting for ${personFirstName(ownerName)}`, description: `The agent asked ${ownerName} for input. Anyone in the team can answer.` } : indicator;
    case "questionRunning":
      return ownerName
        ? { ...indicator, label: `Waiting for ${personFirstName(ownerName)}, agent working`, description: `The agent asked ${ownerName} for input and goes on with work that doesn't need it. Anyone in the team can answer.` }
        : indicator;
    case "paused":
      return { ...indicator, label: "Paused until someone acts", description: "Automatic recovery stopped. Anyone in the team can reconcile and resume it in the chat." };
    case "heldForUser":
      return { ...indicator, label: "Paused: its worker's repair needs an answer", description: "The repair of the chat's worker waits for an answer. The task continues automatically once it is done." };
    default:
      return indicator;
  }
}

/** The kinds of work in progress: an agent with open requests that is in one
 * of them shows `questionRunning`, otherwise `question`; with the owner's
 * draft, `draftRunning`, otherwise `draft`. */
const WORKING_KINDS: ReadonlySet<SessionIndicatorKind> = new Set(["running", "pausing", "maintenancePausing", "starting", "recovering", "stopping"]);

/** Whether the session's drafts are the reader's too. */
const readsDrafts = (options: IndicatorOptions) => !options.ownerName || !!options.member;

/** An agent at rest: what the reader has to do in its chat shows in place of these. */
const RESTING_KINDS: ReadonlySet<SessionIndicatorKind> = new Set(["idle", "stopped", "finished"]);

/** The indicator of a session: open requests to the user show the
 * question icon whatever the agent does; otherwise the owner's draft
 * shows the draft icon whatever the agent does, unless someone else reads it
 * (`ownerName`, but for a `member`), and a first message on its way shows how
 * far it is unless somebody set the agent to work already; otherwise its
 * execution decides, and what the reader has to do once it is at rest (`todo`,
 * `snoozed`). */
export function sessionIndicatorKind(execution: IndicatorFacts, options: IndicatorOptions = {}): SessionIndicatorKind {
  const kind = executionIndicatorKind(execution, options);
  if (kind === "question") return kind;
  if (execution.requests) return WORKING_KINDS.has(kind) ? "questionRunning" : "question";
  if (execution.arriving && readsDrafts(options) && !WORKING_KINDS.has(kind)) return execution.arriving === "sending" ? "sending" : "unsent";
  if (execution.draft && readsDrafts(options)) return WORKING_KINDS.has(kind) ? "draftRunning" : "draft";
  if (RESTING_KINDS.has(kind)) return options.todo !== undefined ? "todo" : options.snoozed !== undefined ? "snoozed" : kind;
  return kind;
}

/** The indicator of the execution alone, without its open requests or draft:
 * what the deletion guard explains, and the status the tooltip of an asking
 * session or of a draft adds. A finished task is `finished` only with `finished`. */
export function executionIndicatorKind(execution: Pick<SessionExecution, "status" | "waitKind" | "pauseReason" | "needsUser">, options: Pick<IndicatorOptions, "finished"> = {}): SessionIndicatorKind {
  switch (execution.status) {
    case "running":
      return execution.pauseReason === "worker_update" ? "pausing" : execution.pauseReason === "maintenance" ? "maintenancePausing" : "running";
    case "queued":
      return "starting";
    case "recovering":
      return "recovering";
    case "paused":
      return execution.pauseReason === "remediation" ? (execution.needsUser ? "heldForUser" : "held") : execution.pauseReason === "worker_update" ? "updating" : execution.pauseReason === "maintenance" ? "maintenance"
        : execution.pauseReason === "worker_offline" ? "offline" : execution.pauseReason === "agent_host_away" ? "computerAway" : "paused";
    case "stopping":
      return "stopping";
    case "waiting":
      return execution.waitKind === "interactive" ? "question" : execution.waitKind === "provider" ? "provider" : "waiting";
    case "stopped":
      return "stopped";
    // The chat page shows a finished task exactly like an idle one; lists
    // that mark finished work ask for `finished`.
    case "completed":
      return options.finished ? "finished" : "idle";
    case "idle":
      return "idle";
  }
}

export function sessionStatusIndicator(execution: IndicatorFacts, options: IndicatorOptions = {}): SessionStatusIndicator {
  const kind = sessionIndicatorKind(execution, options);
  const indicator = options.member ? memberIndicator(kind, options.ownerName) : options.ownerName ? readerIndicator(kind, options.ownerName) : indicators[kind];
  if (kind === "todo" || kind === "snoozed") {
    const label = kind === "todo" ? `To do: ${options.todo}` : `Snoozed ${options.snoozed}`;
    return { ...indicator, label, description: label };
  }
  const asking = kind === "question" || kind === "questionRunning";
  if (!asking && kind !== "draft" && kind !== "draftRunning") return indicator;
  // The tooltip of an asking session or of a draft also says what its agent
  // is doing, unless that is the plain wait for the answer or the work its
  // label names; an asking session's also that its owner saved a draft.
  const underlying = executionIndicatorKind(execution, options);
  const status = underlying === "question" || underlying === "idle" || underlying === "finished" || underlying === "running" ? "" : ` Status: ${indicators[underlying].label}.`;
  const draft = asking && execution.draft && readsDrafts(options) ? " A draft waits here too." : "";
  // An asking session that is stopped (a Stop or a model failure holds it) says so in its label too, as its words do
  // (`sessionStatusWords`): "Stopped, waiting for your answer". A list row's link covers its icon, so the row reads
  // the label and the words, never the tooltip.
  const label = asking && underlying === "stopped" ? `Stopped, ${indicator.label.charAt(0).toLowerCase()}${indicator.label.slice(1)}` : indicator.label;
  return status || draft || label !== indicator.label ? { ...indicator, label, description: `${indicator.description}${status}${draft}` } : indicator;
}

/**
 * A session's status in words, for the line under its name in the sidebar:
 * "working", "waiting for Priya", "finished", "not started". Written for
 * the reader as the indicator is (`ownerName`, IndicatorOptions); `neverRan`
 * says an idle session never ran, so it has not started rather than being
 * idle. `stopped` says its execution is stopped (status `stopped`): one that
 * asks reads "stopped, waiting for your answer", as its indicator's label
 * does.
 */
export function sessionStatusWords(kind: SessionIndicatorKind, options: { ownerName?: string; neverRan?: boolean; stopped?: boolean } = {}): string {
  switch (kind) {
    case "running":
    case "draftRunning":
      return "working";
    case "pausing":
    case "maintenancePausing":
      return "pausing";
    case "starting":
      return "starting";
    case "recovering":
      return "interrupted, continuing";
    case "paused":
    case "held":
    case "heldForUser":
    case "updating":
    case "maintenance":
      return "paused";
    case "offline":
      return "waiting for its worker";
    case "computerAway":
      return "waiting for its computer";
    case "stopping":
      return "stopping";
    case "waiting":
      return "waiting";
    case "provider":
      return "waiting for the model provider";
    case "question":
    case "questionRunning": {
      const waiting = options.ownerName ? `waiting for ${personFirstName(options.ownerName)}` : "waiting for your answer";
      return options.stopped ? `stopped, ${waiting}` : waiting;
    }
    case "draft":
      return "draft saved";
    case "sending":
      return "sending the first message";
    case "unsent":
      return "not sent";
    case "todo":
      return "something to do";
    case "snoozed":
      return "snoozed";
    case "stopped":
      return "stopped";
    case "finished":
      return "finished";
    case "idle":
      return options.neverRan ? "not started" : "idle";
  }
}

/** Most significant first. Branch and project rows show the first kind present
 * among their sessions; stopped and idle sessions never mark a group. A
 * session that waits for the user's answer comes first, also while its agent
 * goes on working. The owner's draft comes last, after a first message that
 * isn't sent yet: they mark a group only when nothing else does, so a group
 * shows its sessions' work and questions before them (`groupExecution`). */
export const GROUP_INDICATOR_PRIORITY: readonly SessionIndicatorKind[] = [
  "question",
  "questionRunning",
  "paused",
  "heldForUser",
  "recovering",
  "running",
  "pausing",
  "maintenancePausing",
  "stopping",
  "starting",
  "sending",
  "waiting",
  "provider",
  "updating",
  "offline",
  "computerAway",
  "maintenance",
  "held",
  "unsent",
  "draft",
];

/**
 * A session's facts as a group row ranks and shows them: with its draft, or its
 * first message on its way, only when nothing else about it marks the group. A session whose
 * agent works, waits or asks counts as that, never as a draft; an idle or
 * stopped one with a draft counts as a draft.
 */
export function groupExecution<T extends IndicatorFacts>(execution: T): T {
  if (!execution.draft && !execution.arriving) return execution;
  const agent = { ...execution, draft: undefined, arriving: undefined };
  return GROUP_INDICATOR_PRIORITY.includes(sessionIndicatorKind(agent)) ? agent : execution;
}

/** The kind a session counts as in the group rows that contain it. */
export function groupIndicatorKind(execution: IndicatorFacts): SessionIndicatorKind {
  return sessionIndicatorKind(groupExecution(execution));
}

/** Whether a session's status marks the group rows that contain it: work in
 * progress, waiting for attention, or the owner's draft. */
export function marksGroup(execution: IndicatorFacts): boolean {
  return GROUP_INDICATOR_PRIORITY.includes(groupIndicatorKind(execution));
}

/** The session whose indicator represents a group of sessions, or null. A
 * group shows it as `groupExecution` gives it. */
export function mostSignificantExecution<T extends IndicatorFacts>(executions: Iterable<T>): T | null {
  let best: T | null = null,
    rank = GROUP_INDICATOR_PRIORITY.length;
  for (const execution of executions) {
    const index = GROUP_INDICATOR_PRIORITY.indexOf(groupIndicatorKind(execution));
    if (index !== -1 && index < rank) {
      best = execution;
      rank = index;
    }
  }
  return best;
}

export function groupStatusIndicator(executions: Iterable<IndicatorFacts>, options: Pick<IndicatorOptions, "ownerName"> = {}): SessionStatusIndicator | null {
  const best = mostSignificantExecution(executions);
  return best ? sessionStatusIndicator(groupExecution(best), options) : null;
}

/** Why the sessions of a branch block its deletion, mirroring the server's
 * refusal (an active run or a non-idle runtime state); undefined when none do.
 * Open requests and drafts never block it: the reason is the execution's. */
export function sessionDeletionBlockedReason(executions: Iterable<SessionExecution>, subject = "this branch"): string | undefined {
  const busy = [...executions].filter((execution) => execution.busy);
  if (!busy.length) return undefined;
  const kinds = busy.map((execution) => executionIndicatorKind(execution));
  const kind = GROUP_INDICATOR_PRIORITY.find((candidate) => kinds.includes(candidate)) ?? kinds[0]!;
  if (kind === "paused") return `Resolve the paused agent in its chat before deleting ${subject}`;
  if (kind === "held") return `Wait for the workspace remediation to release the agent, or stop it, before deleting ${subject}`;
  if (kind === "heldForUser") return `Finish the repair of the agent's worker, or stop the agent, before deleting ${subject}`;
  if (kind === "updating" || kind === "pausing") return `Wait for the worker update to finish, or stop the agent, before deleting ${subject}`;
  if (kind === "offline") return `Wait for the agent's worker to be back, or stop the agent, before deleting ${subject}`;
  if (kind === "maintenance" || kind === "maintenancePausing") return `Wait for the maintenance to end, or stop the agent, before deleting ${subject}`;
  if (kind === "waiting" || kind === "provider" || kind === "computerAway") return `Stop the waiting agent before deleting ${subject}`;
  return `Stop the running agent before deleting ${subject}`;
}

/** The subset of the chat snapshot the chat page renders its status from. */
export type ChatExecutionSnapshot = {
  agentRunning: boolean;
  status: { status: string; message?: string; phase?: string; recovering?: true; remediation?: { needsUser?: unknown } };
  resumeState: SessionResumeState;
  /** Requests to the user open on the selected path. */
  pendingRequests?: readonly UserRequestSummary[];
  conversation: {
    head: string;
    responses: Record<
      string,
      {
        type: string;
        parent: string | null;
        providerUnavailable?: unknown;
      }
    >;
  };
};

/** True when the user is asked something the agent waits for: an
 * idle or waiting chat with an open request. */
export function chatAwaitsUserInput(snapshot: Pick<ChatExecutionSnapshot, "pendingRequests">): boolean {
  return (snapshot.pendingRequests?.length ?? 0) > 0;
}

/**
 * The execution the chat page presents for one snapshot of
 * `productChatSession()`: its status line, resume banner and answer form. A
 * workspace incident that holds the chat shows in its own status
 * (`synchronizing`, phase `workspace_remediation`): queued work, a due wait or
 * a run that stopped at the incident's gate (`workspaceRemediationHolds`).
 * Every other chat on the incident's worker keeps its status, a wait
 * included, whatever the app-wide remediation banner says. The precedence
 * mirrors `sessionExecutionStatus()`.
 */
export function chatSessionExecution(snapshot: ChatExecutionSnapshot): SessionExecution {
  const status = snapshot.status.status;
  const reason = snapshot.resumeState.resumable ? snapshot.resumeState.reason : null;
  if (status === "paused") return snapshot.status.recovering ? { status: "recovering", busy: true } : { status: "paused", pauseReason: "recovery", busy: true };
  if (status === "stopping") return { status: "stopping", busy: true };
  if (status === "thinking" || status === "compacting" || status === "processing" || status === "running" || snapshot.agentRunning) return { status: "running", busy: true };
  if (reason === "model_failure") return { status: "stopped", busy: false };
  if ((status === "idle" || status === "waiting") && chatAwaitsUserInput(snapshot)) return { status: "waiting", waitKind: "interactive", busy: status === "waiting" };
  if (status === "synchronizing" && snapshot.status.phase === "workspace_remediation")
    return { status: "paused", pauseReason: "remediation", ...(snapshot.status.remediation?.needsUser ? { needsUser: true } : {}), busy: true };
  if (status === "starting" || status === "synchronizing") return { status: "queued", busy: true };
  if (status === "waiting") {
    const head = snapshot.conversation.responses[snapshot.conversation.head];
    return { status: "waiting", waitKind: head?.providerUnavailable ? "provider" : "durable", busy: true };
  }
  if (status === "stopped" || status === "aborted" || status === "error") return { status: "stopped", busy: false };
  return { status: "idle", busy: false };
}
