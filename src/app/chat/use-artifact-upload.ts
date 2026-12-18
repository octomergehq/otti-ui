import { useCallback, useRef, useState } from "react";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import type { MessageAttachment } from "../../../shared/message-attachments";

const CHUNK_BYTES = 512 * 1024;

type UploadReceipt = { nextOffset: number; state: string; uploaded?: MessageAttachment[] };
/** Where a conversation's uploads go: its owner's route, or with the owner's prompt access a teammate's route through
 * the team that reads it, which writes them in the owner's name. */
function uploadPath(sessionId: string, team: string | null): string {
  const session = encodeURIComponent(sessionId);
  return team ? `/api/teams/${encodeURIComponent(team)}/sessions/${session}/artifacts` : `/api/sessions/${session}/artifacts`;
}
async function chunkRequest(sessionId: string, body: Record<string, unknown>, signal: AbortSignal | undefined, team: string | null): Promise<UploadReceipt> {
  // Every operation is retry-safe: preserve transfer ID, offset and bytes after a lost reply.
  for (let attempt = 0; ; attempt++) {
    try {
      const response = await fetch(uploadPath(sessionId, team), {
        method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal,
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

/**
 * Upload files to a conversation's artifacts folder, in order, and return them
 * as the message's attachments. Repeating it with the same files is safe: each
 * file keeps its transfer identity (in `transfers` and this tab's
 * sessionStorage), so a retry resumes from the bytes the worker acknowledged
 * instead of uploading a second copy. Used by the composers and by New Chat's
 * first-message queue; `team`: a teammate's, with the owner's prompt access.
 */
export async function uploadArtifactFiles(
  sessionId: string,
  files: readonly PendingFile[],
  options: { signal?: AbortSignal; transfers?: Map<string, string>; onProgress?: (progress: ArtifactUploadProgress | null) => void; team?: string | null } = {},
): Promise<MessageAttachment[]> {
  if (files.length === 0) return [];
  if (files.length > 32) throw new Error("Provide between 1 and 32 files");
  const { signal, transfers = new Map<string, string>(), onProgress, team = null } = options;
  const totalBytes = files.reduce((total, file) => total + file.file.size, 0);
  let completedBytes = 0;
  let current: { key: string; transferId: string } | undefined;
  try {
    const uploaded: MessageAttachment[] = [];
    for (const pending of files) {
      const key = await transferKey(sessionId, pending);
      const transferId = transfers.get(key) ?? storedTransfer(key) ?? crypto.randomUUID();
      transfers.set(key, transferId);
      storeTransfer(key, transferId);
      current = { key, transferId };
      const receipt = await chunkRequest(sessionId, { op: "begin", transferId, filename: pending.filename, size: pending.file.size, fileCount: files.length }, signal, team);
      let offset = receipt.nextOffset;
      if (!Number.isSafeInteger(offset) || offset < 0 || offset > pending.file.size) throw new Error("Invalid upload receipt");
      const initialOffset = offset;
      const startedAt = performance.now();
      onProgress?.({ uploadedBytes: completedBytes + offset, totalBytes, filename: pending.filename, draftId: pending.draftId, fileBytes: offset, fileTotal: pending.file.size, bytesPerSecond: null, etaSeconds: null });
      while (offset < pending.file.size) {
        const bytes = new Uint8Array(await pending.file.slice(offset, offset + CHUNK_BYTES).arrayBuffer());
        const sha256 = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), byte => byte.toString(16).padStart(2, "0")).join("");
        const next = await chunkRequest(sessionId, { op: "write", transferId, offset, base64: encodeChunk(bytes), sha256 }, signal, team);
        if (next.nextOffset !== offset + bytes.length) throw new Error("Invalid upload offset receipt");
        offset = next.nextOffset;
        const elapsed = (performance.now() - startedAt) / 1000;
        const bytesPerSecond = elapsed > 0 ? (offset - initialOffset) / elapsed : null;
        onProgress?.({ uploadedBytes: completedBytes + offset, totalBytes, filename: pending.filename, draftId: pending.draftId, fileBytes: offset, fileTotal: pending.file.size, bytesPerSecond, etaSeconds: bytesPerSecond ? (pending.file.size - offset) / bytesPerSecond : null });
      }
      const result = await chunkRequest(sessionId, { op: "finish", transferId }, signal, team);
      if (!result.uploaded?.length) throw new Error("Missing upload completion receipt");
      // Uploads belong to their accepting worker, even when this message
      // chooses another worker at delivery or a retry follows a handoff.
      uploaded.push(...result.uploaded.map(({ filename, worker }) => ({ filename, ...(worker ? { worker } : {}) })));
      completedBytes += pending.file.size;
      current = undefined;
    }
    return uploaded;
  } finally {
    if (signal?.aborted && current) {
      // Do not abort the cancellation itself. An unavailable owner may retain a partial file.
      try {
        await chunkRequest(sessionId, { op: "cancel", transferId: current.transferId }, undefined, team);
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
 */
export function useArtifactUpload(options?: { draftScope?: DraftScope; initialStoredFiles?: StoredDraftFileMeta[]; team?: string | null }) {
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
  const cancelUpload = useCallback(() => activeUpload.current?.abort(), []);
  const team = options?.team ?? null;

  /** Upload the pending files to a conversation; repeating it with the same files is safe. */
  const uploadFiles = useCallback(
    async (sessionId: string): Promise<MessageAttachment[]> => {
      if (pendingFiles.length === 0) return [];
      if (activeUpload.current) throw new Error("An upload is already in progress");
      const controller = new AbortController();
      activeUpload.current = controller;
      setIsUploading(true);
      try {
        return await uploadArtifactFiles(sessionId, pendingFiles, { signal: controller.signal, transfers: transfers.current, onProgress: setUploadProgress, team });
      } finally {
        activeUpload.current = null;
        setIsUploading(false);
        setUploadProgress(null);
      }
    },
    [pendingFiles, team],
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
