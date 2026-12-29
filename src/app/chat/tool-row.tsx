/**
 * One tool call's row in the transcript: the tool's verb, its
 * main argument and its outcome. The row chrome (chevron, line, duration,
 * branch arrows) lives in chat-transcript; this module says what a call and
 * its result read as, and what a folded segment's line and the live header
 * say.
 *
 * Calls and results are untrusted display data: every field is checked
 * before it is read, and a call whose shape the transcript cannot show reads
 * "Invalid tool call" (its parts show the raw JSON).
 */
import { useMemo } from "react";
import type { LucideIcon } from "lucide-react";
import {
  AlertCircle,
  CheckCircle,
  ClipboardCheck,
  Code,
  Download,
  Eye,
  FileCode,
  FileText,
  FlaskConical,
  GitBranch,
  Globe,
  Image as ImageIcon,
  Layers,
  Mail,
  Monitor,
  PencilLine,
  Search,
  Settings,
  Terminal,
  Trash2,
} from "lucide-react";
import type { ToolCall } from "../../../shared/conversation";
import type { ToolResultNode } from "../../../shared/agent-tool-results";
import type { TransferProgress } from "../../../shared/artifact-transfer-progress";
import type { StreamingToolCall } from "./use-chat";
import { formatBrowserMediaEmulation, getToolDisplayMeta, mcpLookupDetail, type ToolDisplayIcon } from "./tool-call-display";
import { shortShellRunId } from "../../../shared/shell-display";
import { shellDescriptionLabel } from "../../../shared/shell-description";
import { toolCallLineStats } from "../../../shared/chat-outline";
import { isToolRecord } from "./invalid-tool";
import { userRequestAgentDismissal } from "../../../shared/user-requests";
import { remediationHeadLabel } from "../../../shared/workspace-remediation";
import { isMcpCallName, mcpCallLabel } from "./mcp-apps/tool-names";
import { cliToolOutcome, cliToolSummary, isCliToolName } from "./cli-tool-display";
import { formatCount } from "./transcript-words";
import { runOptionsOf, settledRunOptions } from "@ricsam/r5d-api/model-options";
import { modelWithEffort } from "./model-selection";
import { useStartedTransfer, useTransfers } from "./transfer-progress";
import { useTransferCallOf } from "./saved-file-preview";
import { replierOf, useChatAccess, useNamesWorkers, type ChatAccess } from "./chat-access";
import { COMPUTER_TOOL, computerHits, computerStepPhrase, computerStepWords, ComputerToolResult, readComputerCall } from "../../../shared/computer-tool";
import {
  downloadFilename,
  formatTransferAmount,
  formatTransferBytes,
  isTransferProgress,
  isTransferToolName,
  shortOperationId,
  transferFiles,
  transferFraction,
  transferOutcomeText,
  transferProgressText,
  transferResultFacts,
  transferFilename,
  type TransferCall,
  type TransferFile,
} from "./transfer-display";

/**
 * - `streaming`: the model is still writing the call's input;
 * - `running`: the call is recorded and runs (no result yet, the agent works);
 * - `done`: the call has a result;
 * - `loading`: the call has a recorded result that is not loaded yet;
 * - `no-result`: no result was recorded and none is coming (stopped, rolled back).
 */
export type ToolRowState = "streaming" | "running" | "done" | "loading" | "no-result";

/** `muted`: muted-foreground; `failure`: red-600/red-400; `addition`: emerald-700/emerald-400; `deletion`: red-600/red-400. */
export type ToolRowTone = "muted" | "failure" | "addition" | "deletion";
export type ToolRowOutcome = {
  text: string;
  tone: ToolRowTone;
  /** Code (Fira Code), such as a shell run's short id or a commit hash. */
  code?: true;
  /**
   * Shown right after the previous item with a space instead of a "·"
   * separator: the "−3" of "+12 −3".
   */
  joined?: true;
  /** Left out where the row has no room for it, on a phone: the opened parts say it. */
  roomy?: true;
  /**
   * The model the piece names (a subagent's), by its ID, the name of its connection and its options as recorded:
   * the row names it as the composer's chip does, by the display name its reader's providers or the shared
   * session's owner's catalog give the ID, with its options' labels and its maker's mark before it. `text` is how
   * it reads by its ID alone.
   */
  model?: { id: string; connection?: string; effort?: string; speed?: string; daybreak?: boolean };
};

export type ToolRowSummary = {
  icon: LucideIcon;
  /** Past tense for a finished call ("Ran", "Edited", "Read"), present for a live one ("Running", "Editing"); "Didn't run"
   * for a command that was never started. */
  verb: string;
  /** The call's main argument on one line: a path, a command, a URL, a query. */
  argument?: string;
  /** The argument is code (Fira Code 12 px, slate-700) rather than prose (muted-foreground). */
  argumentCode?: boolean;
  /** What the result says, in order: "exit 1", "+12", "−3", "failed", "cancelled", "out of memory", transfer progress. Empty without a result. */
  outcome: ToolRowOutcome[];
  /**
   * What the result part's header says about the result ("Result · exit 1"):
   * the outcome, except "running" for a transfer that still runs (its row
   * shows the progress instead). Empty without a result.
   */
  resultOutcome: ToolRowOutcome[];
  /** A running transfer started by this call: its fraction (0..1), or null when its size is unknown. Drawn as a 2 px bar. */
  progress?: number | null;
  /**
   * The files the call names, which the row offers to preview: what a download
   * or an export saved into the conversation's artifacts, what an upload sent
   * to the browser, and those of the finished transfer a poll checked.
   */
  files?: TransferFile[];
  /** The call failed. */
  failed: boolean;
  /** A command that was never started: the verb says so, in red where it counts as failed (it was refused), and the time
   * until its result, which it only waited, doesn't show. */
  neverRan?: true;
  /** The call's work is live: its input streams, it runs, or the transfer it started runs. */
  live: boolean;
};

export type ToolRowInput = {
  call: ToolCall | StreamingToolCall;
  /** The call's recorded result entry, when it has one. */
  result?: ToolResultNode;
  state: ToolRowState;
  /** Line counts of an edit or write whose input the window shortened (`ChatWindowItemMeta.lines`). */
  lineStats?: { added: number; removed: number };
};

export const TOOL_ICONS: Record<ToolDisplayIcon, LucideIcon> = {
  "alert-circle": AlertCircle,
  "check-circle": CheckCircle,
  "clipboard-check": ClipboardCheck,
  code: Code,
  download: Download,
  eye: Eye,
  "file-code": FileCode,
  "file-text": FileText,
  flask: FlaskConical,
  globe: Globe,
  "git-branch": GitBranch,
  image: ImageIcon,
  layers: Layers,
  mail: Mail,
  monitor: Monitor,
  pencil: PencilLine,
  search: Search,
  settings: Settings,
  terminal: Terminal,
  trash: Trash2,
};

/** What a call's row reads as. A hook: the row of a call that started a transfer follows the transfer's live record. */
export function useToolRowSummary({ call, result, state, lineStats }: ToolRowInput): ToolRowSummary {
  const callId = isToolRecord(call) && typeof call.id === "string" ? call.id : undefined;
  const startsTransfer = isToolRecord(call) && isTransferToolName(call.name);
  const transfer = useStartedTransfer(startsTransfer ? callId : undefined, isToolRecord(result) ? result.result : undefined);
  // A poll or cancel is named by its transfer's file: who it is, not how it is doing now.
  const transfers = useTransfers();
  const operationId = isToolRecord(call) && (call.name === "transfer_poll" || call.name === "transfer_cancel") && isToolRecord(call.input) ? call.input.operationId : undefined;
  const named = typeof operationId === "string" ? transfers.find((candidate) => candidate.operationId === operationId) : undefined;
  const operationName = named && !named.filename.startsWith("Preparing ") ? named.filename : undefined;
  // The call that started a polled transfer: an upload's files are in it.
  const polled = useTransferCallOf(operationId).call;
  // A teammate's read names no worker.
  const namesWorkers = useNamesWorkers();
  const access = useChatAccess();
  return useMemo(
    () => toolRowSummary({ call, result, state, lineStats }, transfer, operationName, polled, { namesWorkers, access }),
    [call, result, state, lineStats, transfer, operationName, polled, namesWorkers, access],
  );
}

/**
 * `useToolRowSummary` without the live lookups: `transfer` is the live record
 * of the transfer the call started, `operationName` the file of the transfer
 * a poll or cancel names, and `polled` the call that started it. Without
 * `namesWorkers` (a teammate's read) no worker is named: a shell run's
 * remote, a copy's source and destination, a worker switch's workers. With the
 * reader's `access`, a reply another member gave in a team's own chat names them.
 */
export function toolRowSummary(
  { call, result, state, lineStats }: ToolRowInput,
  transfer?: TransferProgress,
  operationName?: string,
  polled?: TransferCall,
  options: { namesWorkers?: boolean; access?: ChatAccess } = {},
): ToolRowSummary {
  const namesWorkers = options.namesWorkers !== false;
  const record = isToolRecord(call) ? call : undefined;
  const name = record && typeof record.name === "string" ? record.name : undefined;
  const input: Record<string, unknown> = record && isToolRecord(record.input) ? record.input : {};
  const entry: Record<string, unknown> | undefined = isToolRecord(result) ? (result as Record<string, unknown>) : undefined;
  const output: unknown = entry?.result;
  const transferRunning = transfer?.state === "running";
  const live = state === "streaming" || state === "running" || transferRunning;
  const tense = (past: string, present: string) => (live ? present : past);

  const meta = record ? getToolDisplayMeta(record as ToolCall, live ? "streaming" : "completed", undefined, state === "streaming", output) : undefined;
  const invalidResult = result !== undefined && (!entry || (entry.toolError !== undefined && typeof entry.toolError !== "string"));
  if (!record || !name || typeof record.id !== "string" || !meta || meta.variant === "invalid") {
    return {
      icon: AlertCircle,
      verb: "Invalid tool call",
      ...(name ? { argument: name, argumentCode: true } : {}),
      outcome: [],
      resultOutcome: [],
      failed: false,
      live: false,
    };
  }
  const icon = TOOL_ICONS[meta.icon] ?? Terminal;
  const described = name === COMPUTER_TOOL
    ? describeComputerCall(input, output, { live, refused: typeof entry?.toolError === "string" }, namesWorkers)
    : describeCall(name, input, output, tense, transfer, operationName, polled, namesWorkers, options.access);
  let outcome: ToolRowOutcome[] = [];
  let failed = false;
  let files: TransferFile[] = [];
  if (invalidResult) {
    outcome = [{ text: "invalid result", tone: "failure" }];
  } else if (entry && typeof entry.toolError === "string") {
    if (isToolRecord(entry.cancellation)) outcome = [{ text: "cancelled", tone: "muted" }];
    else {
      outcome = [{ text: "failed", tone: "failure" }];
      failed = true;
    }
  } else if (entry || transfer) {
    outcome = described.outcome ?? [];
    failed = described.failed ?? false;
    files = failed ? [] : (described.files ?? []);
    if (name === "edit" || name === "write") outcome = [...lineOutcome(lineStats ?? toolCallLineStats(name, input) ?? undefined), ...outcome];
  }
  const progress = transferRunning ? transferFraction(transfer!) : undefined;
  const neverRan = name === "shell" && !live && (entry?.notStarted === true || isToolRecord(entry?.cancellation));
  if (neverRan) outcome = [];
  return {
    icon,
    verb: neverRan ? "Didn't run" : described.verb,
    ...(described.argument ? { argument: oneLine(described.argument), argumentCode: described.code ?? true } : {}),
    outcome,
    resultOutcome: transferRunning ? [{ text: "running", tone: "muted" }] : outcome,
    ...(progress !== undefined ? { progress } : {}),
    ...(files.length ? { files } : {}),
    failed,
    ...(neverRan ? { neverRan: true as const } : {}),
    live,
  };
}

type Described = { verb: string; argument?: string; code?: boolean; outcome?: ToolRowOutcome[]; failed?: boolean; files?: TransferFile[] };
type Tense = (past: string, present: string) => string;

const muted = (text: string, extra?: Partial<ToolRowOutcome>): ToolRowOutcome => ({ text, tone: "muted", ...extra });
const failure = (text: string): ToolRowOutcome => ({ text, tone: "failure" });
const str = (value: unknown): string | undefined => (typeof value === "string" && value.trim() ? value : undefined);
const count = (value: unknown): number | undefined => (typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : undefined);
const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;

function oneLine(text: string): string {
  const lines = text.trim().split(/\r?\n/);
  return lines.length > 1 ? `${lines[0]} …` : lines[0]!;
}

function lineOutcome(stats: { added: number; removed: number } | undefined): ToolRowOutcome[] {
  if (!stats) return [];
  const items: ToolRowOutcome[] = [];
  if (stats.added > 0) items.push({ text: `+${formatCount(stats.added)}`, tone: "addition" });
  if (stats.removed > 0) items.push({ text: `−${formatCount(stats.removed)}`, tone: "deletion", ...(items.length ? { joined: true as const } : {}) });
  return items;
}

/** "32s", "4m 10s", "1h 5m". */
export function formatElapsed(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ${seconds % 60}s`;
  return `${Math.floor(minutes / 60)}h ${minutes % 60}m`;
}

function shellOutcome(output: unknown): { outcome: ToolRowOutcome[]; failed: boolean } {
  if (!isToolRecord(output) || typeof output.status !== "string") return { outcome: [], failed: false };
  const exit = typeof output.exitCode === "number" ? output.exitCode : undefined;
  switch (output.status) {
    case "failed":
      return { outcome: [failure(exit !== undefined ? `exit ${exit}` : "failed")], failed: true };
    case "cancelled":
      return output.outOfMemory === true ? { outcome: [failure("out of memory")], failed: true } : { outcome: [muted("cancelled")], failed: false };
    case "starting":
    case "running":
      return { outcome: [muted(output.status)], failed: false };
    default:
      return exit === undefined ? { outcome: [muted("exited")], failed: false } : { outcome: [{ text: `exit ${exit}`, tone: exit === 0 ? "muted" : "failure" }], failed: exit !== 0 };
  }
}

/** A run's short id from a shell call's input or result: `1c1b66e7`, or `gpu-box:1c1b66e7` on a remote (without `namesWorkers`, `1c1b66e7`). */
function shortRun(input: Record<string, unknown>, output?: unknown, namesWorkers = true): string | undefined {
  const runId = str(input.runId) ?? (isToolRecord(output) ? str(output.runId) : undefined);
  if (!runId) return undefined;
  const short = shortShellRunId(runId);
  return namesWorkers ? short : short.replace(/^.*:/, "");
}

/**
 * What a transfer poll or cancel returned: its own recorded result, never the
 * live record. A completed transfer's poll names the files it saved or sent;
 * an upload's are in the call that started it (`polled`).
 */
function recordedTransferOutcome(output: unknown, cancel: boolean, polled?: TransferCall): { argument?: string; outcome: ToolRowOutcome[]; failed: boolean; files?: TransferFile[] } {
  if (isTransferProgress(output)) {
    const preparing = output.filename.startsWith("Preparing ");
    const argument = preparing ? undefined : output.filename;
    const amount = formatTransferAmount(output.acknowledged, output.total);
    if (output.state === "running") {
      // A poll before the first byte: the transfer was still finding its file.
      if (preparing) return { argument, outcome: [muted(output.cancelRequested ? "preparing, cancellation requested" : "preparing")], failed: false };
      if (cancel) return { argument, outcome: [muted(amount)], failed: false };
      return { argument, outcome: [muted(`${output.cancelRequested ? "running, cancellation requested" : "running"}, ${amount}`)], failed: false };
    }
    if (output.state === "failed") return { argument, outcome: [failure(cancel ? "already failed" : "failed")], failed: !cancel };
    return { argument, outcome: [muted(cancel && output.state === "completed" ? "already completed" : output.state)], failed: false };
  }
  if (!isToolRecord(output)) return { outcome: [], failed: false };
  // A completed transfer's poll returns the transfer's original result.
  const tool = output.type === "copy_file" ? "copy_file" : output.type === "browser" && typeof output.action === "string" ? `browser_${output.action}` : undefined;
  const facts = tool ? transferResultFacts(tool, {}, output) : undefined;
  const files = cancel ? [] : transferFiles(output, polled);
  return { ...(facts?.names.length ? { argument: facts.names.join(", ") } : {}), outcome: [muted("completed")], failed: false, ...(files.length ? { files } : {}) };
}

function transferArgument(name: string, input: Record<string, unknown>, output: unknown, transfer?: TransferProgress, namesWorkers = true): string | undefined {
  if (name === "copy_file") {
    const path = str(input.path);
    const from = namesWorkers ? str(input.from) : undefined;
    const to = namesWorkers ? str(input.to) : undefined;
    return path ? `${from ? `${from}:` : ""}${path}${to ? ` → ${to}` : ""}` : to;
  }
  const completed = transfer?.state === "completed" ? transfer.result : undefined;
  const facts = transferResultFacts(name, input, completed ?? (isTransferProgress(output) ? undefined : output));
  if (facts?.names.length) return facts.names.join(", ");
  if (transfer && !transfer.filename.startsWith("Preparing ")) return transfer.filename;
  if (name === "browser_get_download") return downloadFilename(input.downloadId);
  if (name === "browser_export_page") return str(input.format) ? `${input.format} export` : undefined;
  return undefined;
}

/**
 * The outcome of a call that can start a transfer: the live record's progress
 * or end, else what the call recorded. A browser transfer that completed
 * names the files it saved into the conversation's artifacts or sent to the
 * browser (an upload's paths are in its input).
 */
function transferStarterOutcome(name: string, input: Record<string, unknown>, output: unknown, transfer?: TransferProgress, namesWorkers = true): { outcome: ToolRowOutcome[]; failed: boolean; files?: TransferFile[] } {
  const state = transfer?.state ?? (isTransferProgress(output) ? output.state : undefined);
  if (transfer?.state === "running") return { outcome: [muted(transferProgressText(transfer))], failed: false };
  if (state === "failed") return { outcome: [failure("failed")], failed: true };
  if (state === "cancelled") return { outcome: [muted("cancelled")], failed: false };
  // The call returned while the transfer ran on; without its live record (not loaded yet, or no longer listed) its end is unknown here.
  if (!transfer && isTransferProgress(output) && output.state === "running") return { outcome: [muted("continued in the background")], failed: false };
  const completed = transfer?.state === "completed" ? transfer.result : isTransferProgress(output) ? undefined : output;
  if (isToolRecord(completed) && (typeof completed.error === "string" || completed.status === "Error")) return { outcome: [failure("failed")], failed: true };
  const facts = transferResultFacts(name, input, completed);
  const size = facts?.size !== undefined ? formatTransferBytes(facts.size) : undefined;
  // A copy's argument already names its destination ("dist/a.tar → laptop"), and a
  // download or export goes to this conversation's worker unless it names a remote: the size says the rest.
  const savesHere = (name === "browser_get_download" || name === "browser_export_page") && !str(input.worker);
  // Without `namesWorkers` (a teammate's read) the size alone: the destination is a worker or a browser.
  const text = name === "copy_file" || savesHere || !namesWorkers ? size : transferOutcomeText(facts);
  const files = transferFiles(completed, { name, input });
  return { outcome: text ? [muted(text)] : [], failed: false, ...(files.length ? { files } : {}) };
}

function browserFailed(output: unknown): boolean {
  return isToolRecord(output) && (typeof output.error === "string" || output.status === "Error");
}

/**
 * A call that used a computer, as a sentence: "Clicked “Continue”, typed “hello”, pressed return", with the computer's
 * name after it. Of a call that stopped at a step, it says the steps that ran and which one failed; of one that did
 * nothing, what it tried first.
 */
function describeComputerCall(input: Record<string, unknown>, output: unknown, state: { live: boolean; refused: boolean }, namesWorkers: boolean): Described {
  const steps = readComputerCall(input)?.steps ?? [];
  const parsed = ComputerToolResult.safeParse(output), result = parsed.success ? parsed.data : undefined;
  const computer = namesWorkers ? (result?.computer ?? str(input.computer)) : undefined;
  const unknown = isToolRecord(output) && output.type === "unknown_outcome" ? [muted("outcome unknown")] : [];
  // The user has the screen, since before the call or since between two of its steps: the agent waits for it, and nothing
  // went wrong.
  const failed = result?.failed, held = result?.code !== undefined, takenOver = held || failed?.code === "user_took_over";
  if (!steps.length)
    return {
      verb: state.live ? "Looking at" : state.refused || held ? "Tried to look at" : "Looked at",
      argument: computer ? `${computer}’s screen` : "a computer’s screen",
      code: false,
      outcome: held ? [muted("taken over")] : unknown,
    };
  const ran = failed ? steps.slice(0, result.ran ?? 0) : steps;
  const nothing = !state.live && (state.refused || held || !ran.length);
  const [first, ...rest] = nothing ? [steps[0]!] : ran;
  const form = state.live ? "doing" : nothing ? "asked" : "done", hits = computerHits(output);
  const { verb, object } = computerStepPhrase(first!, form, 40, hits.get(1));
  return {
    verb: nothing ? `Tried to ${verb}` : `${verb[0]!.toUpperCase()}${verb.slice(1)}`,
    argument: [object, ...rest.map((step, index) => computerStepWords(step, form, 40, hits.get(index + 2)))].join(", "),
    code: false,
    outcome: [
      ...(computer ? [{ ...muted(computer), roomy: true as const }] : []),
      ...unknown,
      ...(takenOver ? [muted("screen taken over")] : failed ? [failure(steps.length === 1 ? "failed" : `step ${failed.step} failed`)] : []),
    ],
    failed: !!failed && !takenOver,
  };
}

function describeCall(
  name: string,
  input: Record<string, unknown>,
  output: unknown,
  tense: Tense,
  transfer?: TransferProgress,
  operationName?: string,
  polled?: TransferCall,
  namesWorkers = true,
  access?: ChatAccess,
): Described {
  const path = str(input.path);
  const out = isToolRecord(output) ? output : undefined;
  if (out?.type === "unknown_outcome") {
    const base = describeCall(name, input, undefined, tense, transfer, operationName, polled, namesWorkers);
    return { ...base, outcome: [muted("outcome unknown")] };
  }
  if (isMcpCallName(name)) {
    return {
      verb: tense("Used", "Using"),
      argument: mcpCallLabel(input, output),
      code: false,
      outcome: out?.userRequest === "open" ? [muted("waiting for your answer")] : out?.isError === true ? [failure("error")] : [],
      failed: out?.isError === true,
    };
  }
  if (isCliToolName(name)) {
    // The own call of an agent of Your agents: what the agent did, as it reported it.
    const summary = cliToolSummary({ name, input });
    const ended = cliToolOutcome(output);
    return {
      verb: tense(summary.past, summary.present),
      ...(summary.argument ? { argument: summary.argument } : {}),
      code: summary.code,
      outcome: [...(summary.note ? [muted(summary.note)] : []), ...(ended.text ? [failure(ended.text)] : [])],
      failed: ended.failed,
    };
  }
  if (name === "lookup_mcp") {
    const servers = Array.isArray(out?.servers) ? out.servers.filter(isToolRecord) : undefined;
    const tools = (servers ?? []).reduce((sum, server) => sum + (Array.isArray(server.tools) ? server.tools.length : 0), 0);
    const detail = mcpLookupDetail(input);
    const failed = typeof out?.error === "string";
    return {
      verb: tense("Looked up", "Looking up"),
      argument: detail ? `MCP tools: ${detail}` : "MCP tools",
      code: false,
      outcome: failed ? [failure("error")] : servers ? [muted(`${plural(servers.length, "server")}, ${plural(tools, "tool")}`)] : [],
      failed,
    };
  }
  if (name === "list_browser_tools") {
    // The browser tools' lookup: how many it listed.
    const tools = Array.isArray(out?.tools) ? out.tools.length : undefined;
    const detail = mcpLookupDetail(input);
    const failed = typeof out?.error === "string";
    return {
      verb: tense("Looked up", "Looking up"),
      argument: detail ? `browser tools: ${detail}` : "browser tools",
      code: false,
      outcome: failed ? [failure("error")] : tools !== undefined ? [muted(plural(tools, "tool"))] : [],
      failed,
    };
  }
  if (isTransferToolName(name)) {
    const verbs: Record<string, [string, string]> = {
      browser_get_download: ["Copied browser download", "Copying browser download"],
      browser_upload_files: ["Uploaded files to browser", "Uploading files to browser"],
      browser_export_page: ["Exported browser page", "Exporting browser page"],
      copy_file: ["Copied file", "Copying file"],
    };
    const [past, present] = verbs[name]!;
    return { verb: tense(past, present), argument: transferArgument(name, input, output, transfer, namesWorkers), ...transferStarterOutcome(name, input, output, transfer, namesWorkers) };
  }
  switch (name) {
    case "shell":
    case "shell_start": {
      const shell = shellOutcome(output);
      const run = shortRun({}, output, namesWorkers);
      const running = isToolRecord(output) && (output.status === "running" || output.status === "starting");
      return {
        verb: name === "shell" ? tense("Ran", "Running") : tense("Started", "Starting"),
        argument: name === "shell" ? str(shellDescriptionLabel(str(input.description) ?? "")) : str(input.command),
        code: name !== "shell",
        outcome: running && run ? [...shell.outcome, muted(run, { code: true })] : shell.outcome,
        failed: shell.failed,
      };
    }
    case "shell_poll": {
      const shell = shellOutcome(output);
      const waited = out && typeof out.waitedMs === "number" && Number.isFinite(out.waitedMs) && out.waitedMs >= 1000 ? [muted(`waited ${formatElapsed(out.waitedMs)}`)] : [];
      return { verb: tense("Polled", "Polling"), argument: shortRun(input, output, namesWorkers), ...shell, outcome: [...shell.outcome, ...waited] };
    }
    case "shell_write": {
      const shell = shellOutcome(output);
      return { verb: tense("Wrote to", "Writing to"), argument: shortRun(input, output, namesWorkers), ...shell };
    }
    case "shell_cancel": {
      const shell = shellOutcome(output);
      return {
        verb: tense("Cancelled", "Cancelling"),
        argument: shortRun(input, output, namesWorkers),
        outcome: out?.status === "cancelled" ? [] : shell.outcome,
        failed: shell.failed,
      };
    }
    case "edit":
      return { verb: tense("Edited", "Editing"), argument: path };
    case "write":
      return { verb: tense("Wrote", "Writing"), argument: path };
    case "read": {
      let outcome: ToolRowOutcome[] = [];
      if (out?.kind === "image") {
        const width = count(out.width);
        const height = count(out.height);
        outcome = [muted(width !== undefined && height !== undefined ? `image, ${width} × ${height}` : "image")];
      } else if (out) {
        const start = count(out.startLine);
        const end = count(out.endLine);
        const total = count(out.totalLines);
        if (start !== undefined && end !== undefined && total !== undefined)
          outcome = [muted(start <= 1 && end >= total ? plural(total, "line") : `lines ${start}–${end} of ${formatCount(total)}`)];
      }
      return { verb: tense("Read", "Reading"), argument: path, outcome };
    }
    case "grep": {
      const matches = count(out?.matchCount);
      return { verb: tense("Searched", "Searching"), argument: str(input.pattern), outcome: matches !== undefined ? [muted(plural(matches, "match", "matches"))] : [] };
    }
    case "find": {
      const found = count(out?.count);
      return { verb: tense("Found", "Finding"), argument: str(input.pattern) ?? path, outcome: found !== undefined ? [muted(plural(found, "path"))] : [] };
    }
    case "ls": {
      const items = count(out?.count);
      return { verb: tense("Listed", "Listing"), argument: path ?? ".", outcome: items !== undefined ? [muted(plural(items, "item"))] : [] };
    }
    case "web_fetch": {
      const status = count(out?.statusCode);
      return {
        verb: tense("Fetched", "Fetching"),
        argument: str(input.url),
        outcome: status !== undefined ? [{ text: `HTTP ${status}`, tone: status >= 400 ? "failure" : "muted" }] : [],
        failed: status !== undefined && status >= 400,
      };
    }
    case "web_search":
      return {
        verb: tense("Searched the web", "Searching the web"),
        argument: str(input.query),
        code: false,
        outcome: Array.isArray(out?.results) ? [muted(plural(out.results.length, "result"))] : [],
      };
    case "web_read":
      return { verb: tense("Read web page", "Reading web page"), argument: str(input.url), outcome: out?.truncated === true ? [muted("truncated")] : [] };
    case "web_research":
      return {
        verb: tense("Researched the web", "Researching the web"),
        argument: str(input.query),
        code: false,
        outcome: Array.isArray(out?.sources) ? [muted(plural(out.sources.length, "source"))] : [],
      };
    case "transfer_poll": {
      const recorded = recordedTransferOutcome(output, false, polled);
      // The recorded fields first: an absent file name must not replace the fallback.
      return { verb: tense("Checked transfer", "Checking transfer"), ...recorded, argument: recorded.argument ?? operationName ?? shortOperationId(input.operationId) };
    }
    case "transfer_cancel": {
      const recorded = recordedTransferOutcome(output, true);
      return { verb: tense("Transfer cancellation requested", "Requesting transfer cancellation"), ...recorded, argument: recorded.argument ?? operationName ?? shortOperationId(input.operationId) };
    }
    case "wait":
      // A wait still waiting is live: the session sleeps until its wake.
      if (out?.wake_reason === "waiting") return { verb: "Waiting", argument: str(input.reason), code: false };
      return { verb: tense("Waited", "Waiting"), argument: str(input.reason), code: false, outcome: waitOutcome(out) };
    case "switch_worker": {
      const previous = namesWorkers ? str(out?.previous_worker) : undefined;
      const worker = namesWorkers ? (str(out?.worker) ?? str(input.worker)) : undefined;
      // Queued: it waits for its target and switches then (plan 4.5).
      if (out?.outcome === "queued") return { verb: "Worker switch queued", argument: worker, outcome: [muted("queued")] };
      return {
        verb: tense("Switched worker", "Switching worker"),
        argument: previous && worker ? `${previous} → ${worker}` : worker,
        outcome: out?.outcome === "cancelled" ? [muted("cancelled")] : [],
      };
    }
    case "switch_branch": {
      // The conversation's move to another branch.
      const previous = str(out?.previous_branch);
      const branch = str(out?.branch) ?? str(input.branchName);
      // Queued: its new branch is created first; the move waits for the agent's next call.
      if (out?.outcome === "queued") return { verb: "Branch move queued", argument: branch, outcome: [muted("queued")] };
      const created = isToolRecord(out?.created) ? str(out.created.workingTree) : undefined;
      return {
        verb: tense("Moved to branch", "Moving to branch"),
        argument: previous && branch ? `${previous} → ${branch}` : branch,
        outcome: created === "carry" ? [muted("created with carry")] : created === "clean" ? [muted("created clean")] : [],
      };
    }
    case "start_subagent": {
      const status = str(out?.status);
      const bad = status === "failed" || status === "stopped";
      // The model and options the child runs on: the result's, else what the call asked for. An
      // older result names a tier as its model; it reads as it was recorded. The row names the
      // model as the composer's chip does: the transcript looks its ID up.
      const model = str(out?.model) ?? str(input.model);
      const effort = str(out?.effort) ?? (str(out?.model) ? undefined : str(input.effort));
      const { speed, daybreak } = settledRunOptions(runOptionsOf(str(out?.model) ? out : input));
      const options = { ...(speed ? { speed } : {}), ...(daybreak ? { daybreak } : {}) };
      const connection = str(out?.provider) ?? str(input.provider);
      return {
        verb: tense("Started sub-agent", "Starting sub-agent"),
        argument: str(out?.branchName) ?? str(input.branchName) ?? str(input.project),
        outcome: [
          ...(model ? [muted(modelWithEffort(model, effort, options), { model: { id: model, ...(connection ? { connection } : {}), ...(effort ? { effort } : {}), ...options } })] : []),
          ...(status ? [bad ? failure(status) : muted(status)] : []),
        ],
        failed: status === "failed",
      };
    }
    case "show_plan": {
      if (input.path === null || out?.path === null) return { verb: tense("Cleared the shown plan", "Clearing the shown plan") };
      const tasks = count(out?.tasks);
      const completed = count(out?.completed) ?? 0;
      return { verb: tense("Showed plan", "Showing plan"), argument: path, outcome: tasks !== undefined ? [muted(`${completed}/${tasks} done`)] : [] };
    }
    case "update_task_status":
      return {
        verb: tense("Updated plan task", "Updating plan task"),
        argument: str(input.taskId),
        outcome: typeof input.checked === "boolean" && out ? [muted(input.checked ? "checked" : "unchecked")] : [],
      };
    case "request_env_variables": {
      const names = Array.isArray(input.envs) ? input.envs.flatMap((env) => (isToolRecord(env) && str(env.name) ? [env.name as string] : [])) : [];
      const configured = Array.isArray(out?.configured) ? out.configured.length : undefined;
      const member = access ? replierOf(out, access) : null, by = member ? ` by ${member}` : "";
      return {
        verb: tense("Requested env vars", "Requesting env vars"),
        argument: names.join(", ") || undefined,
        // The user may close the request without values, quietly too,
        // and so may the agent that asked, itself.
        outcome: out?.dismissed === true ? [muted(userRequestAgentDismissal(out) ? "dismissed by the agent" : `${out.quiet === true ? "dismissed quietly" : "dismissed"}${by}`)] : configured !== undefined ? [muted(`${configured} configured${by}`)] : [],
      };
    }
    case "dismiss_user_requests": {
      // The agent closes its own open questions and environment requests.
      const dismissed = Array.isArray(out?.dismissed) ? out.dismissed.length : undefined;
      return {
        verb: tense("Dismissed open requests", "Dismissing open requests"),
        argument: str(input.reason),
        code: false,
        outcome: dismissed !== undefined ? [muted(`${plural(dismissed, "request")} dismissed`)] : [],
      };
    }
    case "remove_env": {
      const names = Array.isArray(input.envs) ? input.envs.filter((env): env is string => typeof env === "string") : [];
      return { verb: tense("Removed env vars", "Removing env vars"), argument: names.join(", ") || undefined };
    }
    case "report_platform_bug":
      return { verb: tense("Reported platform bug", "Reporting platform bug"), argument: str(input.title), code: false, outcome: str(out?.severity) ? [muted(out!.severity as string)] : [] };
    case "send_notification":
      // An email, or a push to the user's phone instead: the result says which.
      return {
        verb: tense(out?.delivery === "phone" ? "Phone notification" : "Email notification", "Preparing notification"),
        argument: str(input.subject),
        code: false,
        outcome: out?.status === "not_sent" ? [muted("not sent")] : [],
      };
    case "name_session":
      // A kept name is the user's (or may be): the row shows the name the agent asked for, marked kept.
      return {
        verb: tense("Named the chat", "Naming the chat"),
        argument: str(input.name),
        code: false,
        outcome: out?.status === "kept" ? [muted("name kept")] : [],
      };
    case "confirm_workspace_remediation": {
      const hash = str(out?.commitHash);
      // Whom the confirmation's messages reached; results before it carry none.
      const told = isToolRecord(out?.told) ? count(out.told.sessions) : undefined;
      return {
        verb: tense("Confirmed workspace remediation", "Confirming workspace remediation"),
        argument: str(input.reason),
        code: false,
        outcome: [
          ...(hash ? [muted(remediationHeadLabel(hash), { code: true })] : []),
          ...(told !== undefined ? [muted(`${plural(told, "agent")} told`)] : []),
        ],
      };
    }
    case "recheck_workspace": {
      // What a publication would refuse now, or that it refuses nothing,
      // and whether storage would take it.
      const check = isToolRecord(out?.check) ? out.check : null;
      const refusals = check && Array.isArray(check.refusals) ? check.refusals.length : undefined;
      const markers = check && isToolRecord(check.conflict) && Array.isArray(check.conflict.withMarkers) ? check.conflict.withMarkers.length : 0;
      const storage = isToolRecord(out?.capacity) ? out.capacity.storageAccepts : undefined;
      const parts = [
        ...(refusals ? [muted(plural(refusals, "refusal"))] : []),
        ...(markers ? [muted("conflict markers left")] : []),
        ...(storage === false ? [muted("storage would refuse it")] : storage === null ? [muted("storage's answer unknown")] : []),
      ];
      return {
        verb: tense("Rechecked the workspace", "Rechecking the workspace"),
        code: false,
        outcome: typeof out?.unavailable === "string" ? [failure("check unavailable")]
          : out?.publishable === true ? [muted("publishable")]
          : parts,
      };
    }
    case "ask_user_questions": {
      const questions = Array.isArray(input.questions) ? input.questions.length : 0;
      return { verb: tense("Asked", "Asking"), argument: questions ? plural(questions, "question") : undefined, code: false };
    }
    case "workspace_status":
    case "workspace_publish": {
      const blocked = isToolRecord(out?.blocked);
      return {
        verb: name === "workspace_status" ? tense("Checked workspace", "Checking workspace") : tense("Published workspace", "Publishing workspace"),
        argument: namesWorkers ? str(out?.workerLabel) : undefined,
        outcome: blocked ? [failure("blocked")] : [],
        failed: blocked,
      };
    }
    case "browser_open_tab":
      // A tab in an isolated browser session names it.
      return { verb: tense("Opened browser tab", "Opening browser tab"), argument: str(input.session) ? `${str(input.url) ?? "about:blank"} in ${str(input.session)}` : str(input.url), ...browserOutcome(output) };
    case "browser_create_session":
      return { verb: tense("Created browser session", "Creating browser session"), argument: str(input.name), ...browserOutcome(output) };
    case "browser_list_sessions":
      return { verb: tense("Listed browser sessions", "Listing browser sessions"), ...browserOutcome(output) };
    case "browser_end_session":
      return { verb: tense("Ended browser session", "Ending browser session"), argument: str(input.session), ...browserOutcome(output) };
    case "browser_navigate":
      return { verb: tense("Navigated", "Navigating"), argument: str(input.url), ...browserOutcome(output) };
    case "browser_close_tab":
      return { verb: tense("Closed browser tab", "Closing browser tab"), argument: str(input.tabId), ...browserOutcome(output) };
    case "browser_list_tabs":
      return { verb: tense("Listed browser tabs", "Listing browser tabs"), ...browserOutcome(output) };
    case "browser_list_downloads": {
      // One page of the folder: how many it listed of the files that match.
      const listed = Array.isArray(out?.downloads) ? out.downloads.length : undefined;
      const total = count(out?.total);
      const outcome = browserOutcome(output);
      return {
        verb: tense("Listed browser downloads", "Listing browser downloads"),
        argument: str(input.filename),
        ...outcome,
        outcome: !outcome.failed && listed !== undefined ? [muted(total !== undefined && total > listed ? `${formatCount(listed)} of ${formatCount(total)}` : plural(listed, "file"))] : outcome.outcome,
      };
    }
    case "browser_delete_download": {
      // The file deleted: the result's name, else the one its handle names, and its size.
      const outcome = browserOutcome(output);
      return {
        verb: tense("Deleted browser download", "Deleting browser download"),
        argument: transferFilename(out?.filename) ?? downloadFilename(input.downloadId),
        ...outcome,
        outcome: !outcome.failed && out?.deleted === true && count(out.size) !== undefined ? [muted(formatTransferBytes(out.size as number))] : outcome.outcome,
      };
    }
    case "browser_events": {
      // What the tab reported: the download a page started or finished, by its file, else how many events.
      const outcome = browserOutcome(output);
      const events = eventsSummary(out);
      return {
        verb: tense("Read browser events", typeof input.timeoutMs === "number" ? "Waiting for browser events" : "Reading browser events"),
        argument: events?.file ?? str(input.kind),
        ...outcome,
        ...(!outcome.failed && events ? { outcome: [events.outcome], failed: false } : {}),
      };
    }
    case "browser_read_page":
      return { verb: tense("Read page", "Reading page"), argument: browserTarget(input), ...browserOutcome(output) };
    case "browser_screenshot":
      return { verb: tense("Captured browser", "Capturing browser"), ...browserOutcome(output) };
    case "browser_mouse_click":
      return { verb: tense("Clicked", "Clicking"), argument: browserTarget(input), ...browserOutcome(output) };
    case "browser_hover":
      return { verb: tense("Hovered", "Hovering"), argument: browserTarget(input), ...browserOutcome(output) };
    case "browser_move_mouse":
      return { verb: tense("Moved browser pointer", "Moving browser pointer"), ...browserOutcome(output) };
    case "browser_scroll":
      return { verb: tense("Scrolled", "Scrolling"), argument: str(input.ref) ?? str(input.direction), ...browserOutcome(output) };
    case "browser_form_input":
      return { verb: tense("Set form value", "Setting form value"), argument: browserTarget(input), ...browserOutcome(output) };
    case "browser_fill_secret": {
      // Names and the origin only: the value never reaches the chat.
      const envName = str(input.envName), origin = str(input.expectedOrigin);
      return { verb: tense("Filled secret", "Filling secret"), argument: envName ? `${envName}${origin ? ` → ${origin}` : ""}` : undefined, ...browserOutcome(output) };
    }
    case "browser_keyboard":
      return { verb: tense("Pressed", "Pressing"), argument: Array.isArray(input.keys) ? input.keys.filter((key) => typeof key === "string").join(" ") : undefined, ...browserOutcome(output) };
    case "browser_keyboard_type":
      return { verb: tense("Typed", "Typing"), argument: str(input.text), ...browserOutcome(output) };
    case "browser_wait_for":
      return {
        verb: tense("Waited for page", "Waiting for page"),
        argument: browserTarget(input) ?? str(input.url) ?? str(input.loadState),
        ...browserOutcome(output),
      };
    case "browser_set_viewport": {
      const viewport = input.reset === true ? "window size" : typeof input.width === "number" && typeof input.height === "number" ? `${input.width} × ${input.height}` : undefined;
      return { verb: tense("Resized browser viewport", "Resizing browser viewport"), argument: viewport, ...browserOutcome(output) };
    }
    case "browser_emulate_media":
      return input.reset === true
        ? { verb: tense("Ended browser tab's emulation", "Ending browser tab's emulation"), ...browserOutcome(output) }
        : { verb: tense("Emulated in browser tab", "Emulating in browser tab"), argument: formatBrowserMediaEmulation(input), ...browserOutcome(output) };
    case "browser_run_js":
      return { verb: tense("Ran browser JavaScript", "Running browser JavaScript"), argument: str(input.code), ...browserOutcome(output) };
    case "browser_handle_dialog": {
      // An HTTP sign-in names its secrets and origin only: the values never reach the chat.
      const usernameEnvName = str(input.usernameEnvName), passwordEnvName = str(input.passwordEnvName), origin = str(input.expectedOrigin);
      if (usernameEnvName || passwordEnvName) {
        const outcome = browserOutcome(output);
        return {
          verb: tense("Signed in", "Signing in"),
          argument: `${[usernameEnvName, passwordEnvName].filter(Boolean).join(" / ")}${origin ? ` → ${origin}` : ""}`,
          ...outcome,
          outcome: !outcome.failed && out?.signIn === "rejected" ? [failure("rejected")] : outcome.outcome,
        };
      }
      return { verb: tense("Answered dialog", "Answering dialog"), argument: str(input.decision), ...browserOutcome(output) };
    }
    case "browser_profile": {
      const mode = str(input.mode);
      const [past, present] =
        mode === "start" ? ["Started browser recording", "Starting browser recording"]
        : mode === "stop" ? ["Stopped browser recording", "Stopping browser recording"]
        : ["Checked browser recording", "Checking browser recording"];
      return { verb: tense(past, present), argument: mode === "start" ? (str(input.type) === "trace" ? "Performance trace" : "CPU profile") : undefined, code: false, ...browserOutcome(output) };
    }
    default:
      // A streaming call whose name has not arrived yet.
      if (name === "unknown") return { verb: tense("Called a tool", "Calling a tool") };
      return { verb: tense("Used", "Using"), argument: name, ...(name.startsWith("browser_") ? browserOutcome(output) : {}) };
  }
}

function browserTarget(input: Record<string, unknown>): string | undefined {
  return str(input.ref) ?? str(input.selector) ?? (isToolRecord(input.target) ? str(input.target.ref) ?? str(input.target.selector) ?? str(input.target.text) : undefined) ?? str(input.text);
}

function browserOutcome(output: unknown): { outcome: ToolRowOutcome[]; failed: boolean } {
  if (browserFailed(output)) return { outcome: [failure("failed")], failed: true };
  // A site behind an HTTP sign-in holds the navigation: not a failure.
  if (isToolRecord(output) && output.code === "http_auth_required") return { outcome: [muted("sign-in required")], failed: false };
  return { outcome: [], failed: false };
}

/**
 * A `browser_events` result on its row: the last download its entries report,
 * by its file and state ("download completed"), else a dialog that is open,
 * else how many events it read. Undefined for a result without entries.
 */
function eventsSummary(out: Record<string, unknown> | undefined): { outcome: ToolRowOutcome; file?: string } | undefined {
  if (!out || !Array.isArray(out.entries)) return undefined;
  const entries = out.entries.filter(isToolRecord);
  const download = entries.findLast((entry) => entry.kind === "download");
  const state = typeof download?.state === "string" && /^[a-z_]{1,24}$/.test(download.state) ? download.state : undefined;
  if (download && state) {
    const file = transferFilename(download.filename);
    return { outcome: state === "failed" ? failure("download failed") : muted(`download ${state}`), ...(file ? { file } : {}) };
  }
  if (isToolRecord(out.dialog)) return { outcome: muted("dialog open") };
  return { outcome: muted(entries.length ? plural(entries.length, "event") : "no new events") };
}

function waitOutcome(out: Record<string, unknown> | undefined): ToolRowOutcome[] {
  if (!out || typeof out.wake_reason !== "string") return [];
  const elapsed = typeof out.elapsed_ms === "number" && Number.isFinite(out.elapsed_ms) && out.elapsed_ms >= 0 ? out.elapsed_ms : undefined;
  switch (out.wake_reason) {
    case "waiting":
      return [muted("waiting")];
    case "cancelled":
      return [muted("cancelled")];
    case "resumed":
    case "timer":
      return elapsed !== undefined ? [muted(`resumed after ${formatElapsed(elapsed)}`)] : [muted("resumed")];
    default: {
      // Whose it was stands beside the message or the answer itself: others write in a shared chat too.
      const reason = out.wake_reason === "user_message" ? "message received" : out.wake_reason === "user_reply" ? "reply received" : out.wake_reason.replaceAll("_", " ");
      return [muted(elapsed !== undefined ? `resumed after ${formatElapsed(elapsed)}` : "resumed"), muted(reason)];
    }
  }
}

// ---------------------------------------------------------------------------
// Folded segments and the live header
// ---------------------------------------------------------------------------

/** A count from the outline (untrusted display data): a positive safe integer, else 0. */
function partCount(value: unknown): number {
  return typeof value === "number" && Number.isSafeInteger(value) && value > 0 ? value : 0;
}

/**
 * A folded segment's line: "Worked for 39m 20s", the time from its
 * first item to its last result (`duration`, null when unknown); under a
 * second, "Worked for <1s". `calls` counts the segment's calls by tool name
 * (the outline's `calls`), `orphans` its results without their call, and
 * `notices` its platform notices together with those results. A segment of
 * platform notices alone did no tool work: it counts them, "2 platform notices".
 */
export function segmentLabel(calls: Record<string, number>, orphans: number, notices: number, duration: string | null): string {
  const work = Object.values(isToolRecord(calls) ? calls : {}).reduce((sum: number, value) => sum + partCount(value), 0) + partCount(orphans);
  if (!work) {
    const platform = partCount(notices);
    return platform ? plural(platform, "platform notice") : "No tool calls";
  }
  if (duration === null) return "Worked";
  return `Worked for ${duration === "0s" ? "<1s" : duration}`;
}

/** The live header's count: "1 tool call", "6 tool calls". */
export function toolCallCountLabel(count: number): string {
  return plural(partCount(count), "tool call");
}
