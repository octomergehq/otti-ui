import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import { deleteDraftFiles, isOpfsAvailable, readDraftFiles, type DraftScope, writeDraftFile } from "./draft-storage";
import {
  createPendingFileFromFile,
  deduplicateFilename,
  revokePendingFilePreview,
  revokePendingFilePreviews,
  sanitizePendingFilename,
  type PendingFile,
  type StoredDraftFileMeta,
} from "./pending-files";

interface UsePendingFilesOptions {
  draftScope?: DraftScope;
  initialStoredFiles?: StoredDraftFileMeta[];
}

export function usePendingFiles(options?: UsePendingFilesOptions) {
  const rawDraftScope = options?.draftScope;
  const rawInitialStoredFiles = options?.initialStoredFiles;
  const initialStoredFiles = useMemo(() => rawInitialStoredFiles ?? [], [rawInitialStoredFiles]);
  const [pendingFiles, setPendingFiles] = useState<PendingFile[]>([]);
  const [isHydratingDraftFiles, setIsHydratingDraftFiles] = useState(initialStoredFiles.length > 0);
  // Reading back the files another tab's version of the draft names (`syncStoredFiles`).
  const [isSyncingFiles, setIsSyncingFiles] = useState(false);
  /** Counts `syncStoredFiles` calls: a read that a later call (or the draft's own reading back) overtook is dropped. */
  const syncSequence = useRef(0);
  const [opfsReady, setOpfsReady] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const latestPendingFilesRef = useRef<PendingFile[]>([]);
  const stableDraftScopeRef = useRef<DraftScope | undefined>(rawDraftScope);
  const stableInitialStoredFilesRef = useRef<StoredDraftFileMeta[]>(initialStoredFiles);
  const initialStoredFilesKey = useMemo(() => initialStoredFiles.map((file) => file.draftId).join(","), [initialStoredFiles]);
  const draftScopeKey = useMemo(() => {
    if (!rawDraftScope) return "";
    if (rawDraftScope.kind === "chat") {
      return `chat:${rawDraftScope.projectId}:${rawDraftScope.sessionId}`;
    }
    return "new-project";
  }, [rawDraftScope]);

  useEffect(() => {
    stableDraftScopeRef.current = rawDraftScope;
  }, [draftScopeKey, rawDraftScope]);

  useEffect(() => {
    stableInitialStoredFilesRef.current = initialStoredFiles;
  }, [initialStoredFiles, initialStoredFilesKey]);

  useEffect(() => {
    latestPendingFilesRef.current = pendingFiles;
  }, [pendingFiles]);

  useEffect(() => {
    let cancelled = false;
    const sequence = syncSequence.current;

    void (async () => {
      const stableDraftScope = stableDraftScopeRef.current;
      const stableInitialStoredFiles = stableInitialStoredFilesRef.current;
      const available = stableDraftScope ? await isOpfsAvailable() : false;
      if (!cancelled) {
        setOpfsReady(available);
      }

      if (!stableDraftScope || stableInitialStoredFiles.length === 0) {
        if (!cancelled) {
          setIsHydratingDraftFiles(false);
        }
        return;
      }

      const restored = await readDraftFiles(stableDraftScope, stableInitialStoredFiles);
      // Another tab's version of the draft arrived meanwhile: its files replace these (`syncStoredFiles`).
      if (cancelled || sequence !== syncSequence.current) {
        revokePendingFilePreviews(restored.files);
        if (!cancelled) setIsHydratingDraftFiles(false);
        return;
      }

      setPendingFiles(restored.files);
      setIsHydratingDraftFiles(false);
    })();

    return () => {
      cancelled = true;
    };
  }, [draftScopeKey, initialStoredFilesKey]);

  useEffect(() => {
    return () => {
      revokePendingFilePreviews(latestPendingFilesRef.current);
    };
  }, []);

  const addFiles = useCallback(
    async (files: File[], existingFilenames?: string[]): Promise<PendingFile[]> => {
      const newPendingFiles: PendingFile[] = [];
      const stableDraftScope = stableDraftScopeRef.current;

      // Build set of all known filenames for deduplication
      const usedNames = new Set<string>([
        ...latestPendingFilesRef.current.map((f) => f.filename),
        ...(existingFilenames ?? []),
      ]);

      for (const file of files) {
        const baseName = sanitizePendingFilename(file.name);
        const uniqueName = deduplicateFilename(baseName, usedNames);
        usedNames.add(uniqueName);

        const pendingFile = await createPendingFileFromFile(file, { filename: uniqueName });
        if (stableDraftScope && opfsReady) {
          pendingFile.persistedInOpfs = await writeDraftFile(stableDraftScope, pendingFile.draftId, file);
        }
        newPendingFiles.push(pendingFile);
      }

      setPendingFiles((prev) => [...prev, ...newPendingFiles]);
      return newPendingFiles;
    },
    [opfsReady],
  );

  const removeFile = useCallback(
    (index: number): PendingFile | undefined => {
      let removedFile: PendingFile | undefined;
      const stableDraftScope = stableDraftScopeRef.current;

      setPendingFiles((prev) => {
        const file = prev[index];
        removedFile = file;
        if (file) {
          revokePendingFilePreview(file);
        }
        return prev.filter((_, itemIndex) => itemIndex !== index);
      });

      if (stableDraftScope && removedFile?.persistedInOpfs) {
        void deleteDraftFiles(stableDraftScope, [removedFile.draftId]);
      }

      return removedFile;
    },
    [],
  );

  /**
   * Another tab's version of the draft names these files: the
   * files this composer holds that it names stay, the others it names are read back from the draft's storage,
   * and the ones it no longer names go, without deleting them there (the other tab did, or sent them). Files
   * this browser could not store stay: no other tab knows them, and so do files added while the others are read.
   */
  const syncStoredFiles = useCallback((metas: StoredDraftFileMeta[]) => {
    const sequence = ++syncSequence.current;
    const stableDraftScope = stableDraftScopeRef.current;
    const held = latestPendingFilesRef.current;
    const heldIds = new Set(held.map((file) => file.draftId));
    const wanted = new Set(metas.map((meta) => meta.draftId));
    const missing = stableDraftScope ? metas.filter((meta) => !heldIds.has(meta.draftId)) : [];
    const apply = (read: PendingFile[]) => {
      setPendingFiles((previous) => {
        // What the composer holds wins over what was read for the same file.
        const byId = new Map<string, PendingFile>();
        for (const file of [...read, ...previous]) byId.set(file.draftId, file);
        const named = metas.map((meta) => byId.get(meta.draftId)).filter((file): file is PendingFile => !!file);
        const kept = previous.filter((file) => !wanted.has(file.draftId) && (!file.persistedInOpfs || !heldIds.has(file.draftId)));
        for (const file of [...previous, ...read]) if (!named.includes(file) && !kept.includes(file)) revokePendingFilePreview(file);
        return [...named, ...kept];
      });
    };
    if (missing.length === 0) {
      apply([]);
      setIsSyncingFiles(false);
      return;
    }
    setIsSyncingFiles(true);
    void readDraftFiles(stableDraftScope!, missing)
      .catch(() => ({ files: [] as PendingFile[] }))
      .then(({ files }) => {
        if (sequence !== syncSequence.current) {
          revokePendingFilePreviews(files);
          return;
        }
        apply(files);
        setIsSyncingFiles(false);
      });
  }, []);

  const clearFiles = useCallback(async () => {
    const currentFiles = latestPendingFilesRef.current;
    const stableDraftScope = stableDraftScopeRef.current;
    // Files of another tab's version still being read would come back.
    syncSequence.current += 1;
    setIsSyncingFiles(false);
    revokePendingFilePreviews(currentFiles);
    // Gone from the composer at once, so no save in between names them again.
    setPendingFiles([]);

    if (stableDraftScope) {
      await deleteDraftFiles(
        stableDraftScope,
        currentFiles.filter((file) => file.persistedInOpfs).map((file) => file.draftId),
      );
    }
  }, []);

  const openFilePicker = useCallback(() => {
    fileInputRef.current?.click();
  }, []);

  return {
    pendingFiles,
    fileInputRef,
    addFiles,
    removeFile,
    clearFiles,
    syncStoredFiles,
    openFilePicker,
    hasPendingFiles: pendingFiles.length > 0,
    isHydratingDraftFiles,
    isSyncingFiles,
    opfsReady,
  };
}
