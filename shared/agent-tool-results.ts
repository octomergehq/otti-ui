// Re-export types from services
import type { UserAnswer } from "./conversation";
import type { SessionTarget } from "./session-target";

export interface EditResult {
  type: "edit";
  file: string;
  edits: number;
  /** Fingerprint of the resulting file: the agent's latest known state of it. */
  gitBlobHash?: string;
}

export interface WriteResult {
  type: "write";
  file: string;
  gitBlobHash?: string;
}

export interface ReadImageResult {
  type: "read";
  kind: "image";
  file: string;
  /** Session-relative snapshot path under chats/<session>/ */
  snapshotPath: string;
  mediaType: "image/png" | "image/jpeg";
  fileSizeBytes: number;
  width: number;
  height: number;
  /** Extra agent-facing context, e.g. that a full-page capture was height-capped. */
  note?: string;
  /** The snapshot model requests deliver: its artifact
   * file and the sha256 of its bytes, which names the copy the server stored
   * for the model. Results recorded before images were delivered this way
   * have none. */
  modelImage?: { path: string; sha256: string; mediaType: string };
}

export type WorkspaceToolResult = {
  type: "workspace_status" | "workspace_publish";
  workerLabel?: string;
  [key: string]: unknown;
};

export type BrowserResult = {
  type: "browser";
  action: string;
  [key: string]: unknown;
};

export type ViewDiffResult = {
  type: "view_diff";
  file: string;
  diff: string;
};

export type UpdateTaskStatusResult = {
  type: "update_task_status";
  /** The plan file; results recorded before it named a managed plan ID instead. */
  path?: string;
  taskId: string;
  checked: boolean;
  message: string;
};

/** show_plan: the plan file now shown to the user, or null when cleared. */
export type ShowPlanResult = {
  type: "show_plan";
  path: string | null;
  title?: string;
  tasks?: number;
  completed?: number;
  message: string;
};

export type StartSubagentResult = {
  type: "start_subagent";
  sessionId: string;
  /** The child's project. Absent on results recorded before cross-project subagents. */
  projectId?: string;
  /** The slug of the child's project. */
  projectPath?: string;
  /** The child works in another project than the conversation that started it. */
  crossProject?: boolean;
  branchName: string;
  /** Launch-time worktree origin; no commit hash, which would go stale. For shared, the checkout the child runs in. */
  sourceBranch: string;
  workingTree: "carry" | "clean" | "shared";
  /** `@<slug>/<branch>` reference to the child's checkout. */
  checkoutReference?: string;
  worker: string;
  /** The model ID the child runs on; a tier name on older results. */
  model?: string;
  /** Its effort; absent for a model without efforts. */
  effort?: string;
  /** Its speed and OpenAI's Daybreak, when it runs with them. */
  speed?: string;
  daybreak?: boolean;
  /** The model provider (connection name) the child runs on; absent on older results. */
  provider?: string;
  status: "provisioning" | "queued" | "running" | "waiting" | "stopping" | "completed" | "failed" | "stopped";
  sessionPath: string;
  statusCommand: string;
  conversationCommand: string;
};

export type AskUserQuestionsResult = {
  type: "ask_user_questions";
  /**
   * Are attached when the user has answered the questions
   */
  answers: UserAnswer[];
  toolCallId: string;
  content?: string;
  /** The user dismissed the questions without answering them. */
  dismissed?: boolean;
  /** With `dismissed`: a quiet dismissal, which the agent was not told about. */
  quiet?: boolean;
  /** The agent that answered with r5dctl instead of the user. */
  answeredBy?: RequestAnswerer;
  /** The teammate who wrote the reply with the user's prompt access. Persisted display data: read through `replySentBy`. */
  sentBy?: unknown;
  /** The agent that asked dismissed them itself, with this reason; `dismissed` is set too. Persisted display data: read through `userRequestAgentDismissal`. */
  agentDismissal?: unknown;
  /** The reply moved the chat to another worker first. Persisted display data: read through `normalizeMessageWorkerMove`. */
  workerMove?: unknown;
  /** The files the reply carries, its message's attachments. Display data: read through `messageAttachmentsSchema`. */
  attachments?: unknown;
};

/** The agent session that answered a request to the user with r5dctl. */
export type RequestAnswerer = { sessionId: string; sessionName?: string; workerLabel: string };

export type WebFetchToolResult = {
  type: "web_fetch";
  statusCode?: number;
  contentType?: string;
  body?: string;
};

export type WebSearchResultItem = {
  title: string;
  url: string;
  snippet?: string;
  engine?: string;
  score?: number;
};

export type WebSearchToolResult = {
  type: "web_search";
  query: string;
  results: WebSearchResultItem[];
};

export type WebPageLink = {
  title: string;
  url: string;
};

export type WebReadToolResult = {
  type: "web_read";
  url: string;
  finalUrl: string;
  title: string;
  markdown: string;
  links: WebPageLink[];
  truncated: boolean;
};

export type WebResearchSource = {
  url: string;
  title?: string;
  used: boolean;
};

export type WebResearchToolResult = {
  type: "web_research";
  answer: string;
  sources: WebResearchSource[];
  confidence?: "low" | "medium" | "high";
  notes?: string;
};

export type WebResearchProgress = {
  phase: "searching" | "reading" | "synthesizing";
  message: string;
  searchResults?: number;
  pagesStarted?: number;
  pagesRead?: number;
  currentUrl?: string;
  sources?: number;
};

export type SearchTablerIconsResult = {
  type: "search_tabler_icons";
  icons: Array<{
    name: string; // React component name (e.g., "IconSearch")
    kebabCase: string; // kebab-case name (e.g., "search")
  }>;
  total: number;
  query: string;
};

export type GenerateImageResult = {
  type: "generate_image";
  imageId: string; // UUID for persistent storage
  filePath: string; // e.g., "frontend/public/hero-background.png"
  prompt: string;
  aspectRatio: string;
  imageSize: string;
  usage: {
    inputTokens: number;
    outputTokens: number;
  };
};

export type EnvVarInfo = {
  name: string;
  description: string;
};

export type EnvVarInput = {
  name: string;
  value: string;
  /** Whether the entry is stored as a secret (hidden and masked in shell output). Omitted uses the request's hint or preserves existing (default true). */
  secret?: boolean;
  /** The lifetime the user chose for the value: naming none of the three takes the request's suggestion, null for all three none. */
  expiresAt?: string | null;
  deleteAfter?: string | null;
  ttl?: string | null;
};

export type PendingEnvResponse = {
  values: EnvVarInput[];
  additionalContext?: string;
};

export type RequestEnvVariablesResult = {
  type: "request_env_variables";
  envVars: EnvVarInfo[];
  configured: string[];
  /** The lifetime each configured value got, when the reply decided any. Persisted display data: read through `readReplyLifetimes`. */
  lifetimes?: unknown;
  missing: string[];
  additionalContext?: string;
  /** The user dismissed the request without providing values. */
  dismissed?: boolean;
  /** With `dismissed`: a quiet dismissal, which the agent was not told about. */
  quiet?: boolean;
  /** The agent that answered with r5dctl instead of the user. */
  answeredBy?: RequestAnswerer;
  /** In a team's own chat, the member who gave the reply. Persisted display data: read through `replySentBy`. */
  sentBy?: unknown;
  /** The agent that asked dismissed it itself, with this reason; `dismissed` is set too. Persisted display data: read through `userRequestAgentDismissal`. */
  agentDismissal?: unknown;
  /** The reply moved the chat to another worker first. Persisted display data: read through `normalizeMessageWorkerMove`. */
  workerMove?: unknown;
};

/** dismiss_user_requests: the questions and environment requests the
 * agent dismissed itself, the reason it gave the user, and the named requests
 * it left as they are. A call that dismissed nothing is a tool error. */
export type DismissUserRequestsResult = {
  type: "dismiss_user_requests";
  dismissed: Array<{ toolCallId: string; toolName: string; kind: string; summary?: string }>;
  reason: string;
  skipped?: Array<{ toolCallId: string; reason: string }>;
  message: string;
};

export type RemoveEnvResult = {
  type: "remove_env";
  message: string;
  removedVars: Array<{ name: string }>;
};

export type PollableShellStatus = "starting" | "running" | "exited" | "cancelled" | "failed";

/** What the transcript shows of a shell call or a call on its run: the facts
 * the run's record holds. The worker's platform belongs to the worker,
 * not to the run, and the command's working directory to the call. */
export type PollableShellResultBase = {
  runId: string;
  target: SessionTarget;
  sessionId: string;
  workerLabel: string;
  mode: "foreground" | "detached";
  command: string;
  status: PollableShellStatus;
  exitCode?: number;
  /** Its worker ended it because its machine's memory was running out; its output ends with how much was left. */
  outOfMemory?: true;
  /** Number of known secret values masked as `[redacted]` in this result's stdout/stderr. */
  maskedSecrets?: number;
  stdoutChunk: string;
  stderrChunk: string;
  nextCursor: string;
  truncated: {
    stdoutBytesAvailable: number;
    stderrBytesAvailable: number;
    stdoutBytesReturned: number;
    stderrBytesReturned: number;
    /** Bytes elided before the returned chunk when the poll read a tail; absent on results persisted before the field existed. */
    stdoutBytesSkipped?: number;
    stderrBytesSkipped?: number;
    stdoutHasMore: boolean;
    stderrHasMore: boolean;
  };
  error?: string;
  /** Set when a blocking poll returned before its wait window because of a session-level event; the process is still active. */
  wakeReason?: "subagent_finished" | "user_message";
  /** The child session that reached a terminal status, for `subagent_finished` wakes. */
  wakeSubagent?: {
    sessionId: string;
    branchName: string;
    status: "completed" | "failed" | "stopped";
  };
};

export type ShellResult = PollableShellResultBase & {
  type: "shell";
  stdout: string;
  stderr: string;
  fileChanges: Array<{
    path: string;
    operation: "create" | "modify" | "delete" | "move" | "copy";
    destPath?: string;
  }>;
};

export type ShellStartResult = PollableShellResultBase & {
  type: "shell_start";
};

export type ShellPollResult = PollableShellResultBase & {
  type: "shell_poll";
  /** How long a poll waited for its process before reading, and why it stopped. */
  waitedMs?: number;
  waitEnded?: import("./shell-poll").ShellPollWaitEnd;
};

export type ShellWriteResult = PollableShellResultBase & {
  type: "shell_write";
};

export type ShellCancelResult = PollableShellResultBase & {
  type: "shell_cancel";
};

/** A completed copy_file: one file copied between this conversation's
 * worker and a remote, or between two remotes. Refusals carry `error` and
 * arrive as the call's tool error. */
export type CopyFileResult = {
  type: "copy_file";
  from: string;
  to: string;
  /** The path as the source named it. */
  source: string;
  /** Where it landed on `to`, in `$OTTI_ROOT` form. */
  path: string;
  size: number;
  sha256: string;
  message?: string;
};

export type ConfirmWorkspaceRemediationResult = {
  type: "confirm_workspace_remediation";
  /** The kind of incident this confirmation closed; older records carry none. */
  kind?: "large_diff" | "unsafe_content" | "sync_conflict";
  changed: boolean;
  commitHash: string;
  diffSizeBytes: number;
  status: string;
  reason: string;
  workspaceSync?: import("./workspace-sync-result").WorkerWorkspaceSyncResult;
  /** How many paused conversations the confirmation resumed: they
   * continue where they stopped and are told nothing. */
  resumed?: number;
  /** Who the remediation agent's messages reached: told now, told
   * once they can take input, and not told because they were stopped or
   * deleted. */
  told?: { sessions: number; deferred: number; notTold?: Array<{ sessionId: string; reason: string }> };
  /** The same in one sentence, for the agent. */
  delivery?: string;
  /** What r5d verified itself: its check after the publication found nothing
   * the publisher refuses (`clean`), and what the publication changed in the
   * workspace from the worker, whichever tool made the change (every
   * change counted, the first 50 listed, the remediation's own notes left
   * out; `ignoreFiles` counts the `.gitignore` files among them). */
  verified?: { clean?: boolean; published?: { total: number; paths: Array<{ path: string; status: string }> }; ignoreFiles?: number };
  notes?: string[];
};

/** A session a workspace incident pauses or holds, as recheck_workspace lists it. */
export type RemediationWaitingSession = { id: string; name: string | null; checkout: string | null };

/** `lookup_mcp`: the MCP servers the conversation reaches and their
 * tools. The servers' text is third-party. */
export type McpLookupResult = {
  type: "lookup_mcp";
  servers: Array<{
    server: string;
    name: string;
    status: string;
    detail?: string;
    stale?: string;
    instructions?: string;
    tools: Array<{ tool: string; title?: string; description?: string; annotations?: Record<string, boolean>; inputSchema?: Record<string, unknown> }>;
    omittedByToolBound?: string[];
    unsupported?: Array<{ tool: string; reason: string }>;
  }>;
  notFound?: string[];
  note?: string;
};

/** `list_browser_tools`: the browser tools call_browser_tool calls, each
 * with what it does, and with its input schema when the lookup named it,
 * and the account's browsers. */
export type BrowserToolsLookupResult = {
  type: "list_browser_tools";
  tools: Array<{ tool: string; description?: string; inputSchema?: Record<string, unknown> }>;
  browsers?: Array<{ label: string; connected: boolean; default?: boolean }>;
  notFound?: string[];
  note?: string;
};

/** `recheck_workspace`: the incident's evidence and the publisher's own
 * check of the workspace, run read-only on the remediation's worker. */
export type RecheckWorkspaceResult = {
  type: "recheck_workspace";
  incident: { id: string; kind: string; worker: string; error: string | null; evidence: string[] };
  /** The sessions that wait for this remediation: paused when the
   * incident opened, or held since because they were given work. */
  sessions?: { worker: string; paused: RemediationWaitingSession[]; held: RemediationWaitingSession[]; note?: string };
  /** Left out when storage's answer can't be told without trying. */
  publishable?: boolean;
  summary?: string;
  unavailable?: string;
  /** Storage's room for a capacity incident: its last refusal, the
   * account's limits and the workspace now, what the publication would hold,
   * and whether storage would take it. Untrusted when read back. */
  capacity?: Record<string, unknown>;
  check: Record<string, unknown> | null;
};

export interface ReadTextResult {
  type: "read";
  kind: "text";
  file: string;
  gitBlobHash?: string;
  content: string; // Line-numbered content
  totalLines: number; // Total lines in file
  startLine: number; // First line returned
  endLine: number; // Last line returned
  truncated: boolean;
  continuation?: string;
}

export type ReadResult = ReadTextResult | ReadImageResult;

export interface GrepResult {
  type: "grep";
  content: string;
  matchCount: number;
  truncated: boolean;
}

export interface FindResult {
  type: "find";
  content: string;
  count: number;
  truncated: boolean;
}

export interface LsResult {
  type: "ls";
  path: string;
  content: string;
  count: number;
  truncated: boolean;
}

export interface PlatformBugReportReference {
  reportId: string;
  title: string;
  severity: "soft" | "critical";
  haltsRun: boolean;
}

export type ReportPlatformBugResult = {
  type: "report_platform_bug";
  reportId: string;
  title: string;
  severity: "soft" | "critical";
  haltsRun: boolean;
  message: string;
};

/** send_notification: accepted for sending, or why no email was sent. `delivery`: by email (also when absent,
 * as results before the phone apps have it), on the user's phone in the app instead of email (`phone`), or both. */
export type SendNotificationResult =
  | {
      type: "send_notification";
      status: "accepted";
      notificationId: string;
      subject: string;
      message: string;
      delivery?: "email" | "phone" | "email_and_phone";
    }
  | {
      type: "send_notification";
      status: "not_sent";
      /** `muted`: the user muted the chat. `paused`: the installation's chats email nobody for now. */
      reason: "email_unavailable" | "paused" | "no_verified_email" | "disabled" | "muted" | "subagent" | "duplicate" | "rate_limited" | "interrupted";
      message: string;
      /** The earlier notification a duplicate repeats. */
      notificationId?: string;
      /** When a rate-limited notification can be sent. */
      retryAfter?: string;
    };

/** name_session: the conversation's new name, or the name it keeps because the
 * user may have chosen it (session-names.ts). */
export type NameSessionResult =
  | {
      type: "name_session";
      status: "named";
      name: string;
      /** The name it had, when the call changed it. */
      previousName?: string;
      message: string;
    }
  | {
      type: "name_session";
      status: "kept";
      name: string;
      requestedName: string;
      /** user_named: the user gave the name; unrecorded: it was given before r5d recorded who names conversations. */
      reason: "user_named" | "unrecorded";
      message: string;
    };

/** A to-do that is open for the user in the agent's conversation or, in a look at all of theirs, in the one it names (`chat`). */
export type UserTodoResultEntry = {
  id: string; text: string; continues?: true; /** The pull request whose merge or close ticks it off. */ untilMerged?: string; snoozedUntil?: string;
  addedAt?: string; details?: string; chat?: { id: string; name?: string; project?: string };
};
type NamedTodo = { id: string; text: string };
/** user_todos: what is on the user's to-do list from the agent's conversation, or from all of theirs (`allChats`), after the call, and
 * what the call did. `updated`: those it wanted to add that were on the list already, which took what else it said of them.
 * `notAdded`: those that were deleted before, which the agent didn't know. `changed`: with what one said before. `awaited`: not ticked off, since another conversation's agent waits for them.
 * `deletedMeanwhile`: what was deleted since the agent last heard of the list. `notOpen`: IDs it named that weren't open. */
export type UserTodosResult =
  | {
      type: "user_todos"; status: "updated"; allChats?: true; open: UserTodoResultEntry[];
      updated?: NamedTodo[]; notAdded?: NamedTodo[]; changed?: Array<NamedTodo & { was?: string }>; done?: NamedTodo[]; deleted?: NamedTodo[]; restored?: NamedTodo[]; ordered?: true;
      awaited?: NamedTodo[]; deletedMeanwhile?: NamedTodo[]; notOpen?: string[]; message: string;
    }
  | { type: "user_todos"; status: "not_recorded"; reason: "subagent"; message: string };
/** mark_unread: the conversation is unread for the user once the turn ends. */
export type MarkUnreadResult = { type: "mark_unread"; status: "marked"; message: string } | { type: "mark_unread"; status: "not_recorded"; reason: "subagent"; message: string };

/** One of the own tool calls of an agent of Your agents,
 * as the agent reported its result: the text it returned, and the agent's own
 * details. */
export type CliToolResult = {
  type: "cli_tool";
  cli: "claude-code" | "codex" | "antigravity";
  tool: string;
  text?: string;
  isError?: boolean;
  exitCode?: number;
  details?: unknown;
};

export type ToolResult =
  | { type: "unknown_outcome"; operationId: string; toolName: string; message: string; detail?: string }
  | import("./session-wait").SessionWaitResult
  | import("./session-worker-switch").SwitchWorkerResult
  | import("./session-branch-switch").SwitchBranchResult
  | import("./session-branch-switch").SwitchBranchQueuedResult
  | AskUserQuestionsResult
  | EditResult
  | WriteResult
  | WebFetchToolResult
  | WebSearchToolResult
  | WebReadToolResult
  | WebResearchToolResult
  | SearchTablerIconsResult
  | GenerateImageResult
  | RequestEnvVariablesResult
  | DismissUserRequestsResult
  | RemoveEnvResult
  | UpdateTaskStatusResult
  | ShowPlanResult
  | StartSubagentResult
  | ShellResult
  | ShellStartResult
  | ShellPollResult
  | ShellWriteResult
  | ShellCancelResult
  | ConfirmWorkspaceRemediationResult
  | RecheckWorkspaceResult
  | McpLookupResult
  | BrowserToolsLookupResult
  | CopyFileResult
  | ReadResult
  | GrepResult
  | FindResult
  | LsResult
  | ViewDiffResult
  | ReportPlatformBugResult
  | SendNotificationResult
  | NameSessionResult
  | UserTodosResult
  | MarkUnreadResult
  | BrowserResult
  | import("./computer-tool").ComputerToolResult
  | CliToolResult
  | ({ type: "artifact_transfer"; message?: string } & import("./artifact-transfer-progress").TransferProgress)
  | WorkspaceToolResult;

export type ToolResultNode = {
  toolCallId: string;
  toolError?: string;
  result?: ToolResult;
  /**
   * Durable explanation for a tool call that was intentionally not executed.
   * Kept alongside `toolError` so older renderers still display the failure.
   */
  cancellation?: {
    code: "workspace_paused" | "remediation_completed" | "historical_incomplete_batch" | "user_cancelled";
    message: string;
  };
  /**
   * Nothing of a `shell` call's command was started: it was refused before
   * that, or it was still behind another call of its step when the step ended.
   */
  notStarted?: true;
};
