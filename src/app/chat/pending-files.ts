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
  return name.replace(/[^a-z0-9.-]/gi, "-").toLowerCase();
}

/**
 * Returns a unique filename by appending -2, -3, etc. before the extension
 * if the name already exists in the given set.
 */
export function deduplicateFilename(name: string, existingNames: Set<string>): string {
  if (!existingNames.has(name)) return name;

  const dotIndex = name.lastIndexOf(".");
  const base = dotIndex > 0 ? name.slice(0, dotIndex) : name;
  const ext = dotIndex > 0 ? name.slice(dotIndex) : "";

  let counter = 2;
  while (existingNames.has(`${base}-${counter}${ext}`)) {
    counter++;
  }
  return `${base}-${counter}${ext}`;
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
