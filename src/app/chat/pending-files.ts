import { shortenedFilename, suffixedFilename } from "../../../shared/message-attachments";

export type PendingFileType = "image" | "text" | "binary";

export interface PendingFile {
  draftId: string;
  file: File;
  filename: string;
  mimeType: string;
  type: PendingFileType;
  persistedInOpfs: boolean;
  previewUrl?: string;
  textContent?: string;
}

export interface StoredDraftFileMeta {
  draftId: string;
  originalName: string;
  filename: string;
  mimeType: string;
  type: PendingFileType;
  lastModified: number;
}

export function getPendingFileType(mimeType: string): PendingFileType {
  if (mimeType.startsWith("image/")) return "image";
  if (
    mimeType.startsWith("text/") ||
    mimeType === "application/json" ||
    mimeType === "application/xml" ||
    mimeType === "application/javascript"
  ) {
    return "text";
  }
  return "binary";
}

export function sanitizePendingFilename(name: string): string {
  return shortenedFilename(name.replace(/[^a-z0-9.-]/gi, "-").toLowerCase());
}

/**
 * Returns a unique filename by appending -2, -3, etc. before the extension
 * if the name already exists in the given set.
 */
export function deduplicateFilename(name: string, existingNames: Set<string>): string {
  let free = name;
  for (let counter = 2; existingNames.has(free); counter++) free = suffixedFilename(name, counter);
  return free;
}

/** Every picture that is pasted is called so, and every photo that some phones hand over: it doesn't say which one it is. */
const NO_NAME = /^image(?:-\d+)?\.[a-z0-9]+$/;
/** The names, of the files that a message still lacks (`missing`), that none of `files` takes: a new file is the missing one
 * if it has its name, unless that says nothing. */
export function namesOfMissing(missing: readonly string[], files: readonly File[]): string[] {
  const given = new Set(files.map((file) => sanitizePendingFilename(file.name)));
  return missing.filter((name) => !given.has(name) || NO_NAME.test(name));
}

/** What a file on this device is called: as on the device, or as the text calls it when another file has that name already. */
export function pendingFileLabel(file: PendingFile): string {
  return sanitizePendingFilename(file.file.name) === file.filename ? file.file.name : file.filename;
}

export function revokePendingFilePreview(file: PendingFile): void {
  if (file.previewUrl) {
    URL.revokeObjectURL(file.previewUrl);
  }
}

export function revokePendingFilePreviews(files: PendingFile[]): void {
  for (const file of files) {
    revokePendingFilePreview(file);
  }
}

export function toStoredDraftFileMeta(file: PendingFile): StoredDraftFileMeta {
  return {
    draftId: file.draftId,
    originalName: file.file.name,
    filename: file.filename,
    mimeType: file.mimeType,
    type: file.type,
    lastModified: file.file.lastModified,
  };
}

export async function createPendingFileFromFile(
  file: File,
  options?: {
    draftId?: string;
    filename?: string;
    mimeType?: string;
    type?: PendingFileType;
    persistedInOpfs?: boolean;
  },
): Promise<PendingFile> {
  const mimeType = options?.mimeType ?? file.type;
  const filename = options?.filename ?? sanitizePendingFilename(file.name);
  const type = options?.type ?? getPendingFileType(mimeType);
  const pendingFile: PendingFile = {
    draftId: options?.draftId ?? crypto.randomUUID(),
    file,
    filename,
    mimeType,
    type,
    persistedInOpfs: options?.persistedInOpfs ?? false,
    previewUrl: type === "image" ? URL.createObjectURL(file) : undefined,
  };

  // Preview/inlining is bounded independently of transfer size; large text stays an attachment.
  if (pendingFile.type === "text" && file.size <= 512 * 1024) {
    try {
      pendingFile.textContent = await file.text();
    } catch {
      pendingFile.type = "binary";
      pendingFile.previewUrl = undefined;
      pendingFile.textContent = undefined;
    }
  }

  return pendingFile;
}

export async function createPendingFileFromStoredMeta(file: File, meta: StoredDraftFileMeta): Promise<PendingFile> {
  const restoredFile = new File([file], meta.originalName, {
    type: meta.mimeType,
    lastModified: meta.lastModified,
  });

  return createPendingFileFromFile(restoredFile, {
    draftId: meta.draftId,
    filename: meta.filename,
    mimeType: meta.mimeType,
    type: meta.type,
    persistedInOpfs: true,
  });
}
