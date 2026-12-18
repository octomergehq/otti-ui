import type { TransferProgress } from "../../../shared/artifact-transfer-progress";
import { isToolRecord } from "../../../shared/tool-display-data";
import type { WorkerFileOrigin } from "../../../shared/worker-file-reference";

/**
 * Display helpers for file transfers: `browser_get_download`,
 * `browser_upload_files`, `browser_export_page` and `copy_file`. Persisted
 * results and live records are untrusted display data: only bounded,
 * recognized fields are read, and callers keep the raw JSON.
 */

/** Tools whose call can start a durable transfer. */
export const TRANSFER_TOOL_NAMES = ["browser_get_download", "browser_upload_files", "browser_export_page", "copy_file"] as const;

export function isTransferToolName(name: unknown): boolean {
  return typeof name === "string" && (TRANSFER_TOOL_NAMES as readonly string[]).includes(name);
}

export function displayText(value: unknown): string | undefined {
  return typeof value === "string" && value.length > 0 && value.length <= 1024 && !/[\u0000-\u001f\u007f\u202a-\u202e\u2066-\u2069]/u.test(value) ? value : undefined;
}
export function transferFilename(value: unknown): string | undefined {
  const text = displayText(value);
  return text && text !== "." && text !== ".." && !/[\\/]/.test(text) ? text : undefined;
}
function base64urlText(value: string): string | undefined {
  if (!/^[A-Za-z0-9_-]+$/.test(value)) return undefined;
  try {
    const binary = atob(value.replaceAll("-", "+").replaceAll("_", "/"));
    if (btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "") !== value) return undefined;
    return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(binary, char => char.charCodeAt(0)));
  } catch { return undefined; }
}
/** The file a download handle names: the browser's own handle (the name in
 * base64url), or the one the server scopes to a browser, `<scope>.<base64url
 * of the browser's handle>`. */
export function downloadFilename(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > 2048) return undefined;
  const scoped = /^[0-9a-f]{24}\.([A-Za-z0-9_-]+)$/.exec(value);
  const native = scoped ? base64urlText(scoped[1]!) : value;
  const name = native === undefined ? undefined : base64urlText(native);
  return name === undefined ? undefined : transferFilename(name);
}

const BYTE_UNITS = [[1e9, "GB"], [1e6, "MB"], [1e3, "KB"]] as const;
function byteUnit(bytes: number): readonly [number, string] {
  return BYTE_UNITS.find(([size]) => bytes >= size) ?? [1, "B"];
}
export function formatTransferBytes(bytes: number): string {
  const [unit, name] = byteUnit(bytes);
  return `${unit === 1 ? bytes : (bytes / unit).toFixed(1)} ${name}`;
}
/** "25.2 of 79.9 MB": both amounts in the unit of the total; "25.2 MB" without a total. */
export function formatTransferAmount(acknowledged: number, total: number | null): string {
  if (total === null) return formatTransferBytes(acknowledged);
  const [unit, name] = byteUnit(total);
  const amount = (bytes: number) => (unit === 1 ? String(bytes) : (bytes / unit).toFixed(1));
  return `${amount(acknowledged)} of ${amount(total)} ${name}`;
}
/** "32s left", "4m 10s left", "1h 5m left". */
export function formatTimeLeft(seconds: number): string {
  const total = Math.max(0, Math.ceil(seconds));
  if (total < 60) return `${total}s left`;
  if (total < 3600) return `${Math.floor(total / 60)}m ${total % 60}s left`;
  return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m left`;
}
/** A transfer's operation id as a person reads it: `13255741` for `agent:13255741…` (64 hex digits); the full id is in "Transfer details" and tooltips. */
export function shortOperationId(value: unknown): string | undefined {
  const id = typeof value === "string" && value.trim() ? value : undefined;
  if (!id) return undefined;
  const hex = /^[a-z-]+:([0-9a-f]{8})[0-9a-f]{8,}$/i.exec(id);
  return hex ? hex[1] : id.length > 24 ? `${id.slice(0, 24)}…` : id;
}

/** "500 ms", "5 s", "1.5 s": a wait an agent asked for. */
export function formatWaitMs(ms: number): string {
  if (ms < 1000) return `${ms} ms`;
  const seconds = ms / 1000;
  return `${Number.isInteger(seconds) ? seconds : seconds.toFixed(1)} s`;
}

/** The running part of a transfer's line: "25.2 of 79.9 MB · 1.7 MB/s · 32s left". */
export function transferProgressText(transfer: TransferProgress, options: { speed?: boolean } = {}): string {
  return [
    formatTransferAmount(transfer.acknowledged, transfer.total),
    options.speed && transfer.bytesPerSecond !== null ? `${formatTransferBytes(transfer.bytesPerSecond)}/s` : undefined,
    transfer.etaSeconds !== null ? formatTimeLeft(transfer.etaSeconds) : undefined,
  ].filter(Boolean).join(" · ");
}
/** The fraction done (0..1), or null while the size is unknown. */
export function transferFraction(transfer: TransferProgress): number | null {
  return transfer.total ? Math.min(1, transfer.acknowledged / transfer.total) : transfer.total === 0 ? 1 : null;
}

const bytes = (value: unknown): value is number => typeof value === "number" && Number.isSafeInteger(value) && value >= 0;
const positive = (value: unknown) => value === null || typeof value === "number" && Number.isFinite(value) && value >= 0;
export function isTransferProgress(value: unknown): value is TransferProgress {
  if (!isToolRecord(value)) return false;
  return !!displayText(value.operationId) && !!displayText(value.filename)
    && bytes(value.acknowledged) && (value.total === null || bytes(value.total) && value.total >= value.acknowledged)
    && ["running", "completed", "failed", "cancelled"].includes(value.state as string)
    && ["direction", "source", "destination", "updatedAt"].every(key => !!displayText(value[key]))
    && Number.isFinite(Date.parse(value.updatedAt as string))
    && positive(value.bytesPerSecond) && positive(value.etaSeconds)
    && (value.cancelRequested === undefined || typeof value.cancelRequested === "boolean")
    && (value.error === undefined || typeof value.error === "string")
    && ["sessionId", "toolCallId", "transferId", "resumeOperationId"].every(key => value[key] === undefined || !!displayText(value[key]));
}

export function validBrowserTransferResult(value: unknown, depth = 0): boolean {
  if (depth > 3 || !isToolRecord(value)) return false;
  for (const key of ["filename", "path", "destination", "workerLabel", "sha256"]) {
    if (value[key] !== undefined && !displayText(value[key])) return false;
  }
  if (value.filename !== undefined && !transferFilename(value.filename)) return false;
  if (value.size !== undefined && !bytes(value.size)) return false;
  for (const key of ["files", "artifacts"]) {
    if (value[key] !== undefined && (!Array.isArray(value[key]) || value[key].length > 100 || !value[key].every(entry => isToolRecord(entry) && validBrowserTransferResult(entry, depth + 1)))) return false;
  }
  return true;
}

/**
 * A file a transfer names, for the chat to show and open: a file a browser
 * transfer saved into the conversation's artifacts folder (a download's copy,
 * a page export's file), or a file an upload sent from the worker to the
 * browser.
 */
export type TransferFile = {
  /** The file as its result or call names it: `$OTTI_ROOT/artifacts/<conversation>/<file>`, or an upload's path as the agent wrote it (maybe relative to its working directory). */
  path: string;
  /** The name it reads as: a download's own name (`report.pdf`), an upload's file name. */
  name: string;
  size?: number;
  sha256?: string;
  /** The worker that holds it, when its result names one. */
  worker?: { label: string; resourceId: string };
  /** Its place in a conversation's artifacts folder, which the chat can also read on `worker`. */
  artifact?: { sessionId: string; filename: string };
  /** The step whose worker and working directory read its path (an upload's call), when not the part's that shows it. */
  origin?: WorkerFileOrigin;
  /** The remote an upload read it on (its call's `worker`), whose files the chat doesn't read. */
  remote?: string;
};

/** The call that started a transfer, as the transcript recorded it: what a poll's or a notice's files are read with. */
export type TransferCall = { name: string; input: unknown; origin?: WorkerFileOrigin | null };

/** The tools whose results name files they saved into the conversation's artifacts. */
const SAVING_TOOLS = ["browser_get_download", "browser_export_page"];

/**
 * The name a saved copy reads as: the file's own name. The server names each
 * copy `<16 hex digits of its operation>-<name>` (product-browser.ts), so that
 * two downloads of the same name never replace each other.
 */
export function savedFileName(filename: string): string {
  return /^[0-9a-f]{16}-(.+)$/.exec(filename)?.[1] ?? filename;
}

/** A saved copy's path: `$OTTI_ROOT/artifacts/<conversation>/<file>`. */
const ARTIFACT_PATH = /^\$OTTI_ROOT\/artifacts\/([^/]+)\/([^/]+)$/;
/** The same under the retired root `$R5D_ROOT`, in results of history: the file still shows by its name and size, with
 * no Preview or Download (a clean cut). */
const RETIRED_ARTIFACT_PATH = /^\$R5D_ROOT\/artifacts\/([^/]+)\/([^/]+)$/;

function savedFile(entry: unknown): TransferFile | undefined {
  if (!isToolRecord(entry)) return undefined;
  const path = displayText(entry.path);
  const current = path ? ARTIFACT_PATH.exec(path) : null;
  const match = current ?? (path ? RETIRED_ARTIFACT_PATH.exec(path) : null);
  const filename = match ? transferFilename(match[2]) : undefined;
  const sessionId = match ? transferFilename(match[1]) : undefined;
  if (!path || !filename || !sessionId) return undefined;
  const worker = isToolRecord(entry.worker) ? entry.worker : undefined;
  const label = displayText(worker?.label);
  const resourceId = displayText(worker?.resourceId);
  return {
    path,
    name: savedFileName(filename),
    ...(current ? { artifact: { sessionId, filename } } : {}),
    ...(bytes(entry.size) ? { size: entry.size } : {}),
    ...(typeof entry.sha256 === "string" && /^[a-f0-9]{64}$/i.test(entry.sha256) ? { sha256: entry.sha256 } : {}),
    ...(label && resourceId ? { worker: { label, resourceId } } : {}),
  };
}

/**
 * The files a browser transfer's completed result saved into the
 * conversation's artifacts: a download's copy, a page export's files. Empty
 * for a refusal, a failure, a running transfer and any other result.
 */
export function savedFiles(result: unknown): TransferFile[] {
  if (!isToolRecord(result) || result.type !== "browser" || result.error !== undefined || result.status === "Error") return [];
  if (result.action === "get_download") {
    const file = savedFile(result);
    return file ? [file] : [];
  }
  if (result.action === "export_page" && Array.isArray(result.artifacts))
    return result.artifacts.slice(0, 100).flatMap((entry) => {
      const file = savedFile(entry);
      return file ? [file] : [];
    });
  return [];
}

/** A file name from the end of a path as an agent wrote it. */
function baseName(path: string): string | undefined {
  return transferFilename(path.split(/[\\/]/).pop());
}

/** The files an upload's call names (`browser_upload_files`'s `files`), on the worker it read them on: before any result, its paths and names. */
export function uploadSources(input: unknown): TransferFile[] {
  const files = isToolRecord(input) && Array.isArray(input.files) ? input.files.slice(0, 100) : [];
  const remote = isToolRecord(input) ? displayText(input.worker) : undefined;
  return files.flatMap((value) => {
    const path = displayText(value);
    const name = path ? baseName(path) : undefined;
    return path && name ? [{ path, name, ...(remote ? { remote } : {}) }] : [];
  });
}

/** A completed upload's result: the files the browser attached, by name and size, in the call's order. */
function completedUpload(result: unknown): Record<string, unknown>[] | undefined {
  if (!isToolRecord(result) || result.type !== "browser" || result.action !== "upload_files" || result.error !== undefined || result.status === "Error") return undefined;
  return Array.isArray(result.files) ? result.files.filter(isToolRecord) : undefined;
}

/**
 * The files an upload sent: its call's paths, with the sizes its completed
 * result reports (matched in order, by name). Empty without a completed
 * upload result.
 */
export function uploadedFiles(input: unknown, result: unknown): TransferFile[] {
  const attached = completedUpload(result);
  if (!attached) return [];
  return uploadSources(input).map((file, index) => {
    const entry = attached[index]?.filename === file.name ? attached[index] : attached.find((candidate) => candidate.filename === file.name);
    return entry && bytes(entry.size) ? { ...file, size: entry.size } : file;
  });
}

/**
 * The files a transfer's completed result names, for the chat to show and
 * open: the files a download or an export saved, else the files an upload
 * sent, which its call (`call`) names. The call's step reads them when the
 * part that shows them is another's, such as a poll's or a notice's.
 */
export function transferFiles(result: unknown, call?: TransferCall): TransferFile[] {
  const origin = call?.origin ?? undefined;
  const withOrigin = (files: TransferFile[]) => (origin ? files.map((file) => ({ ...file, origin })) : files);
  const saved = savedFiles(result);
  if (saved.length) return withOrigin(saved);
  if (call?.name === "browser_upload_files") return withOrigin(uploadedFiles(call.input, result));
  return [];
}

/**
 * The files a finished transfer's notice offers: those its completed result
 * names (`result`, from its live record), else, for an upload that completed
 * without a live record, its call's paths. None for a transfer that failed or
 * was cancelled.
 */
export function finishedTransferFiles(state: string, result: unknown, call?: TransferCall): TransferFile[] {
  if (state !== "completed") return [];
  if (result !== undefined || call?.name !== "browser_upload_files") return transferFiles(result, call);
  const origin = call.origin ?? undefined;
  return uploadSources(call.input).map((file) => (origin ? { ...file, origin } : file));
}

/** What a finished transfer's result names: its files, their size, where they went and their hash. */
export type TransferResultFacts = { names: string[]; size?: number; destination?: string; sha256?: string };

/**
 * The files a transfer tool's call or result names. `result` is a completed
 * browser or copy result; the input supplies names before there is one
 * (upload paths, a download id, an export format, a copied path).
 */
export function transferResultFacts(name: string, input: unknown, result?: unknown): TransferResultFacts | undefined {
  if (!isTransferToolName(name)) return undefined;
  const data = isToolRecord(result) ? result : {};
  const args = isToolRecord(input) ? input : {};
  if (name === "copy_file") {
    const path = displayText(data.path) ?? displayText(data.source) ?? displayText(args.path);
    const filename = path?.split(/[\\/]/).pop();
    return {
      names: filename ? [filename] : [],
      ...(bytes(data.size) ? { size: data.size } : {}),
      ...(displayText(data.to) ?? displayText(args.to) ? { destination: displayText(data.to) ?? displayText(args.to) } : {}),
      ...(typeof data.sha256 === "string" && /^[a-f0-9]{64}$/i.test(data.sha256) ? { sha256: data.sha256 } : {}),
    };
  }
  const entries = Array.isArray(data.artifacts) ? data.artifacts : Array.isArray(data.files) ? data.files : [data];
  // A saved copy reads as the file's own name, without the prefix its artifact name has.
  const saved = SAVING_TOOLS.includes(name);
  const names = entries.slice(0, 100).flatMap(entry => {
    if (!isToolRecord(entry)) return [];
    const filename = transferFilename(entry.filename) ?? (displayText(entry.path)?.split(/[\\/]/).pop());
    return filename ? [saved ? savedFileName(filename) : filename] : [];
  });
  if (!names.length && name === "browser_upload_files" && Array.isArray(args.files)) {
    names.push(...args.files.slice(0, 100).flatMap(file => { const filename = displayText(file)?.split(/[\\/]/).pop(); return filename ? [filename] : []; }));
  }
  if (!names.length && name === "browser_get_download") {
    const filename = downloadFilename(args.downloadId);
    if (filename) names.push(filename);
  }
  const sizes = entries.flatMap(entry => (isToolRecord(entry) && bytes(entry.size) ? [entry.size] : []));
  const size = bytes(data.size) ? data.size : sizes.length ? sizes.reduce((sum, value) => sum + value, 0) : undefined;
  const destination = displayText(data.destination) ?? displayText(data.workerLabel) ?? (isToolRecord(data.worker) ? displayText(data.worker.label) : undefined);
  return {
    names,
    ...(size !== undefined ? { size } : {}),
    ...(destination ? { destination } : {}),
    ...(typeof data.sha256 === "string" && /^[a-f0-9]{64}$/i.test(data.sha256) ? { sha256: data.sha256 } : {}),
  };
}

/** "79.9 MB → laptop": a finished transfer's outcome on its row. */
export function transferOutcomeText(facts: TransferResultFacts | undefined): string | undefined {
  if (!facts) return undefined;
  const text = [facts.size !== undefined ? formatTransferBytes(facts.size) : undefined, facts.destination].filter(Boolean).join(" → ");
  return text || undefined;
}

/** Only recognized, bounded display fields are consumed; the caller retains raw JSON. Without `namesWorkers` (a
 * teammate's read) the destination, a worker or a browser, is left out. */
export function browserTransferDetail(name: string, input: unknown, result?: unknown, options: { namesWorkers?: boolean } = {}): string | undefined {
  if (!["browser_get_download", "browser_upload_files", "browser_export_page"].includes(name)) return undefined;
  const facts = transferResultFacts(name, input, result);
  if (!facts?.names.length) {
    const args = isToolRecord(input) ? input : {};
    return name === "browser_export_page" && displayText(args.format) ? `${args.format} export` : undefined;
  }
  const size = facts.size !== undefined ? ` (${formatTransferBytes(facts.size)})` : "";
  const destination = options.namesWorkers !== false ? facts.destination : undefined;
  return `${facts.names.join(", ")}${size}${destination ? ` → ${destination}` : ""}`;
}
