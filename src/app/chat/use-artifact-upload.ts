import { createContext, useCallback, useContext, useRef, useState } from "react";
import { apiErrorMessage } from "@/api/api-error";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import { MESSAGE_FILES_MAX, type MessageAttachment } from "../../../shared/message-attachments";
import { isBlockedRefusal } from "../../../shared/chat-session-client";
import { renameArtifactReferences } from "./artifact-reference";

const CHUNK_BYTES = 512 * 1024;

type UploadReceipt = { nextOffset: number; state: string; uploaded?: MessageAttachment[] };
/** Whose route an upload takes (`uploadPath`), and the worker its message goes to: null is the conversation's own. A
 * teammate's goes where the owner lets them prompt, whatever this names. */
type UploadRoute = { team: string | null; workerLabel: string | null };
/** Where a conversation's uploads go: its owner's route, or with the owner's prompt access a teammate's route through
 * the team that reads it, which writes them in the owner's name. */
function uploadPath(sessionId: string, team: string | null): string {
  const session = encodeURIComponent(sessionId);
  return team ? `/api/teams/${encodeURIComponent(team)}/sessions/${session}/artifacts` : `/api/sessions/${session}/artifacts`;
}
async function chunkRequest(sessionId: string, operation: Record<string, unknown>, signal: AbortSignal | undefined, { team, workerLabel }: UploadRoute): Promise<UploadReceipt> {
  const body = JSON.stringify({ ...operation, ...(workerLabel ? { workerLabel } : {}) });
  // Every operation is retry-safe: preserve transfer ID, offset and bytes after a lost reply.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(uploadPath(sessionId, team), {
        method: "POST", headers: { "content-type": "application/json" }, body, signal,
      });
      const value = await response.json();
      if (!response.ok) throw Object.assign(new Error(value.error ?? "Upload failed"), { status: response.status });
      return value as UploadReceipt;
    } catch (error) {
      const status = (error as { status?: number }).status;
      if (signal?.aborted || attempt >= 2 || (status !== undefined && status < 500)) throw error;
    }
  }
}

// draftId is persisted with the immutable OPFS draft blob, not inferred from a filename.
// Samples additionally guard accidental stale/replaced draft data without reading a whole file.
async function transferKey(sessionId: string, pending: PendingFile): Promise<string> {
  const sampleSize = 64 * 1024;
  const samples = await Promise.all([0, Math.max(0, Math.floor(pending.file.size / 2) - sampleSize / 2), Math.max(0, pending.file.size - sampleSize)]
    .map(offset => pending.file.slice(offset, offset + sampleSize).arrayBuffer()));
  const digest = await crypto.subtle.digest("SHA-256", await new Blob(samples).arrayBuffer());
  const fingerprint = Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, "0")).join("");
  return `r5d:artifact-transfer:${JSON.stringify([sessionId, pending.draftId, pending.filename, pending.file.size, pending.file.lastModified, fingerprint])}`;
}
function storedTransfer(key: string): string | undefined {
  try { const value = sessionStorage.getItem(key); return value && /^[a-zA-Z0-9_-]{1,128}$/.test(value) ? value : undefined; } catch { return undefined; }
}
function storeTransfer(key: string, value: string) {
  try { sessionStorage.setItem(key, value); } catch { /* Private mode/quota: mounted-hook retry still works. */ }
}

function encodeChunk(bytes: Uint8Array): string {
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 8192) binary += String.fromCharCode(...bytes.subarray(offset, offset + 8192));
  return btoa(binary);
}

import { type DraftScope } from "./draft-storage";
import { type StoredDraftFileMeta, type PendingFile, type PendingFileType } from "./pending-files";
import { usePendingFiles } from "./use-pending-files";

export { type PendingFile } from "./pending-files";

/** How far an upload is: all of its files, and the one being sent. */
export type ArtifactUploadProgress = {
  uploadedBytes: number;
  totalBytes: number;
  filename: string;
  draftId: string;
  fileBytes: number;
  fileTotal: number;
  bytesPerSecond: number | null;
  etaSeconds: number | null;
};

/** A message's uploaded files. A file gets another name when its worker's folder already has one of that name, which
 * the page doesn't always know: `inText` gives the message's text with the names they have. */
export type UploadedFiles = { attachments: MessageAttachment[]; inText: (text: string) => string };

/** The person cancelled the upload. A request that is cut off fails with the browser's own words ("signal is aborted
 * without reason"), which nobody should read: this takes their place. */
export class UploadCancelledError extends Error {
  constructor() {
    super("The upload was cancelled.");
    this.name = "UploadCancelledError";
  }
}

/** What a composer says when a message wasn't sent or saved. `cancelled`: its person cancelled the upload, which is no
 * error and doesn't look like one. `blocked`: the chat took no message then, which ends (chat-blocked.ts). */
export type SendFailure = { text: string; cancelled: boolean; blocked?: true };
/** Every composer says a failed send or save with this, since its files upload first. */
export function sendFailure(error: unknown, outcome: "sent" | "saved", fallback: string): SendFailure {
  if (error instanceof UploadCancelledError) return { text: `The upload was cancelled, and nothing was ${outcome}.`, cancelled: true };
  return { text: apiErrorMessage(error, fallback), cancelled: false, ...(isBlockedRefusal(error) ? { blocked: true } : {}) };
}

/** The chat's artifacts folder on a worker, as the page has listed it and it still is. A file whose name it doesn't hold
 * uploads there without the server looking the name up on the worker first, which takes a moment for each file. */
export type ListedArtifactsFolder = { workerLabel: string; filenames: readonly string[] };
/** The open chat's (chat.tsx): null while the page doesn't know the folder, as when its worker is away, or while the
 * agent works and may add files to it. */
export const ListedArtifactsFolderContext = createContext<ListedArtifactsFolder | null>(null);

/**
 * Upload files to a conversation's artifacts folder, in order, and return them
 * as the message's attachments. They go to the worker the message goes to
 * (`workerLabel`; null: the conversation's own), so that a message can move
 * the chat off a worker that is offline or was removed, and its files are
 * where the agent continues. Repeating it with the same files is safe: each
 * file keeps its transfer identity (in `transfers` and this tab's
 * sessionStorage), so a retry resumes from the bytes the worker acknowledged
 * instead of uploading a second copy; on another worker it starts again. Used
 * by the composers and by New Chat's first-message queue; `team`: a
 * teammate's, with the owner's prompt access. `kept`: the names of files the
 * message has already. `folder`: the folder as the page knows it.
 * `firstMessage`: the files are the chat's first message's; another message's
 * never take their names. Aborting `signal` rejects with
 * `UploadCancelledError`.
 */
export async function uploadArtifactFiles(
  sessionId: string,
  files: readonly PendingFile[],
  options: {
    signal?: AbortSignal;
    transfers?: Map<string, string>;
    onProgress?: (progress: ArtifactUploadProgress | null) => void;
    team?: string | null;
    workerLabel?: string | null;
    kept?: readonly string[];
    folder?: ListedArtifactsFolder | null;
    firstMessage?: boolean;
  } = {},
): Promise<UploadedFiles> {
  if (files.length === 0) return { attachments: [], inText: (text) => text };
  if (files.length > MESSAGE_FILES_MAX) throw new Error(`A message carries up to ${MESSAGE_FILES_MAX} files.`);
  const { signal, transfers = new Map<string, string>(), onProgress, team = null, workerLabel = null, kept = [], folder = null, firstMessage = false } = options;
  const whose = firstMessage ? { firstMessage: true } : {};
  const route: UploadRoute = { team, workerLabel };
  const listed = folder && (workerLabel === null || workerLabel === folder.workerLabel) ? folder.filenames : null;
  const totalBytes = files.reduce((total, file) => total + file.file.size, 0);
  let completedBytes = 0;
  let current: { key: string; transferId: string } | undefined;
  try {
    const uploaded: MessageAttachment[] = [];
    const renamed = new Map<string, string>();
    for (const pending of files) {
      const key = await transferKey(sessionId, pending);
      const transferId = transfers.get(key) ?? storedTransfer(key) ?? crypto.randomUUID();
      transfers.set(key, transferId);
      storeTransfer(key, transferId);
      current = { key, transferId };
      const otherFiles = [...files.filter((file) => file !== pending).map((file) => file.filename), ...kept];
      const receipt = await chunkRequest(
        sessionId,
        {
          op: "begin", transferId, filename: pending.filename, size: pending.file.size, fileCount: files.length,
          ...(otherFiles.length ? { otherFiles } : {}), ...(listed && !listed.includes(pending.filename) ? { nameFree: true } : {}), ...whose,
        },
        signal,
        route,
      );
      let offset = receipt.nextOffset;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > pending.file.size) throw new Error("Invalid upload receipt");
      const initialOffset = offset;
      const startedAt = performance.now();
      onProgress?.({ uploadedBytes: completedBytes + offset, totalBytes, filename: pending.filename, draftId: pending.draftId, fileBytes: offset, fileTotal: pending.file.size, bytesPerSecond: null, etaSeconds: null });
      while (offset < pending.file.size) {
        const end = Math.min(offset + CHUNK_BYTES, pending.file.size);
        const bytes = new Uint8Array(await pending.file.slice(offset, end).arrayBuffer());
        // A file that the browser lost meanwhile may read as empty instead of failing.
        if (bytes.length !== end - offset) throw new DOMException("The file could not be read.", "NotReadableError");
        const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
        const next = await chunkRequest(sessionId, { op: "write", transferId, offset, base64: encodeChunk(bytes), sha256 }, signal, route);
        if (next.nextOffset !== offset + bytes.length) throw new Error("Invalid upload offset receipt");
        offset = next.nextOffset;
        const elapsed = (performance.now() - startedAt) / 1000;
        const bytesPerSecond = elapsed > 0 ? (offset - initialOffset) / elapsed : null;
        onProgress?.({ uploadedBytes: completedBytes + offset, totalBytes, filename: pending.filename, draftId: pending.draftId, fileBytes: offset, fileTotal: pending.file.size, bytesPerSecond, etaSeconds: bytesPerSecond ? (pending.file.size - offset) / bytesPerSecond : null });
      }
      const result = await chunkRequest(sessionId, { op: "finish", transferId, ...whose }, signal, route);
      const saved = result.uploaded?.[0];
      if (!saved) throw new Error("Missing upload completion receipt");
      // Uploads belong to their accepting worker, wherever the chat runs later.
      uploaded.push({ filename: saved.filename, ...(saved.worker ? { worker: saved.worker } : {}) });
      if (saved.filename !== pending.filename) renamed.set(pending.filename, saved.filename);
      completedBytes += pending.file.size;
      current = undefined;
    }
    return { attachments: uploaded, inText: (text) => renameArtifactReferences(text, renamed) };
  } catch (error) {
    throw signal?.aborted ? new UploadCancelledError() : error;
  } finally {
    if (signal?.aborted && current) {
      // Do not abort the cancellation itself. An unavailable owner may retain a partial file.
      try {
        await chunkRequest(sessionId, { op: "cancel", transferId: current.transferId }, undefined, route);
        // Cancellation pauses the transfer; retain the identity and acknowledged partial bytes.
      } catch { /* Keep the stable ID so a retry can reconcile the owner receipt. */ }
    }
    onProgress?.(null);
  }
}

/**
 * The composer's files: kept locally (and in the draft) until a send uploads
 * them to the conversation that receives the message. The same upload serves
 * an existing chat and the conversation New Chat creates; its failures
 * are reported by the send that started it. `team`: a teammate's composer,
 * which uploads through the team with the owner's prompt access.
 * `firstMessage`: the message is the chat's first one, as a draft that New
 * Chat left there.
 */
export function useArtifactUpload(options?: { draftScope?: DraftScope; initialStoredFiles?: StoredDraftFileMeta[]; team?: string | null; firstMessage?: boolean }) {
  const {
    pendingFiles,
    fileInputRef,
    addFiles,
    removeFile,
    clearFiles,
    syncStoredFiles,
    openFilePicker,
    hasPendingFiles,
    isHydratingDraftFiles,
    isSyncingFiles,
    opfsReady,
  } = usePendingFiles(options);
  const [isUploading, setIsUploading] = useState(false);
  // An automatic reload waits for the upload to finish.
  useReloadHold(isUploading && "uploading");
  const [uploadProgress, setUploadProgress] = useState<ArtifactUploadProgress | null>(null);
  const activeUpload = useRef<AbortController | null>(null);
  const transfers = useRef(new Map<string, string>());
  const folder = useContext(ListedArtifactsFolderContext);
  const cancelUpload = useCallback(() => activeUpload.current?.abort(), []);
  const team = options?.team ?? null;
  const firstMessage = options?.firstMessage === true;

  /** Upload the pending files to a conversation, on the worker their message goes to (null: its own); repeating it with
   * the same files is safe. `kept`: the names of the files the message has already. */
  const uploadFiles = useCallback(
    async (sessionId: string, workerLabel: string | null = null, kept: readonly string[] = []): Promise<UploadedFiles> => {
      if (pendingFiles.length === 0) return uploadArtifactFiles(sessionId, []);
      if (activeUpload.current) throw new Error("An upload is already in progress");
      const controller = new AbortController();
      activeUpload.current = controller;
      setIsUploading(true);
      try {
        return await uploadArtifactFiles(sessionId, pendingFiles, { signal: controller.signal, transfers: transfers.current, onProgress: setUploadProgress, team, workerLabel, kept, folder, firstMessage });
      } finally {
        activeUpload.current = null;
        setIsUploading(false);
        setUploadProgress(null);
      }
    },
    [firstMessage, folder, pendingFiles, team],
  );

  const getTextFiles = useCallback((): Array<{ filename: string; content: string }> => {
    return pendingFiles
      .filter((file): file is PendingFile & { type: PendingFileType; textContent: string } => file.type === "text" && !!file.textContent)
      .map((file) => ({ filename: file.filename, content: file.textContent }));
  }, [pendingFiles]);

  return {
    pendingFiles,
    fileInputRef,
    addFiles,
    removeFile,
    clearFiles,
    syncStoredFiles,
    uploadFiles,
    openFilePicker,
    isUploading,
    uploadProgress,
    cancelUpload,
    hasPendingFiles,
    getTextFiles,
    isHydratingDraftFiles,
    isSyncingFiles,
    opfsReady,
  };
}
