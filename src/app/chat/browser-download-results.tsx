/**
 * The results of the browser's download tools in the transcript: the
 * downloads folder's listing (`browser_list_downloads`), a deletion
 * (`browser_delete_download`) and the events a tab reports (`browser_events`),
 * among them the downloads its pages start. A download's copy into the
 * conversation's files is a transfer, shown with its saved file and Preview
 * (`TransferFilesView`).
 *
 * Results are untrusted display data: a shape these views cannot show uses the
 * raw-JSON fallback, and each view keeps the complete result behind "Complete
 * result".
 */
import type { ReactNode } from "react";
import {
  AlertTriangle,
  Download,
  FolderOpen,
  Globe,
  Info,
  KeyRound,
  MessageSquare,
  MousePointerClick,
  Trash2,
  type LucideIcon,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type { BrowserResult } from "../../../shared/agent-tool-results";
import { InvalidTool, isToolRecord } from "./invalid-tool";
import { savedFileIcon } from "./saved-file-preview";
import { JsonBox, PartDisclosure, PartNote, ResultPanel } from "./tool-code-box";
import { displayText, downloadFilename, formatTransferBytes, transferFilename } from "./transfer-display";
import { clockTime, formatCount } from "./transcript-words";
import { formatConversationTimestamp } from "./utils";

const bytes = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const plural = (n: number, one: string, many = `${one}s`) => `${formatCount(n)} ${n === 1 ? one : many}`;

/** Text a page or a website wrote, on one line and bounded: control and direction-changing characters read as spaces. */
function pageText(value: unknown, max = 200): string | undefined {
  if (typeof value !== "string") return undefined;
  const spaced = Array.from(value.slice(0, max * 4), (char) => {
    const code = char.charCodeAt(0);
    return code < 32 || code === 127 || (code >= 0x202a && code <= 0x202e) || (code >= 0x2066 && code <= 0x2069) ? " " : char;
  }).join("");
  const text = spaced.replace(/\s+/g, " ").trim();
  if (!text) return undefined;
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function CompleteResult({ result }: { result: unknown }) {
  return (
    <PartDisclosure label="Complete result" expansionKey="complete-result">
      <JsonBox value={result} expansionKey="complete-result" />
    </PartDisclosure>
  );
}

// ---------------------------------------------------------------------------
// browser_list_downloads

type ListedDownload = { filename: string; size?: number; modifiedAt?: string };

/** The listing's files, or null when an entry has no name it could show. Older clients may leave out sizes and times. */
function listedDownloads(value: unknown): ListedDownload[] | null {
  if (!Array.isArray(value)) return null;
  const listed: ListedDownload[] = [];
  for (const entry of value) {
    if (!isToolRecord(entry)) return null;
    const filename = transferFilename(entry.filename);
    if (!filename) return null;
    const modifiedAt = typeof entry.modifiedAt === "string" && Number.isFinite(Date.parse(entry.modifiedAt)) ? entry.modifiedAt : undefined;
    listed.push({ filename, ...(bytes(entry.size) ? { size: entry.size } : {}), ...(modifiedAt ? { modifiedAt } : {}) });
  }
  return listed;
}

/** A page of a listing holds at most 100 files; an older client listed the whole folder at once. */
const LISTED_SHOWN = 200;

/**
 * One page of the browser's downloads folder, newest first: each file's name,
 * size and when it was saved. The files are in the browser's folder on the
 * user's machine, not in the conversation's: the agent copies one with
 * `browser_get_download`, and that copy can be previewed.
 */
export function DownloadsListView({ result, toolInput }: { result: BrowserResult; toolInput?: unknown }) {
  const downloads = listedDownloads(result.downloads);
  if (!downloads) return <InvalidTool kind="result" value={result} />;
  const input = isToolRecord(toolInput) ? toolInput : {};
  const filter = pageText(input.filename, 200);
  const total = bytes(result.total) ? Math.max(result.total, downloads.length) : downloads.length;
  const matching = filter ? ` matching “${filter}”` : "";
  const counted = downloads.length === total ? plural(total, "download") : `${formatCount(downloads.length)} of ${plural(total, "download")}`;
  const more = typeof result.nextCursor === "string" && result.nextCursor.length > 0;
  const shown = downloads.slice(0, LISTED_SHOWN);
  return (
    <ResultPanel icon={Download} summary={`Listed ${counted}${matching}`}>
      {downloads.length ? (
        <>
          <PartNote>
            {counted}
            {matching} in the browser's downloads folder, newest first
            {typeof input.cursor === "string" ? " (a later page)" : ""}
          </PartNote>
          <table className="w-full table-fixed border-collapse text-xs leading-[19px]">
            <thead className="sr-only">
              <tr>
                <th scope="col">File</th>
                <th scope="col">Size</th>
                <th scope="col">Saved</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((download, index) => {
                const Icon = savedFileIcon(download.filename);
                const saved = download.modifiedAt ? formatConversationTimestamp(download.modifiedAt) : null;
                return (
                  <tr key={`${download.filename}:${index}`} className="align-top">
                    <td className="py-px pr-3">
                      <span className="flex min-w-0 items-start gap-1.5">
                        <Icon aria-hidden className="mt-[3px] size-3.5 shrink-0 text-muted-foreground" />
                        <span className="min-w-0 font-mono text-[11.5px] text-slate-700 [overflow-wrap:anywhere] dark:text-slate-200">{download.filename}</span>
                      </span>
                    </td>
                    <td className="w-20 whitespace-nowrap py-px pr-3 text-right tabular-nums text-muted-foreground">
                      {download.size !== undefined ? formatTransferBytes(download.size) : null}
                    </td>
                    <td className="w-36 whitespace-nowrap py-px tabular-nums text-muted-foreground">
                      {saved && download.modifiedAt ? (
                        <time dateTime={download.modifiedAt} title={new Date(download.modifiedAt).toLocaleString()}>
                          {saved}
                        </time>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {downloads.length > shown.length ? <PartNote>{plural(downloads.length - shown.length, "more file")} in the complete result</PartNote> : null}
          {more ? <PartNote>Older downloads are on the next page.</PartNote> : null}
        </>
      ) : (
        <PartNote icon={<Download />}>{filter ? `No download's name contains “${filter}”.` : "The browser's downloads folder is empty."}</PartNote>
      )}
      <CompleteResult result={result} />
    </ResultPanel>
  );
}

// ---------------------------------------------------------------------------
// browser_delete_download

/** A download deleted from the browser's folder: which file, and its size. */
export function DeletedDownloadView({ result, toolInput }: { result: BrowserResult; toolInput?: unknown }) {
  const filename = transferFilename(result.filename) ?? (isToolRecord(toolInput) ? downloadFilename(toolInput.downloadId) : undefined);
  const size = bytes(result.size) ? formatTransferBytes(result.size) : undefined;
  return (
    <ResultPanel icon={Trash2} summary={`Deleted ${filename ?? "a download"} from the browser's downloads folder`}>
      <PartNote icon={<Trash2 />}>
        Deleted {filename ? <span className="font-mono text-[11.5px] text-slate-700 dark:text-slate-200">{filename}</span> : "the download"}
        {size ? ` (${size})` : ""} from the browser's downloads folder
      </PartNote>
      <CompleteResult result={result} />
    </ResultPanel>
  );
}

// ---------------------------------------------------------------------------
// browser_events

type EventLine = { icon: LucideIcon; text: string; detail?: string; code?: boolean; tone?: "failure"; time: string | null };

/** One event as a line: what happened and to what, for the kinds a tab reports. */
function eventLine(entry: Record<string, unknown>): EventLine {
  const state = pageText(entry.state, 40);
  const time = clockTime(typeof entry.timestamp === "string" ? entry.timestamp : undefined);
  switch (entry.kind) {
    case "download": {
      const failed = state === "failed";
      const code = failed ? pageText(entry.code, 80) : undefined;
      return {
        icon: Download,
        text: `Download ${state ?? "event"}${code ? ` (${code})` : ""}`,
        detail: transferFilename(entry.filename),
        code: true,
        ...(failed ? { tone: "failure" as const } : {}),
        time,
      };
    }
    case "dialog": {
      const type = pageText(entry.type, 40);
      const what = type === "passkey" ? "Passkey prompt" : type === "http_auth" ? "Sign-in" : type ? `${type[0]!.toUpperCase()}${type.slice(1)} dialog` : "Dialog";
      return {
        icon: type === "passkey" || type === "http_auth" ? KeyRound : MessageSquare,
        text: state ? `${what} ${state}` : what,
        detail: pageText(entry.message) ?? pageText(entry.origin),
        time,
      };
    }
    case "chooser":
      return { icon: FolderOpen, text: state ? `File chooser ${state}` : "File chooser", time };
    case "navigation":
      return { icon: Globe, text: "Navigated", detail: pageText(entry.url, 300), code: true, time };
    case "action": {
      const status = pageText(entry.status, 40) ?? state;
      const code = pageText(entry.code, 80);
      return { icon: MousePointerClick, text: status ? `Action ${status}` : "Action", detail: code, code: !!code, ...(status === "failed" ? { tone: "failure" as const } : {}), time };
    }
    default:
      return { icon: Info, text: pageText(entry.kind, 40) ?? "Event", detail: state, time };
  }
}

/** What waits on the tab when the events were read: a dialog, a passkey prompt, a sign-in, an action. */
function waitingOn(result: BrowserResult): string[] {
  const dialog = isToolRecord(result.dialog) ? pageText(result.dialog.type, 40) : undefined;
  return [
    isToolRecord(result.dialog) ? `A dialog is open${dialog ? ` (${dialog})` : ""}` : null,
    isToolRecord(result.passkeyPrompt) ? "A passkey prompt is open" : null,
    isToolRecord(result.httpAuth) ? `A sign-in for ${pageText(result.httpAuth.origin, 200) ?? "a site"} is waiting` : null,
    isToolRecord(result.pendingAction) ? "An earlier action is still pending" : null,
  ].filter((line): line is string => !!line);
}

/**
 * The events a tab reported (`browser_events`): downloads started, completed
 * or failed, dialogs, file choosers, navigations and actions, each with its
 * time, and what waits on the tab.
 */
export function BrowserEventsView({ result }: { result: BrowserResult }) {
  if (!Array.isArray(result.entries) || !result.entries.every(isToolRecord)) return <InvalidTool kind="result" value={result} />;
  const lines = (result.entries as Record<string, unknown>[]).map(eventLine);
  const waiting = waitingOn(result);
  const summary = lines.length ? plural(lines.length, "browser event") : "No new browser events";
  return (
    <ResultPanel icon={Globe} summary={summary}>
      {lines.length ? (
        <ul className="min-w-0 space-y-px text-xs leading-[19px]">
          {lines.map((line, index) => (
            <EventRow key={index} line={line} />
          ))}
        </ul>
      ) : (
        <PartNote>No new events</PartNote>
      )}
      {waiting.map((line) => (
        <PartNote key={line} icon={<AlertTriangle />} tone="warning">
          {line}
        </PartNote>
      ))}
      {result.truncated === true ? <PartNote>Older events are no longer kept and are left out.</PartNote> : null}
      <CompleteResult result={result} />
    </ResultPanel>
  );
}

function EventRow({ line }: { line: EventLine }): ReactNode {
  const Icon = line.icon;
  return (
    <li className="flex min-w-0 items-start gap-1.5">
      <Icon aria-hidden className={cn("mt-[3px] size-3.5 shrink-0", line.tone === "failure" ? "text-red-600 dark:text-red-400" : "text-muted-foreground")} />
      <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
        <span className={cn(line.tone === "failure" ? "text-red-600 dark:text-red-400" : "text-foreground")}>{line.text}</span>
        {line.detail ? (
          <span className={cn("ml-1.5", line.code ? "font-mono text-[11.5px] text-slate-700 dark:text-slate-200" : "text-muted-foreground")}>{line.detail}</span>
        ) : null}
      </span>
      {line.time ? <time className="shrink-0 tabular-nums text-muted-foreground">{line.time}</time> : null}
    </li>
  );
}

/**
 * The view of a download tool's or events' result, or undefined for the
 * generic browser result view: a refusal or failure, and a result without the
 * fields these views read (`downloads`, `entries`, `deleted`).
 */
export function browserDownloadResultView(result: BrowserResult, toolInput: unknown): ReactNode | undefined {
  if (typeof result.error === "string" || result.status === "Error") return undefined;
  if (result.action === "list_downloads" && result.downloads !== undefined) return <DownloadsListView result={result} toolInput={toolInput} />;
  if (result.action === "delete_download" && result.deleted === true) return <DeletedDownloadView result={result} toolInput={toolInput} />;
  if (result.action === "events" && result.entries !== undefined) return <BrowserEventsView result={result} />;
  return undefined;
}
