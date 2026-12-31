import { browserTransferDetail, downloadFilename } from "./transfer-display";
import { shortShellRunId, shellRunRemote } from "../../../shared/shell-display";
import { ShellDescription, shellDescriptionLabel } from "../../../shared/shell-description";
import { SHELL_POLL_DEFAULT_WAIT_MS, SHELL_POLL_MAX_WAIT_MS } from "../../../shared/shell-poll";
import { markdownPlainText } from "../../../shared/markdown-text";
import { sameTodo } from "../../../shared/user-todos";
import type { ToolCall } from "../../../shared/conversation";
import { runOptionLabels, runOptionsOf } from "@ricsam/r5d-api/model-options";
import type { StreamingToolCall } from "./use-chat";
import { isToolRecord, isQuestionToolCall, isEnvToolCall } from "../../../shared/tool-display-data";
import { isMcpCallName, mcpCallLabel } from "./mcp-apps/tool-names";
import { cliToolMeta, isCliToolName } from "./cli-tool-display";
import { COMPUTER_TOOL, computerStepWords, readComputerCall } from "../../../shared/computer-tool";

type ToolCallLike = { name: string; input: unknown };

export type ToolDisplayState = "streaming" | "completed";

export type ToolDisplayIcon =
  | "alert-circle"
  | "check-circle"
  | "clipboard-check"
  | "code"
  | "download"
  | "eye"
  | "file-code"
  | "file-text"
  | "flask"
  | "globe"
  | "git-branch"
  | "image"
  | "layers"
  | "mail"
  | "monitor"
  | "pencil"
  | "search"
  | "settings"
  | "terminal"
  | "trash";

export type ToolDisplayVariant = "hidden" | "inline" | "code" | "diff" | "invalid";

export interface ToolDisplayMeta {
  variant: ToolDisplayVariant;
  icon: ToolDisplayIcon;
  label: string;
  detail?: string;
  animateIcon?: boolean;
}

function getToolInputString(toolInput: unknown, key: string): string | undefined {
  if (!toolInput || typeof toolInput !== "object") {
    return undefined;
  }

  const candidate = (toolInput as Record<string, unknown>)[key];
  return typeof candidate === "string" && candidate.length > 0 ? candidate : undefined;
}

function getShortRunId(toolInput: unknown): string | undefined {
  const runId = getToolInputString(toolInput, "runId");
  return runId ? shortShellRunId(runId) : undefined;
}

/** The current shell poll's maximum wait, not its actual elapsed time. */
function getShellPollWaitMs(toolInput: unknown): number | undefined {
  if (!toolInput || typeof toolInput !== "object") return undefined;
  const input = toolInput as Record<string, unknown>;
  const waitMs = input.waitMs ?? SHELL_POLL_DEFAULT_WAIT_MS;
  if (typeof waitMs !== "number" || !Number.isFinite(waitMs)) return undefined;
  return Math.max(0, Math.min(Math.floor(waitMs), SHELL_POLL_MAX_WAIT_MS));
}

function formatWaitDuration(waitMs: number): string {
  if (waitMs < 1_000) return `${waitMs}ms`;
  if (waitMs >= 60_000) {
    const minutes = waitMs / 60_000;
    return `${Number.isInteger(minutes) ? minutes : minutes.toFixed(1)}m`;
  }
  const seconds = waitMs / 1_000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)}s`;
}

function formatShellPollDuration(toolInput: unknown): string {
  const waitMs = getShellPollWaitMs(toolInput);
  if (waitMs === undefined) return "";
  return waitMs === 0 ? " immediately" : ` for up to ${formatWaitDuration(waitMs)}`;
}

/** A finished shell_poll's label from its result, which reports how long the
 * poll actually waited. A current poll whose read reports no wait read at
 * once: it asked for `waitMs: 0`, or it ran before polls could wait. */
export function getShellPollResultLabel(result: { waitedMs?: unknown; receipt?: unknown } | undefined): string | undefined {
  if (!result) return undefined;
  const waitedMs = result.waitedMs;
  if (typeof waitedMs === "number" && Number.isFinite(waitedMs) && waitedMs >= 0)
    return waitedMs < 1_000 ? "Polled shell command" : `Polled shell command for ${Math.round(waitedMs / 1_000)}s`;
  return result.receipt ? "Polled shell command immediately" : "Polled shell command";
}

export function getToolInputFilePath(toolInput: unknown): string | undefined {
  return getToolInputString(toolInput, "path");
}

export function getBrowserScript(toolInput: unknown): string | undefined {
  return getToolInputString(toolInput, "code");
}

function formatBrowserViewport(toolInput: unknown): string | undefined {
  if (!toolInput || typeof toolInput !== "object") return undefined;
  const { reset, width, height } = toolInput as Record<string, unknown>;
  if (reset === true) return "Reset to window size";
  return typeof width === "number" && typeof height === "number" ? `${width} × ${height} CSS px` : undefined;
}

/** A browser_emulate_media call in words: "dark mode, reduced motion", or the user's settings for a reset. */
export function formatBrowserMediaEmulation(toolInput: unknown): string | undefined {
  if (!toolInput || typeof toolInput !== "object") return undefined;
  const { reset, colorScheme, reducedMotion, contrast, forcedColors } = toolInput as Record<string, unknown>;
  if (reset === true) return "the user's settings";
  const words = [
    colorScheme === "dark" ? "dark mode" : colorScheme === "light" ? "light mode" : undefined,
    reducedMotion === "reduce" ? "reduced motion" : reducedMotion === "no-preference" ? "full motion" : undefined,
    contrast === "more" ? "more contrast" : contrast === "no-preference" ? "normal contrast" : undefined,
    forcedColors === "active" ? "forced colors" : forcedColors === "none" ? "no forced colors" : undefined,
  ].filter((word): word is string => !!word);
  return words.length ? words.join(", ") : undefined;
}

/** The remote a shell call ran on: its `worker` argument, or the remote its run id names. */
export function resolveShellRemote(toolInput: unknown, toolResult?: unknown): string | undefined {
  return getToolInputString(toolInput, "worker") ?? shellRunRemote(isToolRecord(toolResult) ? toolResult.runId : undefined);
}

export function resolveShellWorkingDirectory(toolInput: unknown, toolResult?: unknown): string | undefined {
  const resolvedCwd = getToolInputString(toolResult, "cwd")?.trim();
  if (resolvedCwd) return resolvedCwd;

  const requestedCwd = getToolInputString(toolInput, "cwd")?.trim();
  return requestedCwd || undefined;
}

export function getCreatedFileLanguage(filePath?: string): string {
  const ext = filePath?.split(".").pop()?.toLowerCase() ?? "";

  const languageByExtension: Record<string, string> = {
    ts: "typescript",
    tsx: "typescript",
    js: "javascript",
    jsx: "javascript",
    css: "css",
    html: "html",
    json: "json",
    md: "markdown",
    py: "python",
    sql: "sql",
    yaml: "yaml",
    yml: "yaml",
    sh: "shell",
  };

  return languageByExtension[ext] ?? "plaintext";
}

const invalidMeta: ToolDisplayMeta = { variant: "invalid", icon: "alert-circle", label: "Invalid tool call" };

/**
 * String fields consumed by a tool's dedicated label/body, not a global schema
 * for every input. Other fields use the generic JSON view: browser_read_page's
 * query is a locator object, and MCP servers define their own argument types.
 */
const renderedStringFields = new Map<string, readonly string[]>([
  ["read", ["path"]],
  ["write", ["path", "content"]],
  ["edit", ["path"]],
  ["grep", ["path", "pattern"]],
  ["find", ["path", "pattern"]],
  ["ls", ["path"]],
  ["copy_file", ["path", "from", "to", "name"]],
  ["shell", ["description", "command", "worker"]],
  ["shell_start", ["command", "cwd", "worker"]],
  ["shell_poll", ["runId"]],
  ["shell_write", ["runId", "data"]],
  ["shell_cancel", ["runId"]],
  ["transfer_poll", ["operationId"]],
  ["transfer_cancel", ["operationId"]],
  ["browser_list_downloads", ["filename"]],
  ["browser_get_download", ["downloadId"]],
  ["browser_delete_download", ["downloadId"]],
  ["browser_export_page", ["format"]],
  ["browser_open_tab", ["url", "session"]],
  ["browser_create_session", ["name"]],
  ["browser_end_session", ["session"]],
  ["browser_close_tab", ["tabId"]],
  ["browser_navigate", ["url"]],
  ["browser_wait_for", ["ref", "selector", "text", "url", "loadState"]],
  ["browser_read_page", ["ref", "selector", "text"]],
  ["browser_mouse_click", ["ref", "selector", "text"]],
  ["browser_hover", ["ref", "selector", "text"]],
  ["browser_scroll", ["ref", "direction"]],
  ["browser_form_input", ["ref", "selector", "text"]],
  ["browser_fill_secret", ["ref", "envName", "expectedOrigin"]],
  ["browser_handle_dialog", ["decision", "usernameEnvName", "passwordEnvName", "expectedOrigin"]],
  ["browser_keyboard_type", ["text"]],
  ["browser_profile", ["mode", "type"]],
  ["browser_run_js", ["code"]],
  ["wait", ["reason"]],
  ["switch_worker", ["worker"]],
  ["switch_branch", ["branchName", "workingTree", "sourceBranch", "remoteBranch", "reason"]],
  ["start_subagent", ["project", "branchName", "workingTree", "model", "effort", "speed", "provider"]],
  ["web_fetch", ["url"]],
  ["web_search", ["query"]],
  ["web_read", ["url"]],
  ["web_research", ["query"]],
  ["report_platform_bug", ["title"]],
  ["send_notification", ["subject"]],
  ["name_session", ["name"]],
  ["show_plan", ["path"]],
  ["update_task_status", ["taskId"]],
  ["confirm_workspace_remediation", ["reason"]],
  ["dismiss_user_requests", ["reason"]],
  ["lookup_mcp", ["server", "query"]],
  ["call_mcp", ["server", "tool"]],
  ["list_browser_tools", ["query"]],
  ["call_browser_tool", ["tool"]],
]);

/** The to-dos that a list of a user_todos call or its result names, by their words. */
export const todosNamed = (value: unknown): Array<{ text: string } & Record<string, unknown>> => (Array.isArray(value) ? value.flatMap((todo) => (isToolRecord(todo) && typeof todo.text === "string" ? [{ ...todo, text: todo.text }] : [])) : []);
const todoTexts = (value: unknown): string[] => todosNamed(value).map((todo) => todo.text);
/** The details a call of user_todos gave, by the to-do's text as its result names it. */
export function userTodosDetails(input: unknown): ReadonlyMap<string, string> {
  const add = isToolRecord(input) && Array.isArray(input.add) ? input.add : [];
  return new Map(add.flatMap((todo) => (isToolRecord(todo) && typeof todo.text === "string" && typeof todo.details === "string" && todo.details.trim() ? [[todo.text.replace(/\s+/g, " ").trim(), todo.details] as const] : [])));
}
/** What a call of user_todos does, in the words its row starts with, which to-dos it names, and what it does `besides`, each in a
 * few words. Its input has only the IDs of most, and its result what they say, and which of those it adds were on the list
 * already. */
export function userTodosWords(input: unknown, result?: unknown): { did: string; doing: string; argument: string | null; besides: string[] } {
  const asked: Record<string, unknown> = isToolRecord(input) ? input : {}, answered = isToolRecord(result) && result.status === "updated" ? result : null;
  /** How many of the to-dos that it names by their IDs it did something with, and what they say. */
  const acted = (key: string, done: string) => {
    const texts = answered ? todoTexts(answered[done]) : [];
    return { texts, count: answered ? texts.length : Array.isArray(asked[key]) ? asked[key].length : 0 };
  };
  // Those that were deleted before weren't added again.
  const kept = answered ? todoTexts(answered.notAdded) : [], added = todoTexts(asked.add).filter((text) => !kept.some((one) => sameTodo(one, text)));
  const fresh = added.length - (answered ? todoTexts(answered.updated).length : 0);
  const changed = acted("change", "changed"), deleted = acted("delete", "deleted"), done = acted("done", "done"), restored = acted("restore", "restored");
  const ordered = answered ? answered.ordered === true : Array.isArray(asked.order) && asked.order.length > 0;
  const some = (count: number) => (count === 1 ? "a to-do" : `${count} to-dos`);
  const parts = [
    { count: added.length, texts: added, did: fresh < 1 ? "Updated on your list" : added.length === 1 ? "Added to your list" : `Added ${fresh} to your list`, doing: "Adding to your list", besides: "" },
    { count: kept.length, texts: kept, did: "Didn't add again to your list", doing: "Adding to your list", besides: `${kept.length} not added` },
    { ...changed, did: changed.count === 1 ? "Changed on your list" : `Changed ${changed.count} on your list`, doing: "Changing your list", besides: `${changed.count} changed` },
    { ...deleted, did: deleted.count === 1 ? "Deleted from your list" : `Deleted ${deleted.count} from your list`, doing: "Deleting from your list", besides: `${deleted.count} deleted` },
    { ...done, did: !done.texts.length ? `Ticked off ${some(done.count)}` : done.count === 1 ? "Ticked off" : `Ticked off ${done.count}`, doing: `Ticking off ${some(done.count)}`, besides: `${done.count} ticked off` },
    { ...restored, did: restored.count === 1 ? "Put back on your list" : `Put ${restored.count} back on your list`, doing: "Putting back on your list", besides: `${restored.count} put back` },
    { count: ordered ? 1 : 0, texts: [], did: "Reordered your list", doing: "Reordering your list", besides: "reordered" },
  ].filter((part) => part.count > 0);
  const [first, ...more] = parts;
  if (first) return { did: first.did, doing: first.doing, argument: first.texts.length ? first.texts.map(markdownPlainText).join(", ") : null, besides: more.map((part) => part.besides) };
  if (["change", "delete", "done", "restore", "order"].some((key) => Array.isArray(asked[key]) && asked[key].length)) return { did: "Changed nothing on your list", doing: "Changing your list", argument: null, besides: [] };
  return asked.all_chats === true
    ? { did: "Looked up your to-dos in all chats", doing: "Looking up your to-dos in all chats", argument: null, besides: [] }
    : { did: "Looked up your to-dos", doing: "Looking up your to-dos", argument: null, besides: [] };
}

/** Validate rendered fields, not execution requirements: streaming and compact history inputs can be partial. */
function hasRenderableInput(toolCall: ToolCallLike): boolean {
  if (!isToolRecord(toolCall) || typeof toolCall.name !== "string" || !isToolRecord(toolCall.input)) return false;
  const input: Record<string, unknown> = toolCall.input;
  for (const field of renderedStringFields.get(toolCall.name) ?? []) {
    if (input[field] !== undefined && input[field] !== null && typeof input[field] !== "string") return false;
  }
  if (["shell_poll", "shell_write", "shell_cancel"].includes(toolCall.name) && "run_id" in input) return false;
  if ((toolCall.name === "shell" || toolCall.name === "shell_poll") && input.maskSecrets !== undefined && input.maskSecrets !== null && typeof input.maskSecrets !== "boolean") return false;
  if (toolCall.name === "shell" && input.nowait !== undefined && input.nowait !== null && typeof input.nowait !== "boolean") return false;
  if (toolCall.name === "shell" && input.wakeOnExit !== undefined && input.wakeOnExit !== null && typeof input.wakeOnExit !== "boolean") return false;
  if (toolCall.name === "browser_upload_files" && input.files !== undefined && (!Array.isArray(input.files) || !input.files.every(file => typeof file === "string"))) return false;
  if (toolCall.name === "edit" && input.edits !== undefined) {
    if (!Array.isArray(input.edits) || !input.edits.every((edit) => isToolRecord(edit)
      && (edit.oldText === undefined || typeof edit.oldText === "string")
      && (edit.newText === undefined || typeof edit.newText === "string"))) return false;
  }
  if (toolCall.name === "ask_user_questions" && input.questions !== undefined && !Array.isArray(input.questions)) return false;
  if (toolCall.name === "dismiss_user_requests" && input.toolCallIds !== undefined && (!Array.isArray(input.toolCallIds) || !input.toolCallIds.every((id) => typeof id === "string"))) return false;
  if ((toolCall.name === "lookup_mcp" || toolCall.name === "list_browser_tools") && input.tools !== undefined && input.tools !== null && (!Array.isArray(input.tools) || !input.tools.every((name) => typeof name === "string"))) return false;
  return true;
}

/** What a `lookup_mcp` call narrowed its list to, for its row. */
export function mcpLookupDetail(input: unknown): string | undefined {
  if (!isToolRecord(input)) return undefined;
  const tools = Array.isArray(input.tools) ? input.tools.filter((name): name is string => typeof name === "string") : [];
  const parts = [
    typeof input.server === "string" && input.server ? input.server : null,
    tools.length ? tools.slice(0, 3).join(", ") + (tools.length > 3 ? ", …" : "") : null,
    typeof input.query === "string" && input.query.trim() ? `“${input.query.trim()}”` : null,
  ].filter((part): part is string => !!part);
  return parts.length ? parts.join(" · ") : undefined;
}

/**
 * `result` is the call's recorded output, when it has one. An MCP call
 * (`call_mcp`) reads as the server's display name and the tool's title,
 * which only the output carries; before it, as the server and tool its input
 * names.
 */
export function getToolDisplayMeta(toolCall: ToolCallLike, state: ToolDisplayState, error?: string, partialInput = false, result?: unknown): ToolDisplayMeta {
  if (!hasRenderableInput(toolCall) || (error !== undefined && typeof error !== "string")) return invalidMeta;
  // The own call of an agent of Your agents: its tool and what it was given.
  if (isCliToolName(toolCall.name)) return cliToolMeta(toolCall, state === "streaming");
  // Only a streaming input may lack its required label. Malformed persisted
  // calls use the raw-JSON fallback, not the old command-preview format.
  if (toolCall.name === "shell") {
    const input = toolCall.input as Record<string, unknown>;
    // Unsupported fields belong in the raw-JSON fallback, not in the generic
    // remainder as though they were current shell options.
    if (Object.keys(input).some(key => !["description", "command", "interactive", "shell", "worker", "maskSecrets", "nowait", "wakeOnExit"].includes(key))) return invalidMeta;
    const description = input.description;
    if (partialInput ? description !== undefined && typeof description !== "string" : !ShellDescription.safeParse(description).success) return invalidMeta;
  }
  const isStreaming = state === "streaming";
  if (toolCall.name === COMPUTER_TOOL) {
    // Steps still being written are no steps yet; a recorded call has them whole.
    const call = readComputerCall(toolCall.input);
    if (!call && !partialInput) return invalidMeta;
    if (!error)
      return {
        variant: "inline",
        icon: "monitor",
        label: isStreaming ? "Using a computer" : "Used a computer",
        detail: call?.steps.map((step) => computerStepWords(step, isStreaming ? "doing" : "done")).join(", ") || undefined,
        animateIcon: isStreaming,
      };
  }
  const filePath = getToolInputFilePath(toolCall.input);
  if (isMcpCallName(toolCall.name)) {
    const label = mcpCallLabel(toolCall.input, result);
    // The server asked the user for input; the call continues after they answer.
    const awaiting = !!result && typeof result === "object" && (result as { userRequest?: unknown }).userRequest === "open";
    return error
      ? { variant: "inline", icon: "alert-circle", label: `${label} failed`, detail: error, animateIcon: false }
      : awaiting
        ? { variant: "inline", icon: "layers", label, detail: "Waiting for your answer", animateIcon: false }
        : { variant: "inline", icon: "layers", label, animateIcon: isStreaming };
  }
  if (error) return {
    variant: "inline", icon: "alert-circle", label: `${toolCall.name === "write" ? "Write" : toolCall.name === "edit" ? "Edit" : toolCall.name} failed${filePath ? `: ${filePath}` : ""}`,
    detail: error, animateIcon: false,
  };


  switch (toolCall.name) {
    case "transfer_poll":
      return { variant: "inline", icon: "file-text", label: isStreaming ? "Checking transfer" : "Checked transfer", animateIcon: isStreaming };
    case "transfer_cancel":
      return { variant: "inline", icon: "file-text", label: isStreaming ? "Requesting transfer cancellation" : "Transfer cancellation requested", animateIcon: isStreaming };
    case "browser_list_tabs":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Listing browser tabs" : "Listed browser tabs",
        animateIcon: isStreaming,
      };
    case "browser_list_downloads":
      return {
        variant: "inline",
        icon: "download",
        label: isStreaming ? "Listing browser downloads" : "Listed browser downloads",
        detail: getToolInputString(toolCall.input, "filename"),
        animateIcon: isStreaming,
      };
    // A tab's events, among them the downloads its pages start.
    case "browser_events":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Reading browser events" : "Read browser events",
        detail: getToolInputString(toolCall.input, "kind"),
        animateIcon: isStreaming,
      };
    // Isolated browser sessions.
    case "browser_create_session":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Creating browser session" : "Created browser session",
        detail: getToolInputString(toolCall.input, "name"),
        animateIcon: isStreaming,
      };
    case "browser_list_sessions":
      return { variant: "inline", icon: "globe", label: isStreaming ? "Listing browser sessions" : "Listed browser sessions", animateIcon: isStreaming };
    case "browser_end_session":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Ending browser session" : "Ended browser session",
        detail: getToolInputString(toolCall.input, "session"),
        animateIcon: isStreaming,
      };
    case "browser_get_download":
      return {
        variant: "inline",
        icon: "download",
        label: isStreaming ? "Copying browser download" : "Copied browser download",
        detail: browserTransferDetail(toolCall.name, toolCall.input),
        animateIcon: isStreaming,
      };
    case "browser_delete_download":
      return {
        variant: "inline",
        icon: "trash",
        label: isStreaming ? "Deleting browser download" : "Deleted browser download",
        detail: downloadFilename(getToolInputString(toolCall.input, "downloadId")),
        animateIcon: isStreaming,
      };
    case "browser_upload_files":
      return {
        variant: "inline",
        icon: "file-text",
        label: isStreaming ? "Uploading files to browser" : "Uploaded files to browser",
        detail: browserTransferDetail(toolCall.name, toolCall.input),
        animateIcon: isStreaming,
      };
    case "browser_export_page":
      return { variant: "inline", icon: "file-text", label: isStreaming ? "Exporting browser page" : "Exported browser page", detail: browserTransferDetail(toolCall.name, toolCall.input), animateIcon: isStreaming };
    case "browser_open_tab":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Opening browser tab" : "Opened browser tab",
        detail: getToolInputString(toolCall.input, "url"),
        animateIcon: isStreaming,
      };
    case "browser_set_viewport":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Resizing browser viewport" : "Resized browser viewport",
        detail: formatBrowserViewport(toolCall.input),
        animateIcon: isStreaming,
      };
    case "browser_emulate_media":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Emulating browser tab's appearance" : "Emulated browser tab's appearance",
        detail: formatBrowserMediaEmulation(toolCall.input),
        animateIcon: isStreaming,
      };
    case "browser_close_tab":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Closing browser tab" : "Closed browser tab",
        animateIcon: isStreaming,
      };
    case "browser_navigate":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Navigating browser" : "Navigated browser",
        detail: getToolInputString(toolCall.input, "url"),
        animateIcon: isStreaming,
      };
    case "browser_wait_for":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Waiting for page" : "Waited for page",
        detail:
          getToolInputString(toolCall.input, "selector") ??
          getToolInputString(toolCall.input, "text") ??
          getToolInputString(toolCall.input, "url") ??
          getToolInputString(toolCall.input, "loadState"),
        animateIcon: isStreaming,
      };
    case "browser_read_page":
      return { variant: "inline", icon: "eye", label: isStreaming ? "Reading page" : "Read page", animateIcon: isStreaming };
    case "browser_screenshot":
      return { variant: "inline", icon: "eye", label: isStreaming ? "Capturing browser" : "Captured browser", animateIcon: isStreaming };
    case "browser_move_mouse":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Moving browser pointer" : "Moved browser pointer",
        animateIcon: isStreaming,
      };
    case "browser_mouse_click":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Clicking browser" : "Clicked browser",
        detail: getToolInputString(toolCall.input, "ref"),
        animateIcon: isStreaming,
      };
    case "browser_scroll":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Scrolling browser" : "Scrolled browser",
        detail: getToolInputString(toolCall.input, "ref") ?? getToolInputString(toolCall.input, "direction"),
        animateIcon: isStreaming,
      };
    case "browser_form_input":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Setting form value" : "Set form value",
        detail: getToolInputString(toolCall.input, "ref"),
        animateIcon: isStreaming,
      };
    case "browser_fill_secret":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Filling secret" : "Filled secret",
        detail: getToolInputString(toolCall.input, "envName"),
        animateIcon: isStreaming,
      };
    case "browser_keyboard":
    case "browser_keyboard_type":
      return { variant: "inline", icon: "globe", label: isStreaming ? "Typing in browser" : "Typed in browser", animateIcon: isStreaming };
    case "browser_profile": {
      const mode = getToolInputString(toolCall.input, "mode");
      const [running, done] =
        mode === "start" ? ["Starting browser recording", "Started browser recording"]
        : mode === "stop" ? ["Stopping browser recording", "Stopped browser recording"]
        : ["Checking browser recording", "Checked browser recording"];
      const type = getToolInputString(toolCall.input, "type");
      return {
        variant: "inline",
        icon: mode === "stop" ? "file-text" : "globe",
        label: isStreaming ? running : done,
        detail: mode === "start" ? (type === "trace" ? "Performance trace" : "CPU profile") : undefined,
        animateIcon: isStreaming,
      };
    }
    case "browser_run_js":
      return {
        variant: "code",
        icon: "code",
        label: isStreaming ? "Running browser JavaScript" : "Ran browser JavaScript",
        detail: getBrowserScript(toolCall.input),
        animateIcon: isStreaming,
      };
    case "ask_user_questions":
      if (partialInput) return { variant: "hidden", icon: "check-circle", label: "" };
      if (!isQuestionToolCall({ id: "preview", ...toolCall })) return invalidMeta;
      return { variant: "hidden", icon: "check-circle", label: "" };
    case "wait":
      return {
        variant: "inline",
        icon: "check-circle",
        label: "Wait for next check",
        detail: getToolInputString(toolCall.input, "reason"),
        animateIcon: false,
      };
    case "switch_worker":
      return {
        variant: "inline",
        icon: "settings",
        label: isStreaming ? "Switching worker" : "Switch worker",
        detail: getToolInputString(toolCall.input, "worker"),
        animateIcon: isStreaming,
      };
    case "switch_branch":
      // The move to another branch: its target and why.
      return {
        variant: "inline",
        icon: "git-branch",
        label: isStreaming ? "Moving to branch" : "Move to branch",
        detail: getToolInputString(toolCall.input, "branchName"),
        animateIcon: isStreaming,
      };
    case "copy_file": {
      // A copy between this conversation's worker and a remote: `from`
      // is absent for this worker; `to` names the destination.
      const path = getToolInputString(toolCall.input, "path");
      const from = getToolInputString(toolCall.input, "from");
      const to = getToolInputString(toolCall.input, "to");
      return {
        variant: "inline",
        icon: "file-text",
        label: isStreaming ? "Copying file" : "Copied file",
        detail: path ? `${from ? `${from}:` : ""}${path}${to ? ` → ${to}` : ""}` : to,
        animateIcon: isStreaming,
      };
    }
    case "edit":
      return {
        variant: "diff",
        icon: "code",
        label: isStreaming ? "Editing" : "Edited",
        detail: filePath,
        animateIcon: isStreaming,
      };
    case "shell": {
      const description = getToolInputString(toolCall.input, "description");
      return {
        variant: "code",
        icon: "terminal",
        label: isStreaming ? "Running shell command" : "Shell command",
        // One line of at most 40 characters, however long the agent wrote it.
        detail: description === undefined ? undefined : shellDescriptionLabel(description) || undefined,
        animateIcon: isStreaming,
      };
    }
    case "shell_start":
      return {
        variant: "code",
        icon: "terminal",
        label: isStreaming ? "Starting shell command" : "Started shell command",
        detail: getToolInputString(toolCall.input, "command"),
        animateIcon: isStreaming,
      };
    case "shell_poll":
      return {
        variant: "inline",
        icon: "terminal",
        label: `${isStreaming ? "Polling" : "Polled"} shell command${formatShellPollDuration(toolCall.input)}`,
        detail: getShortRunId(toolCall.input),
        animateIcon: isStreaming,
      };
    case "shell_write":
      return {
        variant: "inline",
        icon: "terminal",
        label: isStreaming ? "Writing to shell stdin" : "Wrote to shell stdin",
        detail: getToolInputString(toolCall.input, "data") ?? getShortRunId(toolCall.input),
        animateIcon: isStreaming,
      };
    case "shell_cancel":
      return {
        variant: "inline",
        icon: "terminal",
        label: isStreaming ? "Cancelling shell command" : "Cancelled shell command",
        detail: getShortRunId(toolCall.input),
        animateIcon: isStreaming,
      };
    case "start_subagent":
      return {
        variant: "inline",
        icon: "git-branch",
        label: isStreaming ? "Starting sub-agent" : "Started sub-agent",
        // Another project leads, so the destination reads project · branch · mode, then the model,
        // its options and provider asked for (an older call names a tier as its model).
        detail:
          [
            getToolInputString(toolCall.input, "project"),
            getToolInputString(toolCall.input, "branchName"),
            getToolInputString(toolCall.input, "workingTree"),
            getToolInputString(toolCall.input, "model"),
            getToolInputString(toolCall.input, "effort"),
            ...runOptionLabels(runOptionsOf(toolCall.input)),
            getToolInputString(toolCall.input, "provider"),
          ]
            .filter((part): part is string => part !== undefined)
            .join(" · ") || undefined,
        animateIcon: isStreaming,
      };
    case "write":
      return {
        variant: "code",
        icon: "file-text",
        label: filePath ? `${isStreaming ? "Writing" : "Wrote"} ${filePath}` : isStreaming ? "Writing file" : "Wrote file",
        animateIcon: isStreaming,
      };
    case "web_fetch":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Fetching" : "Fetched",
        detail: getToolInputString(toolCall.input, "url"),
        animateIcon: isStreaming,
      };
    case "web_search":
      return {
        variant: "inline",
        icon: "search",
        label: isStreaming ? "Searching the web" : "Searched the web",
        detail: getToolInputString(toolCall.input, "query"),
        animateIcon: isStreaming,
      };
    case "web_read":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Reading web page" : "Read web page",
        detail: getToolInputString(toolCall.input, "url"),
        animateIcon: isStreaming,
      };
    case "web_research":
      return {
        variant: "inline",
        icon: "globe",
        label: isStreaming ? "Researching the web" : "Researched the web",
        detail: getToolInputString(toolCall.input, "query"),
        animateIcon: isStreaming,
      };
    case "request_env_variables":
      if (!partialInput && !isEnvToolCall({ id: "preview", ...toolCall })) return invalidMeta;
      return {
        variant: "inline",
        icon: "settings",
        label: isStreaming ? "Requesting env vars" : "Requested env vars",
        animateIcon: isStreaming,
      };
    case "remove_env":
      return {
        variant: "inline",
        icon: "settings",
        label: isStreaming ? "Removing env vars" : "Removed env vars",
        animateIcon: isStreaming,
      };
    case "dismiss_user_requests":
      // The agent dismisses its own questions and environment requests.
      return {
        variant: "inline",
        icon: "check-circle",
        label: isStreaming ? "Dismissing open requests" : "Dismissed open requests",
        detail: getToolInputString(toolCall.input, "reason"),
        animateIcon: isStreaming,
      };
    case "read":
      return {
        variant: "inline",
        icon: "file-text",
        label: isStreaming ? "Reading" : "Read",
        detail: filePath,
        animateIcon: isStreaming,
      };
    case "grep":
      return {
        variant: "inline",
        icon: "search",
        label: isStreaming ? "Searching" : "Searched",
        detail: getToolInputString(toolCall.input, "pattern"),
        animateIcon: isStreaming,
      };
    case "find":
      return {
        variant: "inline",
        icon: "search",
        label: isStreaming ? "Finding paths" : "Found paths",
        detail: getToolInputString(toolCall.input, "pattern") ?? filePath,
        animateIcon: isStreaming,
      };
    case "ls":
      return {
        variant: "inline",
        icon: "file-text",
        label: isStreaming ? "Listing" : "Listed",
        detail: filePath,
        animateIcon: isStreaming,
      };
    case "report_platform_bug":
      return {
        variant: "inline",
        icon: "alert-circle",
        label: isStreaming ? "Reporting platform bug" : "Reported platform bug",
        detail: getToolInputString(toolCall.input, "title"),
        animateIcon: isStreaming,
      };
    case "send_notification":
      // An email, or a push to the user's phone instead: the result says which.
      return {
        variant: "inline",
        icon: "mail",
        label: isStreaming ? "Preparing notification" : "Notification",
        detail: getToolInputString(toolCall.input, "subject"),
        animateIcon: isStreaming,
      };
    case "name_session":
      return {
        variant: "inline",
        icon: "pencil",
        label: isStreaming ? "Naming the chat" : "Named the chat",
        detail: getToolInputString(toolCall.input, "name"),
        animateIcon: isStreaming,
      };
    case "user_todos": {
      const { did, doing, argument } = userTodosWords(toolCall.input);
      return { variant: "inline", icon: "clipboard-check", label: isStreaming ? doing : did, detail: argument ?? undefined, animateIcon: isStreaming };
    }
    case "mark_unread":
      return { variant: "inline", icon: "mail", label: isStreaming ? "Marking the chat as unread" : "Marked the chat as unread", animateIcon: isStreaming };
    case "show_plan": {
      // A null path stops showing a plan.
      const path = getToolInputString(toolCall.input, "path");
      return {
        variant: "inline",
        icon: "file-text",
        label: path ? (isStreaming ? "Showing plan" : "Showed plan") : isStreaming ? "Clearing the shown plan" : "Cleared the shown plan",
        detail: path,
        animateIcon: isStreaming,
      };
    }
    case "update_task_status":
      return {
        variant: "inline",
        icon: "check-circle",
        label: isStreaming ? "Updating plan task" : "Updated plan task",
        detail: getToolInputString(toolCall.input, "taskId"),
        animateIcon: isStreaming,
      };
    case "confirm_workspace_remediation":
      return {
        variant: "inline",
        icon: "check-circle",
        label: isStreaming ? "Confirming workspace remediation" : "Confirmed workspace remediation",
        detail: getToolInputString(toolCall.input, "reason"),
        animateIcon: isStreaming,
      };
    case "recheck_workspace":
      return {
        variant: "inline",
        icon: "search",
        label: isStreaming ? "Rechecking the workspace" : "Rechecked the workspace",
        animateIcon: isStreaming,
      };
    case "lookup_mcp":
      return {
        variant: "inline",
        icon: "layers",
        label: isStreaming ? "Looking up MCP tools" : "Looked up MCP tools",
        detail: mcpLookupDetail(toolCall.input),
        animateIcon: isStreaming,
      };
    case "list_browser_tools":
      return {
        variant: "inline",
        icon: "layers",
        label: isStreaming ? "Looking up browser tools" : "Looked up browser tools",
        detail: mcpLookupDetail(toolCall.input),
        animateIcon: isStreaming,
      };
    case "call_browser_tool":
      // A completed call shows as the browser tool call inside it (the chat
      // projection unwraps it); this is a call the model is still writing.
      return {
        variant: "inline",
        icon: "terminal",
        label: isStreaming ? "Using the browser" : "Used the browser",
        detail: getToolInputString(toolCall.input, "tool"),
        animateIcon: isStreaming,
      };
    default:
      // Additional browser controls share the generic preview; unknown persisted tools do not.
      if (!toolCall.name.startsWith("browser_") && !(isStreaming && (toolCall.name as string) === "unknown")
        && !["workspace_status", "workspace_publish"].includes(toolCall.name)) return invalidMeta;
      return {
        variant: "inline",
        icon: "terminal",
        label: isStreaming ? "Running tool" : "Completed tool",
        detail: typeof toolCall.name === "string" && (toolCall.name as string) !== "unknown" ? toolCall.name : undefined,
        animateIcon: isStreaming,
      };
  }
}

export function isToolCallVisible(toolCall: ToolCallLike, state: ToolDisplayState): boolean {
  return getToolDisplayMeta(toolCall, state).variant !== "hidden";
}
