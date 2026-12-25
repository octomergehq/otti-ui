/**
 * A tool call's two parts in the transcript: the call with
 * its complete input, and the result with its complete output. The part
 * headers (title, tool name, status, time, menu, branch arrows) live in
 * chat-transcript; this module renders the bodies.
 *
 * Both are untrusted display data: a shape the transcript cannot show uses
 * the raw-JSON fallback, and each body renders inside its own
 * `ToolRenderBoundary`, so a renderer failure stays in its part. Bodies may
 * first arrive shortened by the window (strings cut at 240 characters) and
 * re-render when the complete item loads.
 */
import { Fragment, useId, useMemo, type ReactNode } from "react";
import { ChevronDown, ChevronUp } from "lucide-react";
import { CodeDiff, previewFileChange, useFileChanges, type FileChangeRequest } from "@/app/pierre/code-diff";
import type { FileDiffMetadata } from "@pierre/diffs";
import type { ToolCall } from "../../../shared/conversation";
import type { ToolResultNode } from "../../../shared/agent-tool-results";
import type { StreamingToolCall } from "./use-chat";
import { ChatExpansionScope, useChatExpansion } from "./chat-expansion-state";
import { InvalidTool, isToolRecord, ToolRenderBoundary } from "./invalid-tool";
import { ToolResultView } from "./tool-results";
import { getCreatedFileLanguage, getToolDisplayMeta, resolveShellRemote, resolveShellWorkingDirectory } from "./tool-call-display";
import { CodeBox, DetailList, PartLinkButton, PartNote, RecordFields, StreamingBodyScope, ToolPartScope, useStreamingBody, type CodeRow } from "./tool-code-box";
import { shortShellRunId } from "../../../shared/shell-display";
import { downloadFilename, formatWaitMs, shortOperationId, uploadSources } from "./transfer-display";
import { UploadSourcesView } from "./saved-file-preview";
import { useTransfers } from "./transfer-progress";
import { useNamesWorkers } from "./chat-access";
import { readLines, ToolFileLink } from "./tool-file-link";
import { linksBrowserTab, tabIdField } from "./tool-tab-link";
import { ComputerCallInput } from "./computer-call";
import { COMPUTER_TOOL } from "../../../shared/computer-tool";

export { CodeBox, type CodeBoxProps } from "./tool-code-box";

export type ToolCallBodyProps = {
  call: ToolCall | StreamingToolCall;
  /** The model is still writing the input. */
  partial?: boolean;
  /** The call's result, for facts the input does not hold (a shell call's resolved cwd and worker). */
  result?: ToolResultNode;
  projectId?: string;
};

/** The call part's body: the complete input (command with cwd and worker, file and diff, script, query…). */
export function ToolCallBody({ call, partial = false, result, projectId }: ToolCallBodyProps): ReactNode {
  const id = isToolRecord(call) && typeof call.id === "string" ? call.id : "invalid";
  return (
    <ChatExpansionScope scope={`call-part:${id}`}>
      <ToolRenderBoundary kind="call" value={call} resetKey={result}>
        <StreamingBodyScope streaming={partial}>
          <ToolCallInput call={call} partial={partial} result={result} projectId={projectId} />
        </StreamingBodyScope>
      </ToolRenderBoundary>
    </ChatExpansionScope>
  );
}

const SHELL_FIELDS = ["description", "command", "cwd", "worker", "shell", "interactive", "env", "maskSecrets", "nowait", "wakeOnExit"];

/**
 * The input field of a call that names one file, shown as a link to it (tool-file-link.tsx): the file a read reads
 * (at the lines it read, when it started past the first), the plan show_plan shows or update_task_status updates, the
 * file a copy copies from its source (`from`, else the step's worker). Directories (ls, find, grep) stay text.
 */
function fileField(name: string, input: Record<string, unknown>, output: unknown): ((key: string, value: unknown) => ReactNode) | undefined {
  switch (name) {
    case "read": {
      const lines = readLines(input, output);
      return (key, value) => (key === "path" && typeof value === "string" ? <ToolFileLink path={value} worker={input.worker} {...(lines ? { lines } : {})} /> : undefined);
    }
    case "show_plan":
    case "update_task_status":
      return (key, value) => (key === "path" && typeof value === "string" ? <ToolFileLink path={value} /> : undefined);
    case "copy_file":
      return (key, value) => (key === "path" && typeof value === "string" ? <ToolFileLink path={value} worker={input.from} /> : undefined);
    default:
      return undefined;
  }
}

type FieldView = (key: string, value: unknown) => ReactNode;

/**
 * The fields of a call part that link: a file the call names (`fileField`), else the tab a browser call acts in, its
 * `tabId`, as a link to the tab (tool-tab-link.tsx). Nothing links while the model still writes the call.
 */
function linkedFields(name: string, input: Record<string, unknown>, output: unknown, partial: boolean): FieldView | undefined {
  if (partial) return undefined;
  return fileField(name, input, output) ?? (linksBrowserTab(name, output) ? tabIdField : undefined);
}

function ToolCallInput({ call, partial, result, projectId }: Required<Pick<ToolCallBodyProps, "call" | "partial">> & Pick<ToolCallBodyProps, "result" | "projectId">) {
  // A teammate's read names no worker the result names; the call's own
  // input shows as the agent wrote it.
  const namesWorkers = useNamesWorkers();
  if (!isToolRecord(call) || typeof call.id !== "string" || typeof call.name !== "string") return <InvalidTool kind="call" value={call} />;
  // Validates the fields the transcript reads; a streaming call's input may be partial.
  const meta = getToolDisplayMeta(call as ToolCall, partial ? "streaming" : "completed", undefined, partial);
  if (meta.variant === "invalid" || (call.input !== undefined && !isToolRecord(call.input))) return <InvalidTool kind="call" value={call} />;
  const name: string = call.name;
  // A null field is an option left unused (the tools read null as omitted): it does not show.
  const input: Record<string, unknown> = isToolRecord(call.input) ? Object.fromEntries(Object.entries(call.input).filter(([, value]) => value !== null)) : {};
  const output: unknown = isToolRecord(result) ? result.result : undefined;
  // A computer call without input looks at the screen.
  if (!Object.keys(input).length && name !== COMPUTER_TOOL) return partial ? null : <PartNote>No input</PartNote>;

  switch (name) {
    case "shell":
    case "shell_start": {
      const remote = namesWorkers ? resolveShellRemote(input, output) : typeof input.worker === "string" && input.worker ? input.worker : undefined;
      const cwd = resolveShellWorkingDirectory(input, output) ?? (remote ? `${remote}'s working directory` : projectId ? "project root" : "workspace root");
      const worker = remote ?? (namesWorkers && isToolRecord(output) && typeof output.workerLabel === "string" ? output.workerLabel : undefined);
      const env = isToolRecord(input.env) ? Object.entries(input.env).map(([key, value]) => `${key}=${String(value)}`).join("\n") : undefined;
      return (
        <div className="min-w-0">
          <CodeBox label={typeof input.description === "string" ? input.description : undefined} text={typeof input.command === "string" ? input.command : ""} expansionKey="command" />
          <DetailList
            items={[
              ["cwd", cwd],
              ["worker", worker],
              typeof input.shell === "string" ? ["shell", input.shell] : null,
              input.interactive === true ? ["interactive", "yes"] : null,
              input.nowait === true ? ["wait", "no"] : null,
              input.wakeOnExit === true ? ["wake on exit", "yes"] : null,
              input.maskSecrets === false ? ["mask secrets", "no"] : null,
            ]}
          />
          {env ? <CodeBox className="mt-1.5" label="env" text={env} expansionKey="env" /> : null}
          <Remainder input={input} omit={SHELL_FIELDS} />
        </div>
      );
    }
    case "shell_poll":
    case "shell_write":
    case "shell_cancel": {
      const runId = typeof input.runId === "string" ? input.runId : undefined;
      return (
        <div className="min-w-0">
          {name === "shell_write" && typeof input.data === "string" ? <CodeBox label="stdin" text={input.data} expansionKey="data" /> : null}
          <DetailList
            items={[
              ["run", runId ? <span title={runId}>{shortShellRunId(runId)}</span> : undefined],
              typeof input.stdoutOffset === "number" ? ["stdout offset", String(input.stdoutOffset)] : null,
              typeof input.stderrOffset === "number" ? ["stderr offset", String(input.stderrOffset)] : null,
              typeof input.maxBytes === "number" ? ["max bytes", String(input.maxBytes)] : null,
              typeof input.waitMs === "number" ? ["wait", `up to ${input.waitMs} ms`] : null,
              input.eof === true ? ["eof", "yes"] : null,
              name === "shell_poll" && input.maskSecrets === false
                ? ["mask secrets", "no"]
                : name === "shell_poll" && input.maskSecrets === true
                  ? ["mask secrets", "yes"]
                  : null,
            ]}
          />
          <Remainder input={input} omit={["runId", "data", "stdoutOffset", "stderrOffset", "maxBytes", "waitMs", "eof", "maskSecrets"]} />
        </div>
      );
    }
    case "edit":
      return (
        <div className="min-w-0">
          <EditDiff path={typeof input.path === "string" ? input.path : undefined} edits={input.edits} linked={!partial} worker={input.worker} />
          <Remainder input={input} omit={["path", "edits"]} />
        </div>
      );
    case "write": {
      const path = typeof input.path === "string" ? input.path : undefined;
      const content = typeof input.content === "string" ? input.content : "";
      // The path is a link to the file once the model has written the call (tool-file-link.tsx).
      const pathRow: CodeRow[] = path ? [{ content: partial ? path : <ToolFileLink path={path} worker={input.worker} />, tone: "dim" }] : [];
      return (
        <div className="min-w-0">
          <CodeBox rows={[...pathRow, ...textRows(content)]} expansionKey="content" />
          {!partial && path ? <DetailList items={[["language", getCreatedFileLanguage(path)]]} /> : null}
          <Remainder input={input} omit={["path", "content"]} />
        </div>
      );
    }
    case "browser_run_js":
      return (
        <div className="min-w-0">
          <CodeBox text={typeof input.code === "string" ? input.code : ""} expansionKey="code" />
          <Remainder input={input} omit={["code"]} renderValue={linkedFields(name, input, output, partial)} />
        </div>
      );
    case "browser_get_download":
    case "browser_delete_download": {
      // The file its handle names; the handle itself (a hash and the name in base64) only on hover.
      const filename = downloadFilename(input.downloadId);
      const downloadId = typeof input.downloadId === "string" ? input.downloadId : undefined;
      return (
        <div className="min-w-0">
          <DetailList
            className="mt-0"
            items={[
              ["file", filename],
              ["download id", downloadId ? <span title={downloadId}>{downloadId.length > 16 ? `${downloadId.slice(0, 12)}…` : downloadId}</span> : undefined],
            ]}
          />
          <Remainder input={input} omit={["downloadId"]} />
        </div>
      );
    }
    case "browser_upload_files": {
      // The files it sends, each with Preview, instead of their paths as JSON.
      const files = uploadSources(input);
      return (
        <div className="min-w-0 space-y-1.5">
          {files.length ? <UploadSourcesView files={files} /> : null}
          <Remainder input={input} omit={files.length ? ["files"] : []} renderValue={linkedFields(name, input, output, partial)} />
        </div>
      );
    }
    case "transfer_poll":
    case "transfer_cancel":
      return <TransferOperationInput input={input} />;
    case COMPUTER_TOOL:
      return <ComputerCallInput input={input} output={output} names={namesWorkers} />;
    case "call_mcp": {
      // The server and tool, then the tool's own arguments as its fields.
      const args = isToolRecord(input.arguments) ? input.arguments : undefined;
      return (
        <div className="min-w-0 space-y-1.5">
          <DetailList
            className="mt-0"
            items={[typeof input.server === "string" ? ["server", input.server] : null, typeof input.tool === "string" ? ["tool", input.tool] : null]}
          />
          {args && Object.keys(args).length ? <RecordFields value={args} expansionKey="arguments" /> : null}
          <Remainder input={input} omit={["server", "tool", ...(args ? ["arguments"] : [])]} />
        </div>
      );
    }
    default:
      return <RecordFields value={input} expansionKey="input" renderValue={linkedFields(name, input, output, partial)} />;
  }
}

/**
 * A transfer poll's or cancel's input: the transfer by its file, from the
 * chat's live record, and its operation id short (the whole on hover), as
 * shell polls show their run.
 */
function TransferOperationInput({ input }: { input: Record<string, unknown> }) {
  const transfers = useTransfers();
  const operationId = typeof input.operationId === "string" ? input.operationId : undefined;
  const live = operationId ? transfers.find((transfer) => transfer.operationId === operationId) : undefined;
  const filename = live && !live.filename.startsWith("Preparing ") ? live.filename : undefined;
  const waitMs = typeof input.waitMs === "number" && Number.isFinite(input.waitMs) && input.waitMs >= 0 ? input.waitMs : undefined;
  return (
    <div className="min-w-0">
      <DetailList
        className="mt-0"
        items={[
          ["transfer", filename],
          ["operation", operationId ? <span title={operationId}>{shortOperationId(operationId)}</span> : undefined],
          waitMs !== undefined ? ["wait", `up to ${formatWaitMs(waitMs)}`] : null,
          input.resume === true ? ["resume", "yes"] : null,
        ]}
      />
      <Remainder input={input} omit={["operationId", "waitMs", "resume"]} />
    </div>
  );
}

/** Fields of an input that a dedicated view does not show: shown as label/values so nothing is lost. */
function Remainder({ input, omit, renderValue }: { input: Record<string, unknown>; omit: string[]; renderValue?: FieldView }) {
  const rest = Object.fromEntries(Object.entries(input).filter(([key, value]) => !omit.includes(key) && value !== undefined));
  if (!Object.keys(rest).length) return null;
  return (
    <div className="mt-1.5">
      <RecordFields value={rest} expansionKey="rest" renderValue={renderValue} />
    </div>
  );
}

function textRows(text: string): CodeRow[] {
  if (!text) return [];
  const lines = text.split("\n");
  if (lines.length > 1 && lines[lines.length - 1] === "") lines.pop();
  return lines.map((line) => ({ content: line }));
}

/** An edit's text as a snippet: ending in a newline, so neither side reads as a file that lacks its last one. */
const snippetText = (text: unknown) => (typeof text !== "string" || text === "" ? "" : text.endsWith("\n") ? text : `${text}\n`);

/** The lines of a snippet (snippetText). */
const snippetLines = (text: string | null) => (text ? text.split("\n").length - 1 : 0);

/** Rows an edit box shows before "Show all N lines", as a code box does, at its line height (px), under the diff's own
 * space above its rows (Pierre's, 8 px). */
const EDIT_DIFF_LINES = 12;
const EDIT_DIFF_LINE_HEIGHT = 19;
const EDIT_DIFF_TOP = 8;
/** Rows a box that shows its first lines draws (a few past what it shows). */
const EDIT_DIFF_PREVIEW_ROWS = EDIT_DIFF_LINES + 4;
/** The code box's background (bg-muted/45 over the page), under the diff's own colours. */
const EDIT_DIFF_BACKGROUND = "color-mix(in oklab, var(--muted) 45%, var(--background))";

/**
 * An edit call's file and its diff, in one box: the path as a dim first line, then each edit as Pierre's diff
 * (src/app/pierre/code-diff.tsx): unified, every line of the edit's text, the words that changed marked, and lines
 * marked + and − rather than numbered (an edit's text is a snippet: it doesn't know the file's line numbers). Code is
 * highlighted by the file's name. A long box shows its first lines and "Show all N lines", as a code box does, the last
 * one it shows fading out (a wrapped line may be cut through); while the model writes the call, all of it. `linked`:
 * the path is a link to the file (tool-file-link.tsx), on `worker` when the call names one; not while the model writes
 * the call. A large edit's diff is computed off the page's main thread (code-diff.tsx): until it is, the edit keeps
 * the height of its longer side and says it is comparing, without "Show all N lines". A box that shows its first lines
 * draws only those (`previewFileChange`): an edit of thousands of lines draws them when "Show all N lines" asks.
 */
function EditDiff({ path, edits, linked = false, worker }: { path?: string; edits: unknown; linked?: boolean; worker?: unknown }) {
  const requests = useMemo(
    (): FileChangeRequest[] =>
      (Array.isArray(edits) ? edits.filter(isToolRecord) : []).map((edit) => ({
        path: path ?? "",
        original: snippetText(edit.oldText),
        modified: snippetText(edit.newText),
        context: Infinity,
      })),
    [path, edits],
  );
  const changes = useFileChanges(requests);
  const [expanded, setExpanded] = useChatExpansion("code-box:diff");
  const streaming = useStreamingBody();
  const id = useId();
  if (!path && !changes.length) return null;
  const several = changes.length > 1;
  const pendingRows = (index: number) => Math.max(snippetLines(requests[index]!.original), snippetLines(requests[index]!.modified));
  const lines = changes.reduce((total, change, index) => total + (change?.unifiedLineCount ?? pendingRows(index)) + (several ? 1 : 0), 0);
  const comparing = changes.some((change) => !change);
  const long = !streaming && lines > EDIT_DIFF_LINES;
  const collapsed = long && !expanded;
  // Collapsed, each edit is drawn with the rows left to show and an edit past them isn't drawn: Pierre lays out every
  // row of a diff it draws, which takes seconds for thousands.
  const drawn: Array<{ change: FileDiffMetadata | null; pendingRows: number }> = [];
  for (let index = 0, left = collapsed ? EDIT_DIFF_PREVIEW_ROWS : Infinity; index < changes.length && left > 0; index++) {
    if (several) left -= 1;
    const change = changes[index] ?? null;
    const rows = Math.max(1, left);
    drawn.push({
      change: change && collapsed ? previewFileChange(change, rows) : change,
      pendingRows: Math.min(pendingRows(index), rows),
    });
    left -= change ? change.unifiedLineCount : pendingRows(index);
  }
  return (
    <div className="min-w-0">
      <div id={id} className="overflow-hidden rounded-lg border border-border bg-muted/45 font-mono text-xs leading-[19px]">
        {path ? (
          <div className="px-3 pt-[9px] pb-1 text-muted-foreground [overflow-wrap:anywhere]">{linked ? <ToolFileLink path={path} worker={worker} /> : path}</div>
        ) : null}
        <div
          className="relative overflow-hidden"
          style={collapsed ? { maxHeight: EDIT_DIFF_TOP + EDIT_DIFF_LINES * EDIT_DIFF_LINE_HEIGHT } : undefined}
        >
          {drawn.map(({ change, pendingRows }, index) => (
            <Fragment key={index}>
              {several ? (
                <div className="px-3 text-muted-foreground">
                  edit {index + 1} of {changes.length}
                </div>
              ) : null}
              <CodeDiff
                fileDiff={change}
                pendingRows={pendingRows}
                lineNumbers={false}
                fontSize={12}
                lineHeight={EDIT_DIFF_LINE_HEIGHT}
                background={EDIT_DIFF_BACKGROUND}
              />
            </Fragment>
          ))}
          {collapsed ? (
            <div
              aria-hidden
              className="pointer-events-none absolute inset-x-0 bottom-0"
              style={{ height: EDIT_DIFF_LINE_HEIGHT, background: `linear-gradient(to bottom, transparent, ${EDIT_DIFF_BACKGROUND})` }}
            />
          ) : null}
        </div>
      </div>
      {long && !comparing ? (
        <PartLinkButton aria-controls={id} aria-expanded={expanded} onClick={() => setExpanded((value) => !value)}>
          {expanded ? <ChevronUp aria-hidden className="size-3" /> : <ChevronDown aria-hidden className="size-3" />}
          {expanded ? "Show fewer lines" : `Show all ${lines.toLocaleString("en-US")} lines`}
        </PartLinkButton>
      ) : null}
    </div>
  );
}

export type ToolResultBodyProps = {
  call?: ToolCall;
  result: ToolResultNode;
  projectId?: string;
  branchName?: string;
  sessionId?: string;
};

/**
 * The result part's body: the complete output, open and flat. For a
 * transfer started by this call, its live card with Cancel transfer while it
 * runs, then its result and "Transfer details".
 */
export function ToolResultBody({ call, result, projectId, branchName, sessionId }: ToolResultBodyProps): ReactNode {
  const id = isToolRecord(result) && typeof result.toolCallId === "string" ? result.toolCallId : "invalid";
  const toolName = isToolRecord(call) && typeof call.name === "string" ? call.name : undefined;
  return (
    <ChatExpansionScope scope={`result-part:${id}`}>
      <ToolRenderBoundary kind="result" value={result}>
        <ToolPartScope>
          <ToolResultView
            toolResult={result}
            projectId={projectId}
            branchName={branchName}
            sessionId={sessionId}
            toolInput={isToolRecord(call) ? call.input : undefined}
            toolName={toolName}
          />
        </ToolPartScope>
      </ToolRenderBoundary>
    </ChatExpansionScope>
  );
}
