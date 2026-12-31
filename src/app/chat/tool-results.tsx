/**
 * Tool results: the complete output of each tool call.
 *
 * Inside a tool part (`ToolPartScope`) every renderer shows
 * its content open and flat, except subagent details which keep a compact
 * disclosure row. Outside a part (`ToolResults`, a plain list) a
 * long result starts as one line that opens to the same content.
 *
 * Results are untrusted display data: malformed shapes use the raw-JSON
 * fallback (`InvalidTool`), and each result renders inside its own
 * `ToolRenderBoundary`. Text keeps its contrast: secondary text uses
 * `muted-foreground`, never opacity.
 */
import { Fragment, useContext, useMemo, useState, type ReactNode, type SyntheticEvent } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle,
  ChevronDown,
  ChevronRight,
  ExternalLink,
  Eye,
  FileText,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  ListChecks,
  Mail,
  PencilLine,
  Search,
  Settings,
  Smartphone,
  Terminal,
  X,
} from "lucide-react";
import { replierOf, useChatAccess, useNamesWorkers, useRecordedWorkers, useSessionHref } from "./chat-access";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { IMAGE_VIEWER_DIALOG_CLASS, ImageViewerStage, ImageZoomToggle } from "./image-viewer-stage";
import type {
  ToolResultNode,
  EditResult,
  WriteResult,
  WebFetchToolResult,
  WebSearchToolResult,
  WebReadToolResult,
  WebResearchToolResult,
  ShellResult,
  ShellStartResult,
  ShellPollResult,
  ShellWriteResult,
  ShellCancelResult,
  ReadImageResult,
  ReadTextResult,
  GrepResult,
  FindResult,
  LsResult,
  RequestEnvVariablesResult,
  DismissUserRequestsResult,
  RemoveEnvResult,
  ShowPlanResult,
  UpdateTaskStatusResult,
  ReportPlatformBugResult,
  SendNotificationResult,
  NameSessionResult,
  UserTodosResult,
  MarkUnreadResult,
  ConfirmWorkspaceRemediationResult,
  RecheckWorkspaceResult,
  McpLookupResult,
  BrowserToolsLookupResult,
  StartSubagentResult,
  BrowserResult,
  CopyFileResult,
  CliToolResult,
} from "../../../shared/agent-tool-results";
import type { TransferProgress } from "../../../shared/artifact-transfer-progress";
import { AGENT_LABELS } from "../../../shared/agent-hosts";
import type { SwitchWorkerQueuedResult, SwitchWorkerResult } from "../../../shared/session-worker-switch";
import { isSwitchBranchResult, type SwitchBranchQueuedResult, type SwitchBranchResult } from "../../../shared/session-branch-switch";
import { shortShellRunId } from "../../../shared/shell-display";
import { SESSION_WAKE_EVENT_REASONS, type SessionWaitResult } from "../../../shared/session-wait";
import { describeRequestAnswerer, isQuestionToolResult, requestAnswerer } from "../../../shared/tool-display-data";
import { userRequestAgentDismissal } from "../../../shared/user-requests";
import { readReplyLifetimes } from "../../../shared/env-requests";
import { replyLifetimeText } from "@/app/components/EnvLifetime";
import { requestQuestions } from "./pending-requests";
import { describeMessageWorkerMove, withoutWorkerNames } from "../../../shared/message-origin";
import { isMcpToolOutput } from "../../../shared/mcp-apps";
import { remediationHeadLabel, workspaceIncidentKindProse } from "../../../shared/workspace-remediation";
import { InlineMarkdown } from "@/components/ui/inline-markdown";
import { Streamdown } from "@/components/ui/streamdown";
import { WorkerFileLinkContext, WorkerFileOriginContext } from "@/components/ui/worker-file-link-context";
import { artifactFileUrl } from "@/lib/worker-file";
import { ChatLinksContext } from "@/components/ui/chat-links-context";
import { storedImageUrl, useImageSources, useSessionMediaBase } from "./stored-images";
import { getToolInputFilePath, todosNamed, userTodosDetails } from "./tool-call-display";
import { ChatExpansionScope, useChatExpansion } from "./chat-expansion-state";
import { CappedPreview } from "./capped-preview";
import { TypedText } from "./user-message-content";
import { TodoDetails } from "@/app/todos/TodoDetails";
import { InvalidTool, isToolRecord, toolEntries, toolItemKey, ToolRenderBoundary } from "./invalid-tool";
import { McpToolResultView } from "./mcp-apps/tool-result";
import { WorkspaceResultView } from "./workspace-result";
import { CodeBox, DetailList, JsonBox, PartDisclosure, PartLinkButton, PartNote, RecordFields, ResultPanel, ToolDisclosureRow, useToolPart, type CodeRow } from "./tool-code-box";
import { TransferLiveCard, useStartedTransfer } from "./transfer-progress";
import {
  browserTransferDetail,
  displayText,
  formatTransferAmount,
  formatTransferBytes,
  transferFiles,
  transferResultFacts,
  isTransferProgress,
  isTransferToolName,
  validBrowserTransferResult,
  type TransferFile,
} from "./transfer-display";
import { TransferDetails, TransferFilesView, useTransferCallOf } from "./saved-file-preview";
import { computerResult, ComputerResultView } from "./computer-call";
import { browserDownloadResultView } from "./browser-download-results";
import { TextWithFileLink, ToolFileLink, toolListingRows, type ToolListing } from "./tool-file-link";
import { linksBrowserTab, tabIdField } from "./tool-tab-link";
import { isBrowserTabId } from "../../../shared/browser-tab-link";
import { PRODUCT_NAME } from "@/app/product-name";

interface ToolResultsProps {
  toolResults: ToolResultNode[];
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  /** Map from toolCallId to tool call input, for passing context to result views */
  toolInputs?: Record<string, unknown>;
  /** Map from toolCallId to tool name, for results that read their call (a transfer's files). */
  toolNames?: Record<string, string>;
}

export function ToolResults({ toolResults, projectId, branchName, sessionId, toolInputs, toolNames }: ToolResultsProps) {
  const entries = toolEntries(toolResults);
  if (entries.length === 0) return null;

  return (
    <div className="space-y-1">
      {entries.map((toolResult, index) => {
        const callId = typeof toolResult?.toolCallId === "string" ? toolResult.toolCallId : undefined;
        return (
          <ChatExpansionScope key={toolItemKey(toolResult, index, "toolCallId")} scope={toolItemKey(toolResult, index, "toolCallId")}>
            <ToolRenderBoundary kind="result" value={toolResult}>
              <ToolResultView
                toolResult={toolResult}
                projectId={projectId}
                branchName={branchName}
                sessionId={sessionId}
                toolInput={callId ? toolInputs?.[callId] : undefined}
                toolName={callId ? toolNames?.[callId] : undefined}
              />
            </ToolRenderBoundary>
          </ChatExpansionScope>
        );
      })}
    </div>
  );
}

function isWaitResult(result: SessionWaitResult): boolean {
  return ([
    "waiting",
    "resumed",
    "cancelled",
    "timer",
    "user_message",
    "user_reply",
    ...SESSION_WAKE_EVENT_REASONS,
  ] as string[]).includes(result.wake_reason)
    && typeof result.elapsed_ms === "number" && Number.isFinite(result.elapsed_ms) && result.elapsed_ms >= 0
    && (result.reason === undefined || typeof result.reason === "string");
}

function waitResultLabel(result: SessionWaitResult): string {
  switch (result.wake_reason) {
    case "waiting":
      return `Waiting · ${result.reason ?? "Scheduled check"}`;
    case "resumed":
      return "Wait completed";
    case "cancelled":
      return "Wait cancelled";
    default:
      return `Resumed after ${Math.round(result.elapsed_ms / 1000)}s · ${result.wake_reason.replaceAll("_", " ")}`;
  }
}

/** How a wait ended, with the notice that woke it: the platform's own words ("Shell run … on laptop exited"), which
 * a teammate's read names no worker in, as in the notice's own row. */
function WaitResultView({ result }: { result: SessionWaitResult }) {
  const namesWorkers = useNamesWorkers();
  const workers = useRecordedWorkers();
  const notice = typeof result.wake_notice === "string" && result.wake_notice ? result.wake_notice : null;
  return (
    <PartNote>
      <div>{waitResultLabel(result)}</div>
      {notice ? <div className="mt-0.5 whitespace-pre-wrap">{namesWorkers ? notice : withoutWorkerNames(notice, workers)}</div> : null}
    </PartNote>
  );
}

/** Why a command that waited behind another call of its step was never started, by the reason its agent read. */
function notStartedText(reason: unknown): string {
  const text = typeof reason === "string" ? reason : "";
  if (/earlier tool/i.test(text)) return "Nothing was started: an earlier call of the same step was interrupted.";
  if (/urgent input|user stopped/i.test(text)) return "Nothing was started: the chat was stopped or interrupted first.";
  return "Nothing was started.";
}

/**
 * One recorded result, complete. The result of a call that started a
 * transfer follows the transfer's live record; every other result
 * shows what it recorded.
 */
export function ToolResultView({
  toolResult,
  projectId,
  branchName,
  sessionId,
  toolInput,
  toolName,
}: {
  toolResult: ToolResultNode;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  toolInput?: unknown;
  /** The call's tool name, when the caller knows it. */
  toolName?: string;
}) {
  const callId = isToolRecord(toolResult) && typeof toolResult.toolCallId === "string" ? toolResult.toolCallId : undefined;
  const transfer = useStartedTransfer(callId, isToolRecord(toolResult) ? toolResult.result : undefined);
  if (!isToolRecord(toolResult) || typeof toolResult.toolCallId !== "string"
    || (toolResult.toolError !== undefined && typeof toolResult.toolError !== "string")) {
    return <InvalidTool kind="result" value={toolResult} />;
  }
  if (transfer && !toolResult.toolError) return <StartedTransferView transfer={transfer} recorded={toolResult} toolName={toolName} toolInput={toolInput} />;
  const errorFilePath = getToolInputFilePath(toolInput);
  // The worker a file tool's call named: its paths are that worker's, which the chat opens only when it is the
  // step's own (tool-file-link.tsx).
  const worker = isToolRecord(toolInput) ? toolInput.worker : undefined;

  // MCP tool outputs are typed by the MCP client, outside the built-in result
  // union; a tool-level error still carries the server's content.
  const output: unknown = toolResult.result;
  if (isMcpToolOutput(output)) return <McpToolResultView output={output} toolCallId={toolResult.toolCallId} {...(sessionId ? { sessionId } : {})} />;

  if (toolResult.toolError) {
    // A failed read, write or edit names its file as a link: an edit that found no text opens the file to look.
    const fileTool = toolName === "read" || toolName === "write" || toolName === "edit";
    return <ErrorDisplay error={toolResult.toolError} filePath={errorFilePath} cancellation={toolResult.cancellation} fileLink={fileTool ? { worker } : undefined} />;
  }

  if (!toolResult.result || !isToolRecord(toolResult.result as unknown)) {
    return <InvalidTool kind="result" value={toolResult} />;
  }

  if (toolResult.notStarted === true) {
    // There is no run to give the details of: a refusal's reason, else why its turn never came.
    const { error, reason } = toolResult.result as { error?: unknown; reason?: unknown };
    return typeof error === "string" && error ? <ErrorDisplay error={error} /> : <PartNote>{notStartedText(reason)}</PartNote>;
  }

  switch (toolResult.result.type) {
    case "unknown_outcome":
      return (
        <div role="status">
          <PartNote icon={<AlertTriangle />} tone="warning">
            {toolResult.result.message}
            {typeof toolResult.result.detail === "string" && toolResult.result.detail ? (
              <span className="mt-1 block text-muted-foreground">{toolResult.result.detail}</span>
            ) : null}
          </PartNote>
        </div>
      );
    case "ask_user_questions":
      // Valid question results are rendered by the separate question/answer panels.
      return isQuestionToolResult(toolResult.result) ? null : <InvalidTool kind="result" value={toolResult} />;
    case "wait":
      if (!isWaitResult(toolResult.result)) return <InvalidTool kind="result" value={toolResult} />;
      return <WaitResultView result={toolResult.result} />;
    case "switch_worker":
      return <SwitchWorkerResultView result={toolResult.result} />;
    case "switch_branch":
      return isSwitchBranchResult(toolResult.result)
        ? <SwitchBranchResultView result={toolResult.result} toolInput={toolInput} toolCallId={toolResult.toolCallId} />
        : <InvalidTool kind="result" value={toolResult} />;
    case "copy_file":
      return isCopyFileResult(toolResult.result) ? <CopyFileResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "edit":
      return <EditFileResultView result={toolResult.result} worker={worker} />;
    case "write":
      return <CreateFileResultView result={toolResult.result} worker={worker} />;
    case "web_fetch":
      return <WebFetchResultView result={toolResult.result} />;
    case "web_search":
      return <WebSearchResultView result={toolResult.result} />;
    case "web_read":
      return <WebReadResultView result={toolResult.result} />;
    case "web_research":
      return <WebResearchResultView result={toolResult.result} />;
    case "shell":
      return isPollableShellResult(toolResult.result) ? <PollableShellResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "shell_start":
    case "shell_poll":
    case "shell_write":
    case "shell_cancel":
      return isPollableShellResult(toolResult.result) ? <PollableShellResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "read":
      return toolResult.result.kind === "image" ? (
        <ReadImageResultView result={toolResult.result} projectId={projectId} branchName={branchName} sessionId={sessionId} worker={worker} />
      ) : (
        <ReadFileResultView result={toolResult.result} />
      );
    case "grep":
      return <TextToolResultView icon={Search} title="Search results" result={toolResult.result} kind="grep" worker={worker} />;
    case "find":
      return <TextToolResultView icon={Search} title="Found paths" result={toolResult.result} kind="find" worker={worker} />;
    case "ls":
      return <TextToolResultView icon={FileText} title={`Listed ${toolResult.result.path}`} result={toolResult.result} kind="ls" worker={worker} />;
    case "request_env_variables":
      return <EnvRequestResultView result={toolResult.result} toolCallId={toolResult.toolCallId} sessionId={sessionId} />;
    case "dismiss_user_requests":
      return isDismissUserRequestsResult(toolResult.result) ? <DismissUserRequestsResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "remove_env":
      return <RemoveEnvResultView result={toolResult.result} />;
    case "start_subagent":
      return <StartSubagentResultView result={toolResult.result} branchName={branchName} />;
    case "report_platform_bug":
      return <ReportPlatformBugResultView result={toolResult.result} />;
    case "send_notification":
      return <SendNotificationResultView result={toolResult.result} toolInput={toolInput} />;
    case "name_session":
      return isNameSessionResult(toolResult.result) ? <NameSessionResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "user_todos":
      return isUserTodosResult(toolResult.result) ? <UserTodosResultView result={toolResult.result} toolInput={toolInput} /> : <InvalidTool kind="result" value={toolResult} />;
    case "mark_unread":
      return <PartNote icon={<Check />}>{toolResult.result.status === "not_recorded" ? NOT_THE_SUBAGENTS : "The chat is unread for you once the turn ends"}</PartNote>;
    case "confirm_workspace_remediation":
      return <ConfirmWorkspaceRemediationResultView result={toolResult.result} />;
    case "recheck_workspace":
      return isRecheckWorkspaceResult(toolResult.result) ? <RecheckWorkspaceResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "lookup_mcp":
      return isMcpLookupResult(toolResult.result) ? <McpLookupResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "list_browser_tools":
      return isBrowserToolsLookupResult(toolResult.result) ? <BrowserToolsLookupResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "update_task_status":
      return <UpdateTaskStatusResultView result={toolResult.result} />;
    case "show_plan":
      return isShowPlanResult(toolResult.result) ? <ShowPlanResultView result={toolResult.result} /> : <InvalidTool kind="result" value={toolResult} />;
    case "workspace_status":
    case "workspace_publish":
      return <WorkspaceResultView result={toolResult.result} />;
    case "artifact_transfer":
      return <ArtifactTransferResultView result={toolResult.result} started={isTransferToolName(toolName)} />;
    case "browser":
      return <BrowserResultView result={toolResult.result} toolInput={toolInput} toolName={toolName} />;
    case "computer": {
      const computer = computerResult(toolResult.result);
      if (!computer) return <InvalidTool kind="result" value={toolResult} />;
      const { modelImage, width, height, fileSizeBytes, file } = computer;
      const image = modelImage && width && height ? (
        <ReadImageResultView
          result={{ type: "read", kind: "image", file: file ?? modelImage.path, snapshotPath: file ? `artifacts/${modelImage.path}` : "", mediaType: "image/png", fileSizeBytes: fileSizeBytes ?? 0, width, height, modelImage }}
          projectId={projectId}
          branchName={branchName}
          sessionId={sessionId}
          whole
        />
      ) : null;
      return <ComputerResultView result={computer} image={image} />;
    }
    case "cli_tool":
      return <CliToolResultView result={toolResult.result} />;
    default:
      return <InvalidTool kind="result" value={toolResult} />;
  }
}

/**
 * One of the own calls of an agent of Your agents: the
 * text it returned and the agent's own details, as the agent reported them.
 */
function CliToolResultView({ result }: { result: CliToolResult }) {
  const text = typeof result.text === "string" ? result.text : "";
  const failed = result.isError === true && typeof result.exitCode !== "number";
  const details = result.details !== undefined && result.details !== null ? result.details : undefined;
  return (
    <div className="min-w-0 space-y-1.5">
      {text ? (
        <CodeBox text={text} ansi elide="middle" expansionKey="cli-output" />
      ) : (
        <PartNote>{failed ? "Failed without output" : "No output"}</PartNote>
      )}
      <DetailList items={[
        typeof result.exitCode === "number" ? ["exit code", String(result.exitCode)] : null,
        ["ran in", (AGENT_LABELS as Record<string, string>)[result.cli] ?? String(result.cli)],
      ]} />
      {details ? (
        <PartDisclosure label="Details" expansionKey="cli-details">
          <JsonBox value={details} expansionKey="cli-details-json" />
        </PartDisclosure>
      ) : null}
    </div>
  );
}

// ============================================================================
// Subagents
// ============================================================================

/** How a child's checkout relates to the launching conversation, whose branch is `currentBranch`. */
export function subagentCheckoutDescription(result: StartSubagentResult, currentBranch?: string): string | null {
  if (!result.sourceBranch || !result.workingTree) return null;
  if (result.workingTree === "carry") return `Carries uncommitted changes from ${result.sourceBranch}`;
  if (result.workingTree === "clean") return `Clean checkout of ${result.sourceBranch}`;
  // A shared child elsewhere runs in that existing checkout, not in this one.
  if (result.crossProject || (currentBranch !== undefined && result.branchName !== currentBranch))
    return `Runs in the existing ${result.sourceBranch} checkout`;
  return `Shares this checkout on ${result.sourceBranch}`;
}

export function StartSubagentResultView({ result, branchName }: { result: StartSubagentResult; branchName?: string }) {
  const sessionHref = useSessionHref();
  // A teammate's read names no worker.
  const namesWorkers = useNamesWorkers();
  const otherProject = result.crossProject && result.projectPath ? result.projectPath : null;
  const checkout = subagentCheckoutDescription(result, branchName);
  return (
    <ToolDisclosureRow
      label="Sub-agent started"
      icon={<GitBranch aria-hidden className="size-3.5 shrink-0" />}
      summary={<span title={result.branchName}>· {result.status} · {result.branchName}</span>}
      expansionKey={`subagent-started:${result.sessionId}`}
      action={
        <Button asChild variant="ghost" size="sm" className="h-7 shrink-0 gap-1.5 px-2 text-xs">
          <a
            href={sessionHref(result.sessionId, result.sessionPath)}
            aria-label={otherProject ? `Open sub-agent in ${otherProject} on ${result.branchName}` : `Open sub-agent on ${result.branchName}`}
          >
            <ExternalLink aria-hidden className="h-3 w-3" />
            Open
          </a>
        </Button>
      }
    >
      <DetailList items={[
        ["status", result.status],
        ["project", otherProject],
        ["branch", result.branchName],
        // Persisted results are display data: only recorded text is shown. An older result
        // names a tier as its model and no effort.
        ["provider", typeof result.provider === "string" ? result.provider : undefined],
        ["model", typeof result.model === "string" ? result.model : undefined],
        ["effort", typeof result.effort === "string" ? result.effort : undefined],
        ["speed", typeof result.speed === "string" ? result.speed : undefined],
        ["Daybreak", result.daybreak === true ? "on" : undefined],
        ["worker", namesWorkers ? result.worker : undefined],
        ["checkout", checkout],
      ]} />
    </ToolDisclosureRow>
  );
}

// ============================================================================
// Transfers
// ============================================================================

/**
 * The result of the call that started a transfer, following its live
 * record: the live card while it runs, then the result. One "Transfer
 * details" disclosure holds where its files are, their hash, and the raw JSON
 * of the recorded result and the live record.
 */
function StartedTransferView({ transfer, recorded, toolName, toolInput }: { transfer: TransferProgress; recorded: ToolResultNode; toolName?: string; toolInput?: unknown }) {
  // A teammate's read names no worker: no transfer's source or destination.
  const namesWorkers = useNamesWorkers();
  const result = transfer.state === "completed" ? transfer.result : undefined;
  const name = toolName ?? (isToolRecord(result) && result.type === "copy_file" ? "copy_file" : isToolRecord(result) && result.type === "browser" && typeof result.action === "string" ? `browser_${result.action}` : undefined);
  const files = name ? transferFiles(result, { name, input: toolInput }) : [];
  const copy = isToolRecord(result) && result.type === "copy_file" && isCopyFileResult(result as CopyFileResult) ? (result as CopyFileResult) : undefined;
  const details = (
    <TransferDetails
      files={files}
      facts={[
        ...(files.length ? [] : resultDetailFacts(result)),
        copy ? ["sha256", copy.sha256] : null,
        namesWorkers ? ["from → to", `${transfer.source} → ${transfer.destination}`] : null,
        ["operation", transfer.operationId],
      ]}
      value={{ recorded, transfer }}
    />
  );
  if (transfer.state === "running") {
    return (
      <div className="min-w-0 space-y-1.5">
        <TransferLiveCard transfer={transfer} />
        {details}
      </div>
    );
  }
  if (transfer.state === "failed" || transfer.state === "cancelled") {
    return (
      <div className="min-w-0 space-y-1.5">
        <PartNote icon={<AlertCircle />}>
          {transfer.state === "failed" ? "Transfer failed" : "Transfer cancelled"} after {formatTransferAmount(transfer.acknowledged, transfer.total)}
        </PartNote>
        {transfer.error ? <CodeBox text={transfer.error} expansionKey="transfer-error" /> : null}
        <DetailList items={[["file", transfer.filename], ["from", namesWorkers ? transfer.source : undefined], ["to", namesWorkers ? transfer.destination : undefined]]} />
        {details}
      </div>
    );
  }
  return (
    <div className="min-w-0 space-y-1.5">
      {copy ? (
        <CopyFileResultView result={copy} details={false} />
      ) : name && validBrowserTransferResult(result) ? (
        <TransferFactsView name={name} input={toolInput} result={result} files={files} />
      ) : (
        <PartNote icon={<CheckCircle />} tone="addition">
          Transfer completed: {transfer.filename} ({formatTransferAmount(transfer.acknowledged, transfer.total)}){namesWorkers ? ` → ${transfer.destination}` : ""}
        </PartNote>
      )}
      {details}
    </div>
  );
}

/** Where a finished transfer's result says its file is, and its hash, when it names no file the chat can open. */
function resultDetailFacts(result: unknown): Array<[string, string | undefined]> {
  const data = isToolRecord(result) ? result : {};
  return [
    ["path", displayText(data.path)],
    ["sha256", typeof data.sha256 === "string" && /^[a-f0-9]{64}$/i.test(data.sha256) ? data.sha256 : undefined],
  ];
}

/** A replay says it shows what the transfer recorded; the receipt itself, written for the agent, is in "Transfer details". */
const REPLAY_NOTE = "As the transfer recorded it when it finished: the file may have changed since.";

/**
 * A finished transfer's files: each with Preview (or Download), saved into
 * this chat's files or sent to the browser, else their names and size. Where
 * they are and their hash are in "Transfer details" (`TransferDetails`).
 */
function TransferFactsView({ name, input, result, files }: { name: string; input?: unknown; result: unknown; files: TransferFile[] }) {
  // A teammate's read names no worker: no destination.
  const namesWorkers = useNamesWorkers();
  const data = isToolRecord(result) ? result : {};
  const replay = typeof data.receipt === "string" && !!data.receipt;
  if (files.length) return <TransferFilesView files={files} kind={name === "browser_upload_files" ? "uploaded" : "saved"} replay={replay} />;
  const facts = transferResultFacts(name, input, result);
  const entries = (Array.isArray(data.artifacts) ? data.artifacts : Array.isArray(data.files) ? data.files : []).filter(isToolRecord);
  const exported = name === "browser_export_page" && isToolRecord(input) && typeof input.format === "string" ? `${input.format} export` : undefined;
  return (
    <div className="min-w-0 space-y-1.5">
      <PartNote icon={<CheckCircle />} tone="addition">
        {facts?.names.length ? <span className="font-mono text-[11.5px]">{facts.names.join(", ")}</span> : exported ?? "Transfer completed"}
      </PartNote>
      <DetailList
        items={[
          ...(entries.length > 1
            ? entries.map((entry, index): [string, string | undefined] => [
                displayText(entry.filename) ?? `file ${index + 1}`,
                typeof entry.size === "number" ? formatTransferBytes(entry.size) : undefined,
              ])
            : [facts?.size !== undefined ? (["size", formatTransferBytes(facts.size)] as [string, string]) : null]),
          ["destination", namesWorkers ? facts?.destination : undefined],
        ]}
      />
      {replay ? <PartNote>{REPLAY_NOTE}</PartNote> : null}
    </div>
  );
}

/**
 * A recorded transfer status (what a poll or a cancel returned, or the
 * start of a transfer the live list no longer holds): never the live
 * record, so it still reads as it did when it was recorded. `started`: the
 * result of the call that started it, which returned while it ran on. Its
 * operation, the message to the agent and the raw record are in "Transfer
 * details".
 */
export function ArtifactTransferResultView({ result, started = false }: { result: unknown; started?: boolean }) {
  // A teammate's read names no worker: no source or destination.
  const namesWorkers = useNamesWorkers();
  if (!isTransferProgress(result)) return <InvalidTool kind="result" value={result} />;
  const extra = result as Record<string, unknown>;
  const message = typeof extra.message === "string" ? extra.message : undefined;
  const receipt = typeof extra.receipt === "string" ? extra.receipt : undefined;
  const state = result.state === "running" && result.cancelRequested ? "running, cancellation requested" : result.state;
  const preparing = result.filename.startsWith("Preparing ");
  return (
    <div className="min-w-0 space-y-1.5">
      <PartNote>
        {started && result.state === "running" ? (
          preparing ? (
            "Continued in the background"
          ) : (
            <>
              <span className="font-mono text-[11.5px]">{result.filename}</span> continued in the background after {formatTransferAmount(result.acknowledged, result.total)}
            </>
          )
        ) : (
          <>
            <span className="font-mono text-[11.5px]">{result.filename}</span> · {state}, {formatTransferAmount(result.acknowledged, result.total)}
          </>
        )}
      </PartNote>
      {result.error ? <CodeBox text={result.error} expansionKey="transfer-error" /> : null}
      {namesWorkers ? <DetailList items={[["from", result.source], ["to", result.destination]]} /> : null}
      {receipt ? <PartNote>{REPLAY_NOTE}</PartNote> : null}
      <TransferDetails
        facts={[
          ["direction", result.direction],
          ["recorded", result.updatedAt],
          ["operation", result.operationId],
          ["message to the agent", message],
        ]}
        value={result}
      />
    </div>
  );
}

const TRANSFER_BROWSER_ACTIONS = ["get_download", "upload_files", "export_page"];

/**
 * A browser tool's result: its error, then its complete fields, those of the
 * tab it reports first (an opened or navigated tab), with the tab's ID a link
 * to the tab (tool-tab-link.tsx). A transfer
 * names its files (with Preview), then "Transfer details"; the download
 * tools' and events' results have views of their own. A poll's (`toolName`
 * transfer_poll) is the polled transfer's result: an upload's files are in the
 * call that started it.
 */
export function BrowserResultView({ result, toolInput, toolName }: { result: BrowserResult; toolInput?: unknown; toolName?: string }) {
  const polled = useTransferCallOf(toolName === "transfer_poll" && isToolRecord(toolInput) ? toolInput.operationId : undefined).call;
  // A teammate's read names no worker.
  const namesWorkers = useNamesWorkers();
  if (typeof result.action !== "string") return <InvalidTool kind="result" value={result} />;
  const own = browserDownloadResultView(result, toolInput);
  if (own) return own;
  const transferAction = TRANSFER_BROWSER_ACTIONS.includes(result.action);
  if (transferAction && !validBrowserTransferResult(result)) return <InvalidTool kind="result" value={result} />;
  const error = typeof result.error === "string" ? result.error : undefined;
  const name = `browser_${result.action}`;
  const poll = toolName === "transfer_poll";
  // A poll's input names the operation, not the files: the started call's input does.
  const callInput = poll ? polled?.input : toolInput;
  const files = transferAction && !error ? transferFiles(result, poll ? polled : { name, input: toolInput }) : [];
  const detail = transferAction ? browserTransferDetail(name, callInput, result, { namesWorkers }) : undefined;
  const summary = `Browser ${result.action.replaceAll("_", " ")}${detail ? ` · ${detail}` : ""}`;
  // The tab the result reports (an opened tab, a navigated one): its fields first, its ID a link to the tab
  // (tool-tab-link.tsx), unless the call closed it.
  const tab = isToolRecord(result.tab) && isBrowserTabId(result.tab.tabId) ? result.tab : undefined;
  const tabLink = linksBrowserTab(name, result) ? tabIdField : undefined;
  return (
    <ResultPanel icon={Globe} summary={summary}>
      {error ? <CodeBox text={error} expansionKey="browser-error" /> : null}
      {transferAction ? (
        <>
          {!error ? <TransferFactsView name={name} input={callInput} result={result} files={files} /> : null}
          <TransferDetails files={files} facts={files.length ? [] : resultDetailFacts(result)} value={result} />
        </>
      ) : (
        <>
          {tab ? <RecordFields value={{ tabId: tab.tabId, title: tab.title, url: tab.url, ...tab }} renderValue={tabLink} expansionKey="browser-tab" /> : null}
          <RecordFields
            value={result}
            omit={["type", "action", ...(error ? ["error"] : []), ...(tab ? ["tab"] : []), ...(tab && result.tabId === tab.tabId ? ["tabId"] : [])]}
            renderValue={tabLink}
            expansionKey="browser"
          />
        </>
      )}
    </ResultPanel>
  );
}

// ============================================================================
// Workspace remediation
// ============================================================================

export function confirmRemediationLabel(kind: ConfirmWorkspaceRemediationResult["kind"]): string {
  // The card names the kind of incident the confirmation closed.
  if (kind === "sync_conflict") return "Workspace conflict resolved";
  if (kind === "unsafe_content") return "Unsafe files resolved";
  if (kind === "large_diff") return "Large diff confirmed";
  return "Workspace remediation confirmed";
}

const countOf = (value: unknown) => (typeof value === "number" && Number.isFinite(value) && value >= 0 ? value : undefined);

/** Whom a confirmation resumed and told, as one line; none on results
 * before it. */
function remediationRecipients(resumed: unknown, told: unknown): string | undefined {
  const resumedCount = countOf(resumed);
  if (resumedCount === undefined || !isToolRecord(told)) return undefined;
  const sessions = countOf(told.sessions) ?? 0, deferred = countOf(told.deferred) ?? 0;
  const notTold = Array.isArray(told.notTold) ? told.notTold.filter(isToolRecord) : [];
  const stopped = notTold.filter((entry) => entry.reason === "stopped").length, deleted = notTold.length - stopped;
  const plural = (n: number, noun: string) => `${n} ${noun}${n === 1 ? "" : "s"}`;
  return [
    resumedCount ? `${plural(resumedCount, "paused agent")} resumed silently` : "No paused agent to resume",
    sessions || deferred || notTold.length ? `${plural(sessions, "agent")} told` : "nobody told",
    deferred ? `${deferred} told once ${deferred === 1 ? "it can" : "they can"} take input` : "",
    stopped ? `${stopped} not told (stopped)` : "",
    deleted ? `${deleted} not told (deleted)` : "",
  ].filter(Boolean).join("; ");
}

/** What r5d verified after a confirmation, as one line; none on results without it. */
function remediationVerified(verified: unknown): string | undefined {
  if (!isToolRecord(verified)) return undefined;
  const parts: string[] = [];
  if (typeof verified.clean === "boolean")
    parts.push(verified.clean ? `${PRODUCT_NAME}'s check after the publication found nothing it refuses` : `${PRODUCT_NAME}'s check after the publication still found paths it refuses`);
  const published = isToolRecord(verified.published) ? countOf(verified.published.total) : undefined;
  if (published !== undefined) parts.push(published ? `it published ${published} changed file${published === 1 ? "" : "s"} from the worker` : "it published no changed file from the worker");
  const ignoreFiles = countOf(verified.ignoreFiles);
  if (ignoreFiles) parts.push(`${ignoreFiles} ignore file${ignoreFiles === 1 ? "" : "s"} changed`);
  return parts.length ? parts.join("; ") : undefined;
}

function ConfirmWorkspaceRemediationResultView({ result }: { result: ConfirmWorkspaceRemediationResult }) {
  // The confirmation publishes the remediated tree; the refused size on the
  // incident row is the limit sentinel of the publication it replaced, never a
  // measure of what was published.
  const recipients = remediationRecipients(result.resumed, result.told);
  const verified = remediationVerified(result.verified);
  const notes = Array.isArray(result.notes) ? result.notes.filter((note): note is string => typeof note === "string" && !!note) : [];
  return (
    <div className="flex items-start gap-2 text-sm">
      <CheckCircle className="mt-0.5 h-4 w-4 shrink-0 text-orange-600 dark:text-orange-400" />
      <div className="min-w-0 space-y-1">
        <p className="font-medium text-foreground">{confirmRemediationLabel(result.kind)}</p>
        <p className="text-muted-foreground">{result.reason}</p>
        <p className="text-xs text-muted-foreground">
          {result.changed ? "Published" : "Unchanged at"} <span className="font-mono">{remediationHeadLabel(result.commitHash)}</span>
        </p>
        {verified ? <p className="text-xs text-muted-foreground">{verified}</p> : null}
        {recipients ? <p className="text-xs text-muted-foreground">{recipients}</p> : null}
        {notes.map((note, index) => (
          <p key={index} className="text-xs text-muted-foreground">{note}</p>
        ))}
      </div>
    </div>
  );
}

/** A recorded recheck_workspace result; persisted results are untrusted. */
function isRecheckWorkspaceResult(value: unknown): value is RecheckWorkspaceResult {
  if (!isToolRecord(value) || !isToolRecord(value.incident)) return false;
  const incident = value.incident;
  return typeof incident.id === "string" && typeof incident.kind === "string" && typeof incident.worker === "string"
    && (incident.error === null || typeof incident.error === "string")
    && Array.isArray(incident.evidence) && incident.evidence.every((line) => typeof line === "string")
    && (value.check === null || isToolRecord(value.check))
    && (value.sessions === undefined || isToolRecord(value.sessions))
    && (value.summary === undefined || typeof value.summary === "string")
    && (value.unavailable === undefined || typeof value.unavailable === "string")
    && (value.publishable === undefined || typeof value.publishable === "boolean")
    && (value.capacity === undefined || isToolRecord(value.capacity));
}

/** Storage's room in a recheck of a capacity incident, one line each:
 * its verdict, the account's limits, what the workspace holds and would hold.
 * Read defensively: persisted results are untrusted. */
function recheckCapacityLines(capacity: unknown): string[] {
  if (!isToolRecord(capacity)) return [];
  const whole = (value: unknown) => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null);
  const bytes = (value: number) => {
    const units = ["bytes", "KiB", "MiB", "GiB", "TiB"];
    let amount = value, unit = 0;
    while (amount >= 1024 && unit < units.length - 1) {
      amount /= 1024;
      unit++;
    }
    return unit ? `${Number.isInteger(amount) ? amount : amount.toFixed(1)} ${units[unit]}` : `${value.toLocaleString("en-US")} bytes`;
  };
  const totals = (label: string, value: unknown) => {
    if (!isToolRecord(value)) return [];
    const files = whole(value.files), size = whole(value.bytes);
    return files === null || size === null ? [] : [`${label}: ${files.toLocaleString("en-US")} files, ${bytes(size)}`];
  };
  return [
    ...(typeof capacity.verdict === "string" ? [capacity.verdict] : []),
    ...(isToolRecord(capacity.refused) && typeof capacity.refused.reason === "string" ? [`Storage refused: ${capacity.refused.reason}`] : []),
    ...totals("Account's limits now", capacity.limits),
    ...totals("Workspace now", capacity.workspace),
    ...totals("With this publication", capacity.publication),
  ];
}

/** The paused and held sessions of a recheck, one line each; malformed
 * entries are skipped (persisted results are untrusted). */
function recheckWaitingLines(sessions: unknown): string[] {
  if (!isToolRecord(sessions)) return [];
  const lines = (list: unknown, state: string) =>
    (Array.isArray(list) ? list : []).flatMap((entry) =>
      isToolRecord(entry) && typeof entry.id === "string"
        ? [`${state}  ${entry.id}${typeof entry.name === "string" && entry.name ? `  ${entry.name}` : ""}  (${typeof entry.checkout === "string" ? entry.checkout : "workspace"})`]
        : []);
  return [...lines(sessions.paused, "paused"), ...lines(sessions.held, "held  ")];
}

/** `recheck_workspace`: what the publisher would refuse now on the
 * remediation's worker, next to the evidence the incident recorded, and the
 * sessions that wait for the remediation. */
function RecheckWorkspaceResultView({ result }: { result: RecheckWorkspaceResult }) {
  const { incident } = result;
  // A teammate's read names no worker.
  const namesWorkers = useNamesWorkers();
  const verdict = result.unavailable ?? result.summary ?? "";
  // A check that ran but cannot tell storage's answer without trying it leaves `publishable` out.
  const unknown = !result.unavailable && result.publishable === undefined && result.capacity !== undefined;
  const tone = result.unavailable || unknown ? "warning" : result.publishable ? "addition" : "failure";
  const summary = result.unavailable ? "Workspace check unavailable" : unknown ? "Storage's answer unknown" : result.publishable ? "Workspace publishable" : "Workspace still refused";
  const waiting = recheckWaitingLines(result.sessions);
  const capacity = recheckCapacityLines(result.capacity);
  return (
    <ResultPanel icon={ListChecks} summary={`${summary} · incident ${incident.id.slice(0, 8)}`} tone={tone === "failure" ? "failure" : undefined}>
      {verdict ? (
        <PartNote icon={result.publishable && !result.unavailable ? <CheckCircle /> : <AlertTriangle />} tone={tone}>
          {verdict}
        </PartNote>
      ) : null}
      <DetailList
        className="mt-0"
        items={[
          ["Incident", incident.id],
          ["Kind", workspaceIncidentKindProse(incident.kind)],
          ["Worker", namesWorkers ? incident.worker : undefined],
          incident.error ? ["Refused with", incident.error] : null,
        ]}
      />
      {incident.evidence.length ? <CodeBox label="Recorded at the refusal" text={incident.evidence.join("\n")} expansionKey="recheck-evidence" /> : null}
      {capacity.length ? <CodeBox label="Storage's room" text={capacity.join("\n")} expansionKey="recheck-capacity" /> : null}
      {waiting.length ? <CodeBox label="Chats waiting for the remediation" text={waiting.join("\n")} expansionKey="recheck-sessions" /> : null}
      {result.check ? (
        <PartDisclosure label="What the check found" expansionKey="recheck-check">
          <JsonBox value={result.check} expansionKey="recheck-check-json" />
        </PartDisclosure>
      ) : null}
    </ResultPanel>
  );
}

/** Whether a persisted `lookup_mcp` result has the shape the chat
 * reads: the servers with their status and tools. Persisted results are
 * untrusted display data, so any other shape is an invalid result. */
function isMcpLookupResult(value: unknown): value is McpLookupResult {
  if (!isToolRecord(value) || value.type !== "lookup_mcp" || !Array.isArray(value.servers)) return false;
  if (value.note !== undefined && typeof value.note !== "string") return false;
  const named = (entry: unknown) => isToolRecord(entry) && typeof entry.server === "string" && typeof entry.name === "string";
  return value.servers.every(
    (server) => named(server) && isToolRecord(server) && typeof server.status === "string" && Array.isArray(server.tools)
      && server.tools.every((tool) => isToolRecord(tool) && typeof tool.tool === "string" && (tool.title === undefined || typeof tool.title === "string")),
  );
}

/** `lookup_mcp`: what the agent looked up, by server. The servers'
 * text is third-party; the complete result, schemas included, is below. */
function McpLookupResultView({ result }: { result: McpLookupResult }) {
  const count = result.servers.reduce((sum, server) => sum + server.tools.length, 0);
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  return (
    <ResultPanel icon={Layers} summary={`${plural(result.servers.length, "MCP server")}, ${plural(count, "tool")}`}>
      {result.note ? <PartNote>{result.note}</PartNote> : null}
      <DetailList
        className="mt-0"
        items={result.servers.map((server): [string, string] => [
          `${server.name} (${server.server})`,
          [server.status, server.tools.map((tool) => tool.tool).join(", ")].filter(Boolean).join(" · "),
        ])}
      />
      <PartDisclosure label="Complete result" expansionKey="mcp-lookup-result">
        <JsonBox value={result} expansionKey="mcp-lookup-result-json" />
      </PartDisclosure>
    </ResultPanel>
  );
}

/** Whether a persisted `list_browser_tools` result has the shape the chat
 * reads: the tools by name, and the account's browsers. Persisted results
 * are untrusted display data, so any other shape is an invalid result. */
function isBrowserToolsLookupResult(value: unknown): value is BrowserToolsLookupResult {
  if (!isToolRecord(value) || value.type !== "list_browser_tools" || !Array.isArray(value.tools)) return false;
  if (value.note !== undefined && typeof value.note !== "string") return false;
  if (value.browsers !== undefined && !(Array.isArray(value.browsers) && value.browsers.every((browser) => isToolRecord(browser) && typeof browser.label === "string" && typeof browser.connected === "boolean")))
    return false;
  return value.tools.every((tool) => isToolRecord(tool) && typeof tool.tool === "string" && (tool.description === undefined || typeof tool.description === "string"));
}

/** `list_browser_tools`: the browser tools the agent looked up, and the
 * account's browsers; the complete result, schemas included, is below. */
function BrowserToolsLookupResultView({ result }: { result: BrowserToolsLookupResult }) {
  const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? "" : "s"}`;
  const described = result.tools.filter((tool) => tool.inputSchema !== undefined).length;
  return (
    <ResultPanel icon={Layers} summary={`${plural(result.tools.length, "browser tool")}${described ? `, ${described} with input schema` : ""}`}>
      {result.note ? <PartNote>{result.note}</PartNote> : null}
      <DetailList
        className="mt-0"
        items={[
          ["Tools", result.tools.map((tool) => tool.tool).join(", ")],
          result.browsers?.length ? ["Browsers", result.browsers.map((browser) => `${browser.label} (${browser.connected ? "connected" : "not connected"})`).join(", ")] : null,
          result.notFound?.length ? ["Not browser tools", result.notFound.join(", ")] : null,
        ]}
      />
      <PartDisclosure label="Complete result" expansionKey="browser-tools-lookup-result">
        <JsonBox value={result} expansionKey="browser-tools-lookup-result-json" />
      </PartDisclosure>
    </ResultPanel>
  );
}

function formatFileSize(fileSizeBytes: number): string {
  if (fileSizeBytes < 1024) {
    return `${fileSizeBytes} B`;
  }

  const kib = fileSizeBytes / 1024;
  if (kib < 10) {
    return `${kib.toFixed(1)} KiB`;
  }

  return `${Math.round(kib)} KiB`;
}

function encodeUrlPath(pathValue: string): string {
  return pathValue
    .split("/")
    .filter((segment) => segment.length > 0)
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

// ============================================================================
// ErrorDisplay
// ============================================================================

/** The first line of a tool error, or the message of an error stored as JSON:
 * the card title states what went wrong instead of hiding it. */
export function toolErrorSummary(error: string): string {
  let text = error.trim();
  if (text.startsWith("{")) {
    try {
      const parsed = JSON.parse(text) as { message?: unknown; error?: unknown };
      const message = typeof parsed.message === "string" ? parsed.message : typeof parsed.error === "string" ? parsed.error : "";
      if (message.trim()) text = message.trim();
    } catch {
      // Not JSON after all; show it as written.
    }
  }
  return text.split("\n").find((line) => line.trim())?.trim() ?? "Tool failed";
}

function ErrorDisplay({
  error,
  filePath,
  cancellation,
  fileLink,
}: {
  error: string;
  filePath?: string;
  cancellation?: ToolResultNode["cancellation"];
  /** The file is a link to it (a file tool's), on the worker its call named. */
  fileLink?: { worker: unknown };
}) {
  const fileName = filePath?.split("/").pop() || filePath;
  const summary = toolErrorSummary(error);
  const cancelled = isToolRecord(cancellation) && typeof cancellation.message === "string";
  return (
    <ResultPanel icon={AlertCircle} summary={fileName ? `${fileName}: ${summary}` : summary}>
      {cancelled ? <PartNote>{cancellation.message}</PartNote> : null}
      <CodeBox text={error} expansionKey="error" />
      {fileName && filePath ? <DetailList items={[["file", fileLink ? <ToolFileLink path={filePath} worker={fileLink.worker} /> : filePath]]} /> : null}
    </ResultPanel>
  );
}

// ============================================================================
// File tools
// ============================================================================

/**
 * A listing's, a find's or a search's result: its lines in a code box, each file they name a link to it (the files a
 * find or an ls lists, a search's match at its line; tool-file-link.tsx), its directories and notes text.
 */
function TextToolResultView({
  icon,
  title,
  result,
  kind,
  worker,
}: {
  icon: LucideIcon;
  title: string;
  result: GrepResult | FindResult | LsResult;
  kind: ToolListing["kind"];
  /** The worker the call named; its files open only when it is the step's own. */
  worker?: unknown;
}) {
  const count = "matchCount" in result ? result.matchCount : result.count;
  const summary = `${count} ${"matchCount" in result ? (count === 1 ? "match" : "matches") : count === 1 ? "item" : "items"}`;
  const content = typeof result.content === "string" ? result.content : "";
  // An ls lists the entries of the directory its result names, as the tool named it.
  const directory = "path" in result && typeof result.path === "string" && result.path ? result.path : undefined;
  const rows = useMemo(() => {
    const listing: ToolListing | null = kind !== "ls" ? { kind } : directory !== undefined ? { kind, directory } : null;
    return listing ? toolListingRows(content, listing, worker) : undefined;
  }, [content, kind, directory, worker]);
  return (
    <ResultPanel icon={icon} summary={`${title} (${summary})`}>
      {content.trim() ? <CodeBox text={content} rows={rows} expansionKey="content" /> : <PartNote>No {"matchCount" in result ? "matches" : "items"}</PartNote>}
      {result.truncated ? <PartNote>The tool shortened this list.</PartNote> : null}
    </ResultPanel>
  );
}

function EditFileResultView({ result, worker }: { result: EditResult; worker?: unknown }) {
  const edits = typeof result.edits === "number" ? result.edits : undefined;
  return (
    <PartNote icon={<CheckCircle />} tone="addition">
      Applied {edits === undefined ? "changes" : `${edits} edit${edits === 1 ? "" : "s"}`} to{" "}
      <span className="font-mono text-[11.5px]">
        <ToolFileLink path={result.file} worker={worker} />
      </span>
    </PartNote>
  );
}

function CreateFileResultView({ result, worker }: { result: WriteResult; worker?: unknown }) {
  return (
    <PartNote icon={<CheckCircle />} tone="addition">
      Wrote{" "}
      <span className="font-mono text-[11.5px]">
        <ToolFileLink path={result.file} worker={worker} />
      </span>
    </PartNote>
  );
}

function ReadImageResultView({
  result,
  projectId,
  branchName,
  sessionId,
  worker,
  whole = false,
}: {
  result: ReadImageResult;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
  /** The worker the call named: its file opens only when it is the step's own. */
  worker?: unknown;
  /** Shows the whole image in its own proportions, and its file by its name, as for a computer's screen: its edges
   * matter, and the platform named its file. */
  whole?: boolean;
}) {
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  // Artifact images are read from the worker the message's tools ran on.
  const origin = useContext(WorkerFileOriginContext);
  const fileName = result.file.split("/").pop() || result.file;
  const fileSizeLabel = formatFileSize(result.fileSizeBytes);
  // The copy the server stored for the model: every reader sees it, whatever
  // happened to the worker file since.
  const storedUrl = storedImageUrl(useSessionMediaBase(), sessionId, result.modelImage?.sha256);
  // A team member reads no files from the owner's workers; the owner
  // falls back to the file, e.g. for results from before images were stored.
  const readOnly = useChatAccess().readOnly;
  const workerUrl = readOnly
    ? null
    : sessionId && result.snapshotPath.startsWith("artifacts/")
      ? artifactFileUrl(sessionId, result.snapshotPath.slice("artifacts/".length), { node: origin?.nodeId })
      : sessionId && !projectId && result.snapshotPath.startsWith("viewed-images/")
        ? artifactFileUrl(sessionId, result.snapshotPath, { node: origin?.nodeId })
        : projectId && branchName && sessionId
          ? `/preview-api/${encodeURIComponent(projectId)}/${encodeURIComponent(branchName)}/viewed-images/${encodeURIComponent(sessionId)}/${encodeUrlPath(result.snapshotPath)}`
          : null;
  const image = useImageSources([storedUrl, workerUrl]);
  const imageUrl = image.src;
  const canPreview = !!imageUrl;
  // The stored copy is fitted within the model's limits: a larger original stays on the worker.
  const [zoomed, setZoomed] = useState(false);
  const [shown, setShown] = useState<{ src: string; width: number; height: number } | null>(null);
  const shownSize = shown && shown.src === imageUrl ? shown : null;
  const downscaled = !!storedUrl && imageUrl === storedUrl && !!shownSize && (shownSize.width < result.width || shownSize.height < result.height);
  const onLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
    if (imageUrl && width && height) setShown({ src: imageUrl, width, height });
  };
  // A deleted, replaced or offline file: say where it was looked for. A teammate sees the images the model saw and the
  // files messages link, attach and save, never a file the agent only read.
  const unavailable = readOnly && !storedUrl
    ? "Not shared: the agent only read this file"
    : !readOnly && workerUrl && image.exhausted && origin ? `Preview unavailable on ${origin.worker.label}` : "Preview unavailable";

  return (
    <>
      <div className="w-full max-w-sm min-w-0 space-y-1.5">
        <button
          type="button"
          onClick={() => canPreview && setIsDialogOpen(true)}
          className={cn("block w-full overflow-hidden rounded-lg border border-border text-left", canPreview && "cursor-zoom-in")}
          disabled={!canPreview}
          aria-label={canPreview ? `Open ${fileName}` : unavailable}
        >
          <div className={cn("relative overflow-hidden bg-muted/45", !whole && "aspect-[4/3]")} style={whole ? { aspectRatio: `${result.width} / ${result.height}` } : undefined}>
            {imageUrl ? (
              <img src={imageUrl} alt={fileName} className="h-full w-full object-cover" loading="lazy" onLoad={onLoad} onError={() => image.failed(imageUrl)} />
            ) : (
              <div className="flex h-full items-center justify-center gap-2 px-4 text-center text-sm text-muted-foreground">
                <ImageIcon className="h-4 w-4 shrink-0" />
                <span>{unavailable}</span>
              </div>
            )}
          </div>
        </button>
        <div className="flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-muted-foreground">
          <span className="min-w-0 truncate font-mono text-[11.5px] text-slate-700 dark:text-slate-200" title={result.file}>
            <ToolFileLink path={result.file} worker={worker}>{whole ? fileName : undefined}</ToolFileLink>
          </span>
          <span>{result.mediaType.replace("image/", "").toUpperCase()}</span>
          {Number.isFinite(result.width) && Number.isFinite(result.height) ? (
            <span className="tabular-nums">
              {result.width} × {result.height}
            </span>
          ) : null}
          <span className="tabular-nums">{fileSizeLabel}</span>
        </div>
        {typeof result.note === "string" && result.note ? <PartNote>{result.note}</PartNote> : null}
      </div>
      <Dialog
        open={isDialogOpen}
        onOpenChange={(open) => {
          setIsDialogOpen(open);
          if (!open) setZoomed(false);
        }}
      >
        <DialogContent showCloseButton={false} className={IMAGE_VIEWER_DIALOG_CLASS}>
          <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
            <Eye className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium" title={result.file}>
              {fileName}
            </DialogTitle>
            <DialogDescription className="sr-only">Preview of {result.file}</DialogDescription>
            <div className="flex shrink-0 items-center gap-0.5">
              {imageUrl ? <ImageZoomToggle zoomed={zoomed} onToggle={() => setZoomed((value) => !value)} /> : null}
              {downscaled && workerUrl ? (
                <Button asChild variant="ghost" size="sm" className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground">
                  <a href={workerUrl} target="_blank" rel="noopener noreferrer" title="Open original image in new tab">
                    <span className="hidden sm:inline">Original</span>
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </Button>
              ) : imageUrl ? (
                <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
                  <a href={imageUrl} target="_blank" rel="noopener noreferrer" aria-label="Open image in new tab" title="Open in new tab">
                    <ExternalLink className="size-3.5" aria-hidden="true" />
                  </a>
                </Button>
              ) : null}
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground" aria-label="Close preview">
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </DialogClose>
            </div>
          </div>
          {imageUrl ? (
            <ImageViewerStage
              src={imageUrl}
              alt={fileName}
              zoomed={zoomed}
              onToggleZoom={() => setZoomed((value) => !value)}
              onLoad={onLoad}
              onError={() => image.failed(imageUrl)}
            />
          ) : (
            <div className="flex min-h-0 flex-1 items-center justify-center bg-muted/35 p-6 text-sm text-muted-foreground dark:bg-zinc-950/60">
              {unavailable}
            </div>
          )}
          <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-t border-border bg-background px-4 py-2 text-xs text-muted-foreground">
            <span className="min-w-0 truncate font-mono" title={result.file}>
              {result.file}
            </span>
            {Number.isFinite(result.width) && Number.isFinite(result.height) ? (
              <span className="tabular-nums">
                {result.width} × {result.height}
              </span>
            ) : null}
            <span>{result.mediaType.replace("image/", "").toUpperCase()}</span>
            <span className="tabular-nums">{fileSizeLabel}</span>
            {downscaled ? (
              <span className="tabular-nums">Shown as the model received it: {shownSize!.width} × {shownSize!.height}</span>
            ) : null}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}

/** A text read's lines with their numbers in the gutter (the content is `  12→text` per line). */
function numberedRows(content: string): CodeRow[] {
  const lines = content.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => {
    const match = /^\s*(\d+)\u2192(.*)$/.exec(line);
    return match ? { gutter: match[1]!, content: match[2]! } : { content: line };
  });
}

function ReadFileResultView({ result }: { result: ReadTextResult }) {
  const content = typeof result.content === "string" ? result.content : "";
  const rows = useMemo(() => numberedRows(content), [content]);
  const partial = result.startLine > 1 || result.endLine < result.totalLines;
  const lineCount = Math.max(0, result.endLine - result.startLine + 1);
  return (
    <ResultPanel icon={FileText} summary={`Read file ${result.file.split("/").pop() || result.file} (${lineCount} line${lineCount === 1 ? "" : "s"})`}>
      {content ? <CodeBox rows={rows} expansionKey="file" /> : <PartNote>Empty file</PartNote>}
      {partial || result.truncated ? (
        <PartNote>
          Lines {result.startLine}–{result.endLine} of {result.totalLines.toLocaleString("en-US")}
          {result.truncated ? ", shortened by the tool" : ""}
        </PartNote>
      ) : null}
      {typeof result.continuation === "string" && result.continuation ? <DetailList items={[["continue with", result.continuation]]} /> : null}
    </ResultPanel>
  );
}

// ============================================================================
// Web tools
// ============================================================================

function WebFetchResultView({ result }: { result: WebFetchToolResult }) {
  if (!result.statusCode) {
    return <PartNote icon={<Globe />}>Fetched</PartNote>;
  }
  return (
    <ResultPanel icon={Globe} summary={`Fetched · HTTP ${result.statusCode}${result.contentType ? ` · ${result.contentType}` : ""}`}>
      <DetailList
        className="mt-0"
        items={[
          ["status", String(result.statusCode)],
          ["content type", result.contentType],
        ]}
      />
      {result.body ? <CodeBox text={result.body} expansionKey="body" /> : <PartNote>No body</PartNote>}
    </ResultPanel>
  );
}

function WebSearchResultView({ result }: { result: WebSearchToolResult }) {
  const count = result.results.length;
  const summary = count === 0 ? "No web results" : `Found ${count} web result${count === 1 ? "" : "s"}`;
  if (count === 0) {
    return (
      <PartNote icon={<Search />}>
        {summary} for “{result.query}”
      </PartNote>
    );
  }
  return (
    <ResultPanel icon={Search} summary={`${summary} for “${result.query}”`}>
      <ol className="space-y-3">
        {result.results.map((item, index) => (
          <li key={`${item.url}-${index}`} className="min-w-0 text-[13px] leading-5">
            <a
              href={item.url}
              target="_blank"
              rel="noreferrer noopener"
              className="font-medium text-foreground underline decoration-border underline-offset-2 hover:decoration-foreground"
            >
              {item.title || item.url}
            </a>
            <div className="truncate font-mono text-[11.5px] text-muted-foreground">{item.url}</div>
            {item.snippet && <p className="mt-0.5 text-muted-foreground">{item.snippet}</p>}
          </li>
        ))}
      </ol>
    </ResultPanel>
  );
}

/** Long rendered text: the first screen of it, then "Show all" (no scroll box inside the transcript). */
function ClampedContent({ children, long, expansionKey }: { children: ReactNode; long: boolean; expansionKey: string }) {
  const [expanded, setExpanded] = useChatExpansion(`clamped:${expansionKey}`);
  if (!long) return <>{children}</>;
  return (
    <div className="min-w-0">
      <div className={cn("min-w-0", !expanded && "max-h-96 overflow-hidden [mask-image:linear-gradient(to_bottom,black_85%,transparent)]")}>{children}</div>
      <PartLinkButton aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
        {expanded ? <ChevronDown aria-hidden className="size-3 rotate-180" /> : <ChevronDown aria-hidden className="size-3" />}
        {expanded ? "Show less" : "Show all"}
      </PartLinkButton>
    </div>
  );
}

/** A web page's or research answer's Markdown: its links and images are web
 * addresses, never files on the message's worker or the user's
 * browser tabs. */
function WebMarkdown({ children }: { children: string }) {
  return (
    <WorkerFileLinkContext.Provider value={null}>
      <ChatLinksContext.Provider value={null}>
        <Streamdown mode="static" className="prose prose-sm dark:prose-invert max-w-none">
          {children}
        </Streamdown>
      </ChatLinksContext.Provider>
    </WorkerFileLinkContext.Provider>
  );
}

function WebReadResultView({ result }: { result: WebReadToolResult }) {
  const label = result.title || "Rendered web page";
  return (
    <ResultPanel icon={Globe} summary={`Read ${label}${result.truncated ? " · truncated" : ""}`}>
      <div className="flex min-w-0 items-center gap-2">
        <a href={result.finalUrl} target="_blank" rel="noreferrer noopener" className="truncate font-mono text-[11.5px] text-muted-foreground underline underline-offset-2">
          {result.finalUrl}
        </a>
        {result.truncated && <span className="shrink-0 text-xs text-amber-700 dark:text-amber-400">truncated</span>}
      </div>
      <ClampedContent long={result.markdown.length > 1500} expansionKey="page">
        <WebMarkdown>{result.markdown}</WebMarkdown>
      </ClampedContent>
      {result.links.length > 0 && (
        <PartDisclosure label={`Links from this page (${result.links.length})`} expansionKey="links">
          <ul className="space-y-1 text-xs">
            {result.links.map((link, index) => (
              <li key={`${link.url}-${index}`} className="truncate">
                <a href={link.url} target="_blank" rel="noreferrer noopener" className="text-slate-700 underline underline-offset-2 dark:text-slate-200">
                  {link.title || link.url}
                </a>
              </li>
            ))}
          </ul>
        </PartDisclosure>
      )}
    </ResultPanel>
  );
}

function WebResearchResultView({ result }: { result: WebResearchToolResult }) {
  const sourceCount = result.sources.length;
  return (
    <ResultPanel icon={Globe} summary={`Researched ${sourceCount} source${sourceCount === 1 ? "" : "s"}${result.confidence ? ` · ${result.confidence} confidence` : ""}`}>
      {result.confidence && <div className="text-xs text-muted-foreground">{result.confidence} confidence</div>}
      <WebMarkdown>{result.answer}</WebMarkdown>
      {result.sources.length > 0 && (
        <div className="pt-1">
          <div className="mb-1 text-xs font-medium text-muted-foreground">Sources</div>
          <ol className="space-y-1 text-xs">
            {result.sources.map((source, index) => (
              <li key={`${source.url}-${index}`} className="min-w-0">
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  className="block truncate text-slate-700 underline decoration-border underline-offset-2 hover:decoration-foreground dark:text-slate-200"
                >
                  {source.title || source.url}
                </a>
              </li>
            ))}
          </ol>
        </div>
      )}
      {result.notes && <p className="text-xs italic text-muted-foreground">{result.notes}</p>}
    </ResultPanel>
  );
}

// ============================================================================
// Shell
// ============================================================================

type PollableShellResult = ShellResult | ShellStartResult | ShellPollResult | ShellWriteResult | ShellCancelResult;

function isPollableShellResult(result: unknown): result is PollableShellResult {
  return (
    isToolRecord(result) &&
    typeof result.runId === "string" &&
    typeof result.status === "string" &&
    typeof result.stdoutChunk === "string" &&
    typeof result.stderrChunk === "string"
  );
}

/**
 * A shell result: its stdout and stderr in code boxes (the first and last
 * lines, then "Show all N lines"), and the run's details behind "Run
 * details": only what the run's record holds. The worker's platform
 * is the worker's, not the run's: Settings → Workers and `r5dctl account
 * workers list` show it. The command's working directory is on the call.
 */
function PollableShellResultView({ result }: { result: PollableShellResult }) {
  // A teammate's read names no worker: not the run's worker, nor the
  // remote its run ID begins with.
  const namesWorkers = useNamesWorkers();
  const hasOutput = !!(result.stdoutChunk.trim() || result.stderrChunk.trim() || result.error);
  const summaryLabel = formatPollableShellResultSummary(result, hasOutput);
  const wakeLabel = formatPollableShellResultWake(result);
  const truncated = isToolRecord(result.truncated) ? result.truncated : undefined;
  const skipped = (key: "stdoutBytesSkipped" | "stderrBytesSkipped") => (truncated && typeof truncated[key] === "number" && truncated[key] > 0 ? truncated[key] : 0);
  const more = truncated?.stdoutHasMore === true || truncated?.stderrHasMore === true;
  const both = !!result.stdoutChunk.trim() && !!result.stderrChunk.trim();
  const target = isToolRecord(result.target)
    ? result.target.type === "project"
      ? `${String(result.target.projectId)}/${String(result.target.branchName)}`
      : `workspace/${String((result.target as { rootProfile?: unknown }).rootProfile)}`
    : undefined;
  const body = (
    <>
      {result.stdoutChunk.trim() ? <CodeBox text={result.stdoutChunk} ansi elide="middle" expansionKey="stdout" label={both ? "stdout" : undefined} /> : null}
      {result.stderrChunk.trim() ? <CodeBox text={result.stderrChunk} ansi elide="middle" expansionKey="stderr" label="stderr" /> : null}
      {result.error ? <CodeBox text={result.error} expansionKey="process-error" label="error" /> : null}
      {!hasOutput ? <PartNote>{summaryLabel}</PartNote> : null}
      {skipped("stdoutBytesSkipped") || skipped("stderrBytesSkipped") ? (
        <PartNote>{formatTransferBytes(skipped("stdoutBytesSkipped") + skipped("stderrBytesSkipped"))} of earlier output not shown</PartNote>
      ) : null}
      {typeof result.maskedSecrets === "number" && result.maskedSecrets > 0 ? (
        <PartNote>
          {result.maskedSecrets === 1 ? "1 secret value masked as [redacted]" : `${result.maskedSecrets} secret values masked as [redacted]`}
        </PartNote>
      ) : null}
      {more ? <PartNote>More output follows</PartNote> : null}
      <PartDisclosure label="Run details" expansionKey="run-details">
        <DetailList
          className="mt-0"
          items={[
            ["run", namesWorkers || typeof result.runId !== "string" ? result.runId : result.runId.replace(/^remote:[^:]+:/, "")],
            ["status", formatPollableShellResultStatus(result)],
            ["worker", namesWorkers ? result.workerLabel : undefined],
            ["target", target],
            ["cursor", result.nextCursor],
            wakeLabel ? ["returned early", wakeLabel] : null,
          ]}
        />
      </PartDisclosure>
    </>
  );
  return (
    <ResultPanel icon={Terminal} summary={`${summaryLabel} · ${shortShellRunId(result.runId)}`}>
      {body}
    </ResultPanel>
  );
}

function formatPollableShellResultStatus(result: PollableShellResult): string {
  if (result.status === "starting") return "Starting";
  if (result.status === "running") return "Running";
  if (result.outOfMemory) return "Ended, out of memory";
  if (result.status === "cancelled") return "Cancelled";
  if (result.exitCode != null) return `Exited ${result.exitCode}`;
  return result.status === "failed" ? "Failed" : "Exited";
}

function formatPollableShellResultWake(result: PollableShellResult): string | null {
  if (!result.wakeReason) return null;
  if (result.wakeReason === "subagent_finished" && result.wakeSubagent) {
    return `sub-agent ${result.wakeSubagent.sessionId.slice(0, 8)} on ${result.wakeSubagent.branchName} ${result.wakeSubagent.status}`;
  }
  return result.wakeReason === "user_message" ? "user message" : result.wakeReason;
}

function formatPollableShellResultSummary(result: PollableShellResult, hasOutput: boolean): string {
  const wake = formatPollableShellResultWake(result);
  if (wake) {
    return hasOutput ? `Shell poll output (returned early: ${wake})` : `Shell poll returned early: ${wake}`;
  }

  if (hasOutput) {
    return result.type === "shell_poll" ? `Shell poll output (${formatPollableShellResultStatus(result).toLowerCase()})` : "Shell output";
  }

  if (result.status === "starting") {
    return result.type === "shell_poll" ? "Still waiting for shell command to start" : "Waiting for shell command to start";
  }

  if (result.status === "running") {
    return result.type === "shell_poll" ? "Still running, no new output" : "Shell command is running";
  }

  if (result.status === "cancelled") {
    return result.type === "shell_cancel" ? "Shell command cancelled" : "Shell command was cancelled";
  }

  if (result.exitCode != null) return `Shell command exited ${result.exitCode}, no output`;
  return result.status === "failed" ? "Shell command failed" : "Shell command exited, no output";
}

// ============================================================================
// Settings, plans, notifications
// ============================================================================

function EnvRequestResultView({ result, toolCallId, sessionId }: { result: RequestEnvVariablesResult; toolCallId: string; sessionId?: string }) {
  // A teammate's read names no worker.
  const workers = useNamesWorkers();
  // Another agent may answer with r5dctl, and in a team's own chat any of its members: the note names them.
  const answeredBy = requestAnswerer(result.answeredBy);
  const member = replierOf(result, useChatAccess());
  const by = answeredBy ? ` by ${describeRequestAnswerer(answeredBy, { workers })} on the command line` : member ? ` by ${member}` : "";
  // The agent that asked may dismiss its request itself, with a reason.
  const agentDismissal = result.dismissed === true ? userRequestAgentDismissal(result) : undefined;
  // A quiet dismissal: the agent was not told.
  const quiet = result.dismissed === true && result.quiet === true;
  // A reply that moved the chat to another worker first.
  const move = describeMessageWorkerMove(result.workerMove, { workers });
  // The lifetime each value got, after its name.
  const lifetimes = readReplyLifetimes(result.lifetimes);
  const configured = Array.isArray(result.configured)
    ? result.configured.map((name) => {
        const lifetime = lifetimes[name];
        return lifetime ? `${name} (${replyLifetimeText(lifetime)})` : name;
      })
    : [];
  return (
    <div className="min-w-0 space-y-0.5">
      {move ? <PartNote>{move}</PartNote> : null}
      <PartNote icon={<Settings />} tone={result.dismissed === true ? undefined : "addition"}>
        {agentDismissal
          ? "The agent dismissed its environment request"
          : result.dismissed === true
            ? `${by ? `Environment request dismissed${by}` : "You dismissed the environment request"}${quiet ? " without telling the agent" : ""}`
            : `Environment values saved${by}`}
      </PartNote>
      {agentDismissal?.reason ? <PartNote>Reason: {agentDismissal.reason}</PartNote> : null}
      <DetailList
        items={[
          ["configured", configured.length ? configured.join(", ") : undefined],
          [agentDismissal ? "asked for" : "still missing", Array.isArray(result.missing) && result.missing.length ? result.missing.join(", ") : undefined],
        ]}
      />
      {typeof result.additionalContext === "string" && result.additionalContext ? (
        <EnvReplyContext
          text={result.additionalContext}
          // Who answered or dismissed, when it wasn't the user.
          description={by ? `${result.dismissed === true ? "Dismissed" : "Answered"}${by}, not by you.` : undefined}
          sessionId={sessionId}
          expansionKey={`env-context:${toolCallId}`}
        />
      ) : null}
    </div>
  );
}

/**
 * A reply's additional context (a dismissal's note): the user's words as typed, with their line breaks and their links
 * to sessions as chips (`TypedText`), as the answers card shows its notes. A long one shows its start and expands in
 * place, or opens whole in a dialog when it is longer still (`CappedPreview`).
 */
function EnvReplyContext({ text, description, sessionId, expansionKey }: { text: string; description?: string; sessionId?: string; expansionKey: string }) {
  return (
    <CappedPreview
      className="min-w-0 text-[12.5px] leading-5 text-muted-foreground"
      expansionKey={expansionKey}
      label="View full context"
      title="Additional context"
      description={description}
      regionLabel="Full additional context"
      full={
        <p className="whitespace-pre-wrap break-words text-sm text-foreground">
          <TypedText text={text} sessionId={sessionId} />
        </p>
      }
    >
      <p className="whitespace-pre-wrap [overflow-wrap:anywhere]">
        Context: <TypedText text={text} sessionId={sessionId} />
      </p>
    </CappedPreview>
  );
}

/** Persisted results are untrusted display data. */
function isDismissUserRequestsResult(result: DismissUserRequestsResult): boolean {
  return Array.isArray(result.dismissed) && result.dismissed.every((entry) => isToolRecord(entry) && typeof entry.toolCallId === "string") && typeof result.reason === "string";
}

/** dismiss_user_requests: the requests the agent dismissed itself, its reason, and those it left as they are. */
function DismissUserRequestsResultView({ result }: { result: DismissUserRequestsResult }) {
  const requestLabel = (entry: DismissUserRequestsResult["dismissed"][number]) => {
    const summary = typeof entry.summary === "string" ? entry.summary : "";
    if (entry.kind === "credentials") return summary ? `Environment values: ${summary}` : "Environment values";
    // The questions are the agent's Markdown: one line of plain text each.
    const questions = requestQuestions({ summary }).filter(Boolean);
    return questions.length ? questions.join(" · ") : "Questions";
  };
  const skipped = Array.isArray(result.skipped) ? result.skipped.filter((entry) => isToolRecord(entry) && typeof entry.toolCallId === "string") : [];
  return (
    <div className="min-w-0 space-y-0.5">
      <PartNote icon={<CheckCircle />}>
        {result.dismissed.length === 1 ? "Dismissed 1 open request" : `Dismissed ${result.dismissed.length} open requests`}
        {result.reason ? `: ${result.reason}` : ""}
      </PartNote>
      <DetailList items={result.dismissed.map((entry) => [entry.toolCallId, requestLabel(entry)] as [string, ReactNode])} />
      {skipped.length ? (
        <PartNote>
          Left as {skipped.length === 1 ? "it was" : "they were"}: {skipped.map((entry) => `${entry.toolCallId} (${String(entry.reason ?? "").replace(/_/g, " ")})`).join(", ")}
        </PartNote>
      ) : null}
    </div>
  );
}

function RemoveEnvResultView({ result }: { result: RemoveEnvResult }) {
  const names = Array.isArray(result.removedVars) ? result.removedVars.map((v) => v.name) : [];
  return <PartNote icon={<Settings />}>Removed env vars: {names.join(", ")}</PartNote>;
}

function UpdateTaskStatusResultView({ result }: { result: UpdateTaskStatusResult }) {
  // "Task tests marked done in <the plan>": the plan a link to its file.
  return (
    <PartNote icon={<CheckCircle />} tone="addition">
      <TextWithFileLink text={result.message} path={result.path} />
    </PartNote>
  );
}

/** Persisted results are untrusted display data. */
function isShowPlanResult(result: ShowPlanResult): boolean {
  return (result.path === null || (typeof result.path === "string" && result.path.length > 0)) && typeof result.message === "string";
}

function isNameSessionResult(result: NameSessionResult): boolean {
  return (result.status === "named" || result.status === "kept") && typeof result.name === "string" && result.name.length > 0;
}

/** name_session: the conversation's new name, or the name it kept because the user gave it (or may have). */
function NameSessionResultView({ result }: { result: NameSessionResult }) {
  if (result.status === "kept")
    return (
      <PartNote icon={<PencilLine />}>
        Kept the name “{result.name}”{result.reason === "user_named" ? ", which you gave the chat" : ", which may be yours"}
      </PartNote>
    );
  return (
    <PartNote icon={<PencilLine />}>
      Named the chat “{result.name}”{result.previousName ? <span className="text-muted-foreground"> (was “{result.previousName}”)</span> : null}
    </PartNote>
  );
}

const NOT_THE_SUBAGENTS = "Nothing was recorded: a sub-agent's chat belongs to its parent's";

function isUserTodosResult(result: UserTodosResult | MarkUnreadResult): result is UserTodosResult {
  return result.type === "user_todos" && (result.status === "not_recorded" || (Array.isArray(result.open) && result.open.every((todo) => isToolRecord(todo) && typeof todo.text === "string")));
}

/** What a call of user_todos did besides adding, by the field of its result that names it. */
const TODO_CHANGES = [["notAdded", "Not added, since it was deleted before"], ["changed", "Changed"], ["deleted", "Deleted"], ["done", "Ticked off"], ["restored", "Put back"], ["awaited", "Not ticked off, since another agent goes on after it"]] as const;
const TODO_LIST = "mt-1 list-disc space-y-0.5 pl-4";
/** user_todos: what the agent did with the user's to-do list, and what was on it then: from its chat or, once the user asked it to go
 * through all of it, from each. What the call added has its details here too, which nothing else shows once it is off the list. */
function UserTodosResultView({ result, toolInput }: { result: UserTodosResult; toolInput?: unknown }) {
  if (result.status === "not_recorded") return <PartNote icon={<Check />}>{NOT_THE_SUBAGENTS}</PartNote>;
  const details = userTodosDetails(toolInput), all = result.allChats === true;
  const changes = TODO_CHANGES.flatMap(([field, what]) => {
    const todos = todosNamed(result[field]);
    return todos.length ? [{ what, todos }] : [];
  });
  const chats = new Map<string, { name: string | null; todos: ReturnType<typeof todosNamed> }>();
  for (const todo of todosNamed(result.open)) {
    const chat = all && isToolRecord(todo.chat) ? todo.chat : null, key = String(chat?.id ?? "");
    const group = chats.get(key) ?? { name: chat && (typeof chat.name === "string" ? chat.name : "New Chat"), todos: [] };
    group.todos.push(todo);
    chats.set(key, group);
  }
  return (
    <div className="space-y-2">
      {changes.map(({ what, todos }) => (
        <PartNote key={what} icon={<ListChecks />}>
          {what}:
          <ul className={TODO_LIST}>
            {todos.map((todo, index) => (
              <li key={index}>
                <InlineMarkdown text={todo.text} />
                {typeof todo.was === "string" ? (
                  <span className="text-muted-foreground">
                    {" "}
                    (before: <InlineMarkdown text={todo.was} />)
                  </span>
                ) : null}
              </li>
            ))}
          </ul>
        </PartNote>
      ))}
      {!result.open.length ? (
        <PartNote icon={<Check />}>{all ? "Nothing left on your list" : "Nothing left on your list from this chat"}</PartNote>
      ) : (
        <PartNote icon={<ListChecks />}>
          {all ? "On your list then:" : "On your list from this chat then:"}
          {[...chats].map(([id, { name, todos }]) => (
            <Fragment key={id}>
              {name === null ? null : <p className="mt-1.5 text-muted-foreground">{name}</p>}
              <ul className={TODO_LIST}>
                {todos.map((todo, index) => (
                  <li key={index}>
                    <InlineMarkdown text={todo.text} />
                    {typeof todo.untilMerged === "string" ? <span className="text-muted-foreground"> until {todo.untilMerged} is merged or closed</span> : null}
                    {details.has(todo.text) ? <TodoDetails text={details.get(todo.text)!} /> : null}
                  </li>
                ))}
              </ul>
            </Fragment>
          ))}
        </PartNote>
      )}
    </div>
  );
}

// ShowPlanResultView: the plan the agent now shows the user, above the composer.
function ShowPlanResultView({ result }: { result: ShowPlanResult }) {
  const tasks = typeof result.tasks === "number" && Number.isSafeInteger(result.tasks) ? result.tasks : null;
  const completed = typeof result.completed === "number" && Number.isSafeInteger(result.completed) ? result.completed : 0;
  return (
    <PartNote icon={<ListChecks className="text-primary" />}>
      {result.path === null ? (
        <span>Stopped showing a plan</span>
      ) : (
        <span>
          Showing plan{" "}
          <span className="font-medium text-foreground" title={result.path}>
            {/* The plan's file opens as any file a tool names (tool-file-link.tsx). */}
            <ToolFileLink path={result.path}>{typeof result.title === "string" && result.title ? result.title : result.path}</ToolFileLink>
          </span>
          {tasks !== null ? <span className="tabular-nums"> · {completed}/{tasks} done</span> : null}
        </span>
      )}
    </PartNote>
  );
}

/** Persisted results are untrusted display data: only a complete, bounded
 * copy renders as one; anything else uses the raw-JSON fallback. */
function isCopyFileResult(result: CopyFileResult): boolean {
  return [result.from, result.to, result.source, result.path].every((value) => !!displayText(value))
    && typeof result.size === "number" && Number.isSafeInteger(result.size) && result.size >= 0
    && typeof result.sha256 === "string" && /^[a-f0-9]{64}$/.test(result.sha256);
}

/**
 * A copy between workers: what went where and its size. Its hash and the
 * raw result are in "Transfer details", its own (`details`) or the live
 * transfer's that shows it.
 */
function CopyFileResultView({ result, details = true }: { result: CopyFileResult; details?: boolean }) {
  // A teammate's read names no worker: the paths alone, and no message to
  // the agent, which names them (its raw JSON stays in Transfer details).
  const namesWorkers = useNamesWorkers();
  const receipt = (result as unknown as { receipt?: unknown }).receipt;
  return (
    <div className="min-w-0 space-y-0.5">
      <PartNote icon={<FileText />} tone="addition">
        {/* Each end is a link to its file where it is on the step's own worker (tool-file-link.tsx). */}
        {"Copied "}
        {namesWorkers ? `${result.from}:` : null}
        <ToolFileLink path={result.source} worker={result.from} />
        {" → "}
        {namesWorkers ? `${result.to}:` : null}
        <ToolFileLink path={result.path} worker={result.to} />
      </PartNote>
      <DetailList items={[["size", formatTransferBytes(result.size)]]} />
      {namesWorkers && typeof result.message === "string" && result.message ? <PartNote>{result.message}</PartNote> : null}
      {typeof receipt === "string" && receipt ? <PartNote>{REPLAY_NOTE}</PartNote> : null}
      {details ? <TransferDetails facts={[["sha256", result.sha256]]} value={result} /> : null}
    </div>
  );
}

function SwitchWorkerResultView({ result }: { result: SwitchWorkerResult | SwitchWorkerQueuedResult }) {
  // A teammate's read names no worker: the switch, without its workers.
  const namesWorkers = useNamesWorkers();
  if (result.outcome === "cancelled") {
    return <PartNote icon={<Settings />}>{namesWorkers ? `Worker switch to ${result.worker} cancelled` : "Worker switch cancelled"}</PartNote>;
  }
  // Waits for its target, then switches; the outcome arrives as a wake.
  if (result.outcome === "queued") {
    return (
      <div className="min-w-0 space-y-0.5">
        <PartNote icon={<Settings />}>{namesWorkers ? `Worker switch to ${result.worker} queued` : "Worker switch queued"}</PartNote>
        {namesWorkers && typeof result.condition?.message === "string" && result.condition.message ? <PartNote>{result.condition.message}</PartNote> : null}
      </div>
    );
  }
  const host = [result.host?.platform, result.host?.arch].filter(Boolean).join("/");
  if (!namesWorkers)
    return (
      <div className="min-w-0 space-y-0.5">
        <PartNote icon={<Settings />} tone="addition">
          Switched to another worker
          {host ? ` (${host})` : ""}
        </PartNote>
        <PartNote>Earlier shell runs and sub-agents stay on the previous worker.</PartNote>
      </div>
    );
  return (
    <div className="min-w-0 space-y-0.5">
      <PartNote icon={<Settings />} tone="addition">
        Switched worker {result.previous_worker} → {result.worker}
        {host ? ` (${host})` : ""}
      </PartNote>
      <PartNote>Earlier shell runs and sub-agents stay on {result.previous_worker}.</PartNote>
    </div>
  );
}

const moveText = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value.trim() : undefined);
const moveCount = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

/**
 * The conversation's move to another branch (switch_branch): where it went,
 * the reason its agent gave, and what stays on the branch it left. Every list
 * and field is checked as it is read: a persisted result is untrusted.
 */
function SwitchBranchResultView({ result, toolInput, toolCallId }: { result: SwitchBranchResult | SwitchBranchQueuedResult; toolInput?: unknown; toolCallId: string }) {
  const reason = (isToolRecord(toolInput) ? moveText(toolInput.reason) : undefined) ?? ("reason" in result ? moveText(result.reason) : undefined);
  const reasonNote = reason ? <PartNote>Reason: {reason}</PartNote> : null;
  // What its queued move waits for is the platform's text ("Worker 'laptop' is not connected"): a teammate's read
  // names no worker in it.
  const namesWorkers = useNamesWorkers();
  const workers = useRecordedWorkers();
  // Its new branch is created first; the move waits for the agent's next call.
  if (result.outcome === "queued") {
    const waitsFor = isToolRecord(result.condition) ? moveText(result.condition.message) : undefined;
    return (
      <div className="min-w-0 space-y-0.5">
        <PartNote icon={<GitBranch />}>Move to branch {result.branch} queued: the branch is created first, and the chat stays on {result.previous_branch}</PartNote>
        {waitsFor ? <PartNote>{namesWorkers ? waitsFor : withoutWorkerNames(waitsFor, workers)}</PartNote> : null}
        {reasonNote}
      </div>
    );
  }
  const left = result.previousCheckout;
  const from = result.previous_branch, to = result.branch;
  const files = (left.uncommittedFiles ?? []).filter((file) => isToolRecord(file) && typeof file.path === "string" && typeof file.status === "string");
  const total = typeof left.uncommittedTotal === "number" && Number.isSafeInteger(left.uncommittedTotal) ? left.uncommittedTotal : files.length;
  const commits = (left.commitsNotOnBranch ?? []).filter((commit) => isToolRecord(commit) && typeof commit.hash === "string");
  const running = (Array.isArray(left.runningProcesses) ? left.runningProcesses : []).filter((run) => isToolRecord(run) && typeof run.runId === "string");
  const created = isToolRecord(result.created) && (result.created.workingTree === "carry" || result.created.workingTree === "clean") ? result.created : undefined;
  const source = created && isToolRecord(created.source) && moveText(created.source.branchName)
    ? created.source.type === "remote" ? `the remote's ${moveText(created.source.branchName)}` : moveText(created.source.branchName)
    : undefined;
  const claim = isToolRecord(result.cleanupClaim) ? result.cleanupClaim : undefined;
  const stayed = (Array.isArray(result.leftOnPreviousBranch) ? result.leftOnPreviousBranch : []).filter((id): id is string => typeof id === "string");
  // A plan shown from the checkout it left: now the new checkout's copy, or still the old file.
  const plan = isToolRecord(result.shownPlan) && moveText(result.shownPlan.from) && moveText(result.shownPlan.to) ? result.shownPlan : undefined;
  const checkout = isToolRecord(result.checkout) ? result.checkout : undefined;
  return (
    <div className="min-w-0 space-y-0.5">
      <PartNote icon={<GitBranch />} tone="addition">
        Moved this chat from branch {from} to {to}
        {created ? ` (created ${created.workingTree === "carry" ? "with carry" : "clean"}${source ? ` from ${source}` : ""})` : ""}
      </PartNote>
      {reasonNote}
      <DetailList
        items={[
          checkout && moveText(checkout.path) ? ["New checkout", `${moveText(checkout.path)}${checkout.ready === false ? " (still being installed)" : ""}`] : null,
          [`Left on ${from}`, moveText(left.uncommittedUnknown) ? `uncommitted changes unknown (${moveText(left.uncommittedUnknown)})` : total ? moveCount(total, "uncommitted file") : "no uncommitted changes"],
          commits.length ? [`Not on ${to}`, `${left.commitsTruncated ? "at least " : ""}${moveCount(commits.length, "commit")} of ${from}`] : null,
          running.length ? ["Still running there", moveCount(running.length, "command")] : null,
          claim && claim.held === true && moveText(claim.expiresAt) ? ["Cleanup claim", `${from}'s checkout until ${moveText(claim.expiresAt)}`] : null,
          claim && claim.held === false && moveText(claim.holderSessionId) ? ["Checkout claim", `held by ${moveText(claim.holderSessionId)}`] : null,
          plan ? ["Shown plan", plan.moved === true ? `now ${plan.to}` : `still ${plan.from}`] : null,
          stayed.length ? ["Stay on " + from, stayed.join(", ")] : null,
        ]}
      />
      {files.length ? (
        <PartDisclosure label={`Uncommitted files on ${from}`} expansionKey={`switch-branch:${toolCallId}:files`}>
          <ul className="m-0 list-none space-y-px p-0 font-mono text-[11.5px] text-slate-700 dark:text-slate-200">
            {files.map((file, index) => (
              <li key={`${file.path}:${index}`} className="[overflow-wrap:anywhere]">
                <span className="text-muted-foreground">{file.status}</span> {file.path}
              </li>
            ))}
            {total > files.length ? <li className="text-muted-foreground">… and {total - files.length} more</li> : null}
          </ul>
        </PartDisclosure>
      ) : null}
      {commits.length ? (
        <PartDisclosure label={`Commits of ${from} not on ${to}`} expansionKey={`switch-branch:${toolCallId}:commits`}>
          <ul className="m-0 list-none space-y-px p-0 text-xs text-slate-700 dark:text-slate-200">
            {commits.map((commit) => (
              <li key={commit.hash} className="[overflow-wrap:anywhere]">
                <span className="font-mono text-[11.5px] text-muted-foreground">{commit.hash.slice(0, 9)}</span> {typeof commit.subject === "string" ? commit.subject : ""}
              </li>
            ))}
          </ul>
        </PartDisclosure>
      ) : null}
    </div>
  );
}

function ReportPlatformBugResultView({ result }: { result: ReportPlatformBugResult }) {
  return (
    <PartNote icon={<AlertTriangle />} tone="warning">
      Reported platform bug <span className="font-mono text-[11.5px]">{result.reportId}</span>
    </PartNote>
  );
}

const NOTIFICATION_NOT_SENT: Record<Extract<SendNotificationResult, { status: "not_sent" }>["reason"], string> = {
  email_unavailable: `email is not configured for this ${PRODUCT_NAME} installation`,
  no_verified_email: "your account has no verified email address",
  paused: "no chat sends emails right now",
  disabled: "these emails are turned off in Settings",
  muted: "you muted this chat",
  subagent: "sub-agents report to the agent that started them",
  duplicate: "the same notification was already sent from this chat",
  rate_limited: "the notification limit was reached",
  interrupted: "the request was interrupted before it was queued",
};

/** The agent's notification: what it said, how it reaches the user (by email, on their phone in the app
 * instead, or both), or why nothing was sent. A result without `delivery` was emailed. */
export function SendNotificationResultView({ result, toolInput }: { result: SendNotificationResult; toolInput?: unknown }) {
  const flat = useToolPart();
  const [expanded, setExpanded] = useChatExpansion("panel");
  if (result.status === "not_sent") {
    return (
      <div role="status">
        <PartNote icon={<Mail />} tone="warning">
          Email not sent: {NOTIFICATION_NOT_SENT[result.reason] ?? result.message}
        </PartNote>
      </div>
    );
  }
  const input = toolInput && typeof toolInput === "object" ? (toolInput as { message?: unknown }) : {};
  const message = typeof input.message === "string" ? input.message : undefined;
  const open = flat || expanded;
  const phone = result.delivery === "phone";
  const Icon = phone ? Smartphone : Mail;
  const summary = phone
    ? `Sent to your phone in the ${PRODUCT_NAME} app, instead of email`
    : result.delivery === "email_and_phone"
      ? "Accepted for sending to your verified email address and your phone"
      : "Accepted for sending to your verified email address";
  return (
    <div className="chat-max-width w-full min-w-0 space-y-1">
      {flat ? (
        <PartNote icon={<Icon />} tone="addition">
          {summary}
        </PartNote>
      ) : (
        <button
          type="button"
          disabled={!message}
          aria-expanded={message ? expanded : undefined}
          onClick={() => setExpanded((value) => !value)}
          className="inline-flex max-w-full items-center gap-1.5 py-1 text-left text-xs text-emerald-700 transition-colors enabled:cursor-pointer dark:text-emerald-400"
        >
          <Icon className="size-3.5 shrink-0" />
          <span>{summary}</span>
          {message && (expanded ? <ChevronDown className="size-3 shrink-0" /> : <ChevronRight className="size-3 shrink-0" />)}
        </button>
      )}
      {message && open && (
        <div className="space-y-1 text-[13px] leading-5">
          <p className="font-medium text-foreground">{result.subject}</p>
          <p className="whitespace-pre-wrap text-foreground">{message}</p>
        </div>
      )}
    </div>
  );
}
