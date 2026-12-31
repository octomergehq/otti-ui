/** Pure product conversation types. Execution and persistence live in the server. */
import type { SessionTarget } from "./session-target";
import type { MessageModelChange, MessageOrigin, MessageSentBy, MessageWorkerMove } from "./message-origin";
import type { AgentMessageKind } from "@ricsam/r5d-api/message-kind";
import type { ModelProviderFailureNotice, ModelProviderUnavailableNotice } from "./model-provider-unavailable";
import type { ToolResultNode } from "./agent-tool-results";
type EditFileToolCall = {
  id: string;
  name: "edit";
  input: {
    path: string;
    edits: Array<{ oldText: string; newText: string }>;
  };
};

type WriteToolCall = {
  id: string;
  name: "write";
  input: {
    path: string;
    content: string;
  };
};

export type AskUserQuestionsToolCall = {
  id: string;
  name: "ask_user_questions";
  input: {
    questions: Array<{
      id: string;
      question: string;
      allowMultiple?: boolean;
      recommendedOptionId?: string;
      options: Array<{
        id: string;
        label: string;
        description?: string;
      }>;
    }>;
  };
};

type WebFetchToolCall = {
  id: string;
  name: "web_fetch";
  input: {
    url: string;
    headers?: Record<string, string>;
  };
};

type WebSearchToolCall = {
  id: string;
  name: "web_search";
  input: {
    query: string;
    limit?: number;
  };
};

type WebReadToolCall = {
  id: string;
  name: "web_read";
  input: {
    url: string;
  };
};

type WebResearchToolCall = {
  id: string;
  name: "web_research";
  input: {
    query: string;
    sourceUrls?: string[];
    effort?: "quick" | "standard" | "deep";
  };
};

type SearchTablerIconsToolCall = {
  id: string;
  name: "search_tabler_icons";
  input: {
    query: string;
    limit?: number;
  };
};

type GenerateImageToolCall = {
  id: string;
  name: "generate_image";
  input: {
    prompt: string;
    aspectRatio?: string;
    imageSize?: string;
    filename?: string;
  };
};

export type RequestEnvVariablesToolCall = {
  id: string;
  name: "request_env_variables";
  input: {
    /** With the lifetime the agent suggests for each: at most one of expiresAt, deleteAfter and ttl. */
    envs: Array<{ name: string; description: string; expiresAt?: string | null; deleteAfter?: string | null; ttl?: string | null }>;
  };
};

type RemoveEnvToolCall = {
  id: string;
  name: "remove_env";
  input: {
    envs: string[];
  };
};

/** The agent dismisses its own open questions and environment requests. */
type DismissUserRequestsToolCall = {
  id: string;
  name: "dismiss_user_requests";
  input: {
    toolCallIds: string[];
    reason: string;
  };
};

type UpdateTaskStatusToolCall = {
  id: string;
  name: "update_task_status";
  input: {
    taskId: string;
    checked: boolean;
    /** A plan file other than the one shown to the user. */
    path?: string | null;
  };
};

type ShowPlanToolCall = {
  id: string;
  name: "show_plan";
  input: {
    /** The plan file; null clears the shown plan. */
    path: string | null;
  };
};

type StartSubagentToolCall = {
  id: string;
  name: "start_subagent";
  input: {
    /** Another project the user owns (slug or ID); absent for the conversation's own project. */
    project?: string | null;
    /** Absent for a shared child that runs in the parent's checkout. */
    branchName?: string | null;
    /** Source of a new carry/clean worktree; defaults to the parent's branch, or another project's default branch. */
    sourceBranch?: string | null;
    prompt: string;
    /** A model ID; absent: this conversation's model. */
    model?: string;
    effort?: string;
    provider?: string | null;
    workingTree?: "carry" | "clean" | "shared";
  };
};

type ShellToolCall = {
  id: string;
  name: "shell";
  input: {
    description: string;
    command: string;
    interactive?: boolean;
    shell?: "bash" | "zsh" | "sh";
    worker?: string | null;
    maskSecrets?: boolean | null;
    nowait?: boolean | null;
    wakeOnExit?: boolean | null;
  };
};

type ShellStartToolCall = {
  id: string;
  name: "shell_start";
  input: {
    command: string;
    cwd?: string;
    env?: Record<string, string>;
  };
};

type ShellPollToolCall = {
  id: string;
  name: "shell_poll";
  input: {
    run_id: string;
    cursor?: string;
    max_bytes?: number;
    wait_ms?: number;
    maskSecrets?: boolean | null;
  };
};

type ShellWriteToolCall = {
  id: string;
  name: "shell_write";
  input: {
    run_id: string;
    input?: string;
    eof?: boolean;
    cursor?: string;
    max_bytes?: number;
    wait_ms?: number;
  };
};

type ShellCancelToolCall = {
  id: string;
  name: "shell_cancel";
  input: {
    run_id: string;
    cursor?: string;
    max_bytes?: number;
  };
};

type ReadFileToolCall = {
  id: string;
  name: "read";
  input: {
    path: string;
    offset?: number;
    limit?: number;
  };
};

type GrepToolCall = {
  id: string;
  name: "grep";
  input: {
    pattern: string;
    path?: string;
    glob?: string;
    caseSensitive?: boolean;
    limit?: number;
  };
};

type FindToolCall = {
  id: string;
  name: "find";
  input: {
    pattern?: string;
    path?: string;
    type?: "file" | "directory" | "any";
    limit?: number;
  };
};

type LsToolCall = {
  id: string;
  name: "ls";
  input: {
    path?: string;
    limit?: number;
  };
};

type ConfirmWorkspaceRemediationToolCall = {
  id: string;
  name: "confirm_workspace_remediation";
  input: {
    reason: string;
    /** The remediation agent's own account; absent on older calls. */
    changes?: Array<{ path: string; action: string; detail?: string | null; location?: string | null }> | null;
    checks?: string[] | null;
    obligations?: string[] | null;
  };
};

type RecheckWorkspaceToolCall = {
  id: string;
  name: "recheck_workspace";
  input: {
    paths?: string[] | null;
  };
};

type ViewDiffToolCall = {
  id: string;
  name: "view_diff";
  input: {
    file_path: string;
    offset?: number;
    limit?: number;
  };
};

type ReportPlatformBugToolCall = {
  id: string;
  name: "report_platform_bug";
  input: {
    title: string;
    description: string;
    severity?: "soft" | "critical";
  };
};

type SendNotificationToolCall = {
  id: string;
  name: "send_notification";
  input: {
    subject: string;
    message: string;
  };
};

type NameSessionToolCall = {
  id: string;
  name: "name_session";
  input: {
    name: string;
    /** The user asked for the rename: it may replace a name the user gave. */
    userRequested?: boolean | null;
  };
};

type UserTodosToolCall = {
  id: string;
  name: "user_todos";
  input: {
    add?: Array<{ text: string; details?: string | null; continues?: boolean | null; until_merged?: string | null }> | null;
    change?: Array<{ id: string; text?: string | null; details?: string | null; continues?: boolean | null; until_merged?: string | null }> | null;
    /** The IDs of those that are done, that the user no longer has to do, that stand first, and that are put back. */
    done?: string[] | null;
    delete?: string[] | null;
    order?: string[] | null;
    restore?: string[] | null;
    /** The to-dos of all the user's conversations, once they asked for it. */
    all_chats?: boolean | null;
  };
};

type MarkUnreadToolCall = { id: string; name: "mark_unread"; input: Record<string, never> };

/** r5d's MCP tools: a lookup of the conversation's MCP servers and
 * their tools, and a call of one of them by its server and name. */
type McpLookupToolCall = {
  id: string;
  name: "lookup_mcp";
  input: { server?: string | null; tools?: string[] | null; query?: string | null };
};

type McpCallToolCall = {
  id: string;
  name: "call_mcp";
  input: { server: string; tool: string; arguments?: Record<string, unknown> | null };
};

/** The browser tools' lookup. A call of a browser
 * tool (call_browser_tool) shows as the browser tool call inside it, so only
 * a call the model is still streaming shows by its own name. */
type BrowserToolsLookupCall = {
  id: string;
  name: "list_browser_tools";
  input: { tools?: string[] | null; query?: string | null };
};

type BrowserToolCallCall = {
  id: string;
  name: "call_browser_tool";
  input: { tool?: string | null; arguments?: Record<string, unknown> | null };
};

export type BrowserToolName =
  | "browser_port_forward"
  | "browser_list_port_forwards"
  | "browser_stop_port_forward"
  | "browser_list_tabs"
  | "browser_list_downloads"
  | "browser_get_download"
  | "browser_delete_download"
  | "browser_export_page"
  | "browser_upload_files"
  | "browser_open_tab"
  | "browser_close_tab"
  | "browser_navigate"
  | "browser_set_viewport"
  | "browser_read_page"
  | "browser_screenshot"
  | "browser_move_mouse"
  | "browser_mouse_click"
  | "browser_scroll"
  | "browser_wait_for"
  | "browser_form_input"
  | "browser_fill_secret"
  | "browser_keyboard"
  | "browser_keyboard_type"
  | "browser_run_js";

type BrowserToolCall = {
  [Name in BrowserToolName]: {
    id: string;
    name: Name;
    input: Record<string, unknown>;
  };
}[BrowserToolName];

/** A call that sees and uses the screen of one of the user's computers (computer-tool.ts). */
type ComputerToolCall = { id: string; name: "computer"; input: Record<string, unknown> };

export type ToolCall =
  | { id: string; name: "transfer_poll"; input: { operationId: string; waitMs?: number; resume?: boolean } }
  | { id: string; name: "transfer_cancel"; input: { operationId: string } }
  | { id: string; name: "wait"; input: import("./session-wait").SessionWaitInput }
  | { id: string; name: "switch_worker"; input: import("./session-worker-switch").SwitchWorkerInput }
  | { id: string; name: "switch_branch"; input: import("./session-branch-switch").SwitchBranchInput }
  | { id: string; name: "copy_file"; input: { path: string; to: string; from?: string | null; name?: string | null; resumeOperationId?: string | null } }
  | EditFileToolCall
  | WriteToolCall
  | UpdateTaskStatusToolCall
  | ShowPlanToolCall
  | StartSubagentToolCall
  | AskUserQuestionsToolCall
  | WebFetchToolCall
  | WebSearchToolCall
  | WebReadToolCall
  | WebResearchToolCall
  | SearchTablerIconsToolCall
  | GenerateImageToolCall
  | RequestEnvVariablesToolCall
  | RemoveEnvToolCall
  | DismissUserRequestsToolCall
  | ShellToolCall
  | ShellStartToolCall
  | ShellPollToolCall
  | ShellWriteToolCall
  | ShellCancelToolCall
  | ReadFileToolCall
  | GrepToolCall
  | FindToolCall
  | LsToolCall
  | ConfirmWorkspaceRemediationToolCall
  | RecheckWorkspaceToolCall
  | ViewDiffToolCall
  | ReportPlatformBugToolCall
  | SendNotificationToolCall
  | NameSessionToolCall
  | UserTodosToolCall
  | MarkUnreadToolCall
  | McpLookupToolCall
  | McpCallToolCall
  | BrowserToolsLookupCall
  | BrowserToolCallCall
  | BrowserToolCall
  | ComputerToolCall;

// Error information for a response node
export interface ResponseError {
  type: "rate_limit" | "api_error" | "tool_error";
  message: string;
  code?: string;
  requestId?: string;
}

// Q&A types for ask_user_questions tool
export interface QuestionOption {
  id: string;
  label: string;
  description?: string;
}

export interface AIQuestion {
  id: string;
  question: string;
  options: QuestionOption[];
  allowMultiple?: boolean;
  recommendedOptionId?: string;
}

export interface UserAnswer {
  questionId: string;
  question: string;
  selectedOptionIds: string[];
  selectedLabels: string[];
  customAnswer?: string;
}

/**
 * Context attached to a conversation node: the mode, provider, model and its
 * options (effort, speed, Daybreak) a message was sent with; a message without a model ran
 * on its connection's or its project and branch's default model. Persisted
 * messages are display data: an old message may name a mode that no longer
 * exists (Plan mode, since removed), a tier instead of a model (from before
 * messages named models), or a connection that was deleted since.
 */
export type MessageContext = {
  mode: ChatMode;
  workspaceStartCommitHash?: string;
  /** Null for a reader who isn't told it: anyone who reads a published chat (`shownSelectionOf`). */
  connection?: import("./model-selection").ModelConnectionRef | null;
  model?: string;
} & import("@ricsam/r5d-api/model-options").ModelRunOptions;

type ResponseNodeBase = {
  id: string;
  parent: string | null;
  timestamp: string;
  context: MessageContext;
  /** Source worker recorded by the runtime, used only for ephemeral file links. */
  fileOrigin?: import("./worker-file-reference").WorkerFileOrigin;
};

export type AssistantResponseNodeData = {
  type: "assistant_message";
  content: string;
  toolCalls: ToolCall[];
  thinking:
    | {
        content: string;
        signature: string;
      }
    | undefined;
  /** The turn ended here without text or a tool call, and no question to the
   * user says why: the transcript says so in the answer's place (`NO_REPLY_NOTE`). */
  noReply?: true;
  /** The Claude model that answered, by Claude's own ID (`claude-opus-5-6`), where Claude Code said it: the model of the
   * context is its alias (`claude-code-opus`), which runs a newer model with a newer Claude Code. */
  ranModel?: string;
};

export interface InjectedContextFilesMetadata {
  /** File identifiers that were injected: "artifact:filename" or "spec:filename" */
  fileIds: string[];
}

export type SubagentFinishedStatus = "completed" | "failed" | "stopped";

/** Machine-originated marker on the user-role node that reports a finished sub-agent run. */
export type SubagentFinishedSignal = {
  sessionId: string;
  /** The child's project; absent on notices recorded before cross-project subagents. */
  projectId?: string;
  /** The slug of the child's project. */
  projectPath?: string;
  branchName: string;
  status: SubagentFinishedStatus;
  runGeneration: number;
  /** Distinguishes generation-zero provisioning outcomes across explicit retries. */
  provisioningAttemptId?: string;
  occurredAt: string;
  /** The user's reason when they stopped this subagent itself from its chat. */
  stopReason?: string;
};

/** A file transfer's end, on the platform notice that reports it. */
export type ArtifactTransferFinishedSignal = {
  operationId: string;
  state: "completed" | "failed" | "cancelled";
  /** The file the transfer names; absent on notices recorded before it was carried. */
  filename?: string;
};

/** A shell run's end, on the platform notice that woke a waiting agent for it,
 * as the worker's state reported it. `unknown` means the worker no
 * longer had the process: it is not evidence of how the run ended. */
export type ShellRunExitSignal = {
  runId: string;
  state: "completed" | "cancelled" | "unknown";
  exitCode: number | null;
  stdoutBytes?: number;
  stderrBytes?: number;
  /** The worker label the notice named. */
  worker?: string;
  /** When the run ended, where the notice says it. */
  endedAt?: string;
};

export type UserResponseNodeData =
  | {
      type: "user_message";
      content: string;
      attachments?: import("./message-attachments").MessageAttachment[];
      /** Start a new upstream-model context at this node while retaining the full conversation tree. */
      freshContext?: true;
      /** Set by the platform when a sub-agent launched from this session reaches a terminal run status. */
      subagentFinished?: SubagentFinishedSignal;
      /** Set by the platform when the model provider refused a step; the session retries it at `retryAt`. */
      providerUnavailable?: ModelProviderUnavailableNotice;
      modelFailure?: ModelProviderFailureNotice;
      /** Optional display title supplied by the sender, for example via r5dctl --sender. Never an identity. */
      sender?: string;
      /** Server-verified provenance derived from the authenticated entrypoint; absent on nodes recorded before origin tracking. */
      origin?: MessageOrigin;
      /** Set on an r5dctl message that moved this conversation to another
       * worker before it was accepted (`--move-to`); its header says so. */
      workerMove?: MessageWorkerMove;
      /** What an r5dctl message asks of its recipient, as its sender says
       * (`--kind`). The navigation index carries it: a fresh context's
       * digest chooses its quotes by it before reading bodies. */
      messageKind?: AgentMessageKind;
      /** Set on a message that changed the model, effort or provider its
       * conversation runs on when it was delivered; its header says so. */
      modelChange?: MessageModelChange;
      /** In the place of a message that a teammate deleted: who did. Null for a reader who isn't told, as anyone who
       * reads a published chat. */
      deletedBy?: MessageSentBy | null;
      /** Set on the platform notice that a file transfer ended; absent on older notices. */
      artifactTransferFinished?: ArtifactTransferFinishedSignal;
      /** Set on the platform notice that a shell run ended. Only full
       * item bodies carry it; the navigation index does not. */
      shellRunExit?: ShellRunExitSignal;
      /** Set on the platform notices that a run paused for a workspace
       * remediation and that the remediation finished: the incident and
       * its remediation chat. Absent on notices recorded before them. */
      workspaceRemediation?: import("./workspace-remediation").WorkspaceRemediationNoticeRef;
    }
  | {
      type: "injected_context";
      content: string;
      injectedContextFiles: InjectedContextFilesMetadata;
    };

export type ResponseNodeData =
  | UserResponseNodeData
  | {
      type: "tool_result";
      toolResults: ToolResultNode[];
    }
  | AssistantResponseNodeData;

// A single node in the conversation tree
export type ResponseNode = ResponseNodeBase & ResponseNodeData;
export type UserResponseNode = ResponseNodeBase & UserResponseNodeData;

export function isUserInputNode(node: ResponseNode): node is UserResponseNode {
  return node.type === "user_message" || node.type === "injected_context";
}

export function isInjectedContextNode(
  node: ResponseNode,
): node is ResponseNodeBase & Extract<UserResponseNodeData, { type: "injected_context" }> {
  return node.type === "injected_context";
}

// Token usage information
export interface TokenUsage {
  inputTokens: number; // From countTokens API
  outputTokens: number; // From response.usage
  contextWindow?: number; // Model context window used for the request
  /** `inputTokens` is the runner's estimate of a request no response has measured yet: the latest request of
   * the context segment, or the fresh context's first request its reset recorded. */
  estimated?: boolean;
}

// Chat mode
// - agent: Intent-sensitive mode that answers questions or completes requested project work
// - workspace_remediation: Automatic workspace remediation session that resolves a worker's refused
//   publication (a conflict, a large diff, unsafe files). Its former name, large_diff_remediation,
//   is still what the API reports for one more release (reportedChatModeOf).
export type ChatMode = "agent" | "workspace_remediation" | "large_diff_remediation";

// The full conversation structure
export interface Conversation {
  id: string;
  target: SessionTarget;
  createdAt: string;
  responses: Record<string, ResponseNode>;
  head: string; // Current response ID (tip of the active branch)
  revision: number; // Monotonic server revision for deterministic sync
  tokenUsage?: TokenUsage;
  /**
   * Present when `responses` holds only a window of the displayed path.
   * Absent from complete snapshots.
   */
  window?: import("./chat-window").ChatWindow;
}


/** Pure transcript traversal; never schedules historical effects. */
export function getThread(conversation:Conversation,responseId?:string):ResponseNode[]{
 const thread:ResponseNode[]=[];const visited=new Set<string>();let id:string|null=responseId??conversation.head;
 while(id){if(visited.has(id))throw new Error('Conversation parent cycle');visited.add(id);const node:ResponseNode|undefined=conversation.responses[id];if(!node)break;thread.push(node);id=node.parent;}
 return thread.reverse();
}
export function getConversationState(conversation:Conversation):{type:'pending_user_message';node:UserResponseNode}|{type:'pending_tools';node:ResponseNodeBase&AssistantResponseNodeData}|{type:'pending_tool_results';node:ResponseNode&{type:'tool_result'}}|{type:'idle'}{
 // A quiet dismissal settles its request's call but
 // is nothing for the agent to answer: the turn ends where it ended before it.
 const thread=getThread(conversation),head=thread.findLast(node=>!isQuietDismissalNode(node));if(!head)return {type:'idle'};
 if(isUserInputNode(head))return {type:'pending_user_message',node:head};
 const resolved=new Set(thread.flatMap(node=>node.type==='tool_result'?node.toolResults.map(result=>result.toolCallId):[]));
 // The agent went on from every step but its last one, also where the conversation went back into the middle of a step: of
 // those, only what they ask the user is still open.
 let last=true;
 for(const node of [...thread].reverse())if(node.type==='assistant_message'){
  const calls=node.toolCalls.filter(call=>!resolved.has(call.id)&&(last||call.name==='ask_user_questions'||call.name==='request_env_variables'));
  if(calls.length)return {type:'pending_tools',node:{...node,toolCalls:calls}};
  last=false;
 }
 return head.type==='tool_result'?{type:'pending_tool_results',node:head}:{type:'idle'};
}

/** Whether an item is a quiet dismissal of a request to the user: a result
 * the agent is never told about. Persisted display data is untrusted. */
export function isQuietDismissalNode(node: ResponseNode): boolean {
  if (node.type !== "tool_result" || !Array.isArray(node.toolResults) || !node.toolResults.length) return false;
  return node.toolResults.every((entry) => {
    const result = entry?.result as { dismissed?: unknown; quiet?: unknown } | undefined;
    return !!result && typeof result === "object" && result.dismissed === true && result.quiet === true;
  });
}
