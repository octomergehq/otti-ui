import { useEffect, useLayoutEffect, useMemo, useState } from "react";
import { readWorkerFile, svgDataUrl, workerFileStreamUrl } from "@/lib/worker-file";
import { cachedWorkerFile, sameBytes, wholeCopy, workerFileKey, type WorkerFileCopy, type WorkerFileRequest } from "@/lib/worker-file-cache";

export type WorkerFileFailure = {
  message: string;
  status?: number;
  /** Why a recorded file can't be read, as its content route says (`not_shared`, `owner_offline`, …), or `network`. */
  code?: string;
  /** The reader may not open the file (any more): the copy this page kept is no longer shown. */
  final?: boolean;
};

/** A worker file as a preview shows it. */
export type WorkerFileState = {
  /** The copy shown: the latest read, or the one this page kept while the file is read again; null until one is read. */
  copy: WorkerFileCopy | null;
  /** Why the latest read failed. With a copy, the copy shown may be older than the file. */
  failure: WorkerFileFailure | null;
  /** The file is being read. */
  reading: boolean;
};

type Tracked = WorkerFileState & { key: string | null; attempt: number };

function start(request: WorkerFileRequest | null, key: string | null, attempt: number, shown: WorkerFileCopy | null, maxAgeMs: number): Tracked {
  const copy = shown ?? (request ? cachedWorkerFile(request) : null);
  // A copy read moments ago serves an inline image that mounts again; a retry always reads.
  const fresh = copy !== null && attempt === 0 && maxAgeMs > 0 && Date.now() - copy.readAt < maxAgeMs;
  return { key, attempt, copy, failure: null, reading: request !== null && !fresh };
}

/**
 * A worker file, shown at once from the copy this page kept and read again
 * from its worker: the file is a live reference, so a changed file
 * replaces the copy, and a failed read keeps it with the failure. `attempt`
 * reads it again (Reload, Retry). `maxAgeMs` skips reading a copy younger
 * than that, for inline images that mount again as a transcript scrolls. A
 * recorded file is the same bytes at every read; a refusal that the
 * reader may not open it is `final` and drops the kept copy.
 */
export function useWorkerFile(request: WorkerFileRequest | null, { attempt = 0, maxAgeMs = 0 }: { attempt?: number; maxAgeMs?: number } = {}): WorkerFileState {
  const key = request ? workerFileKey(request) : null;
  const [state, setState] = useState<Tracked>(() => start(request, key, attempt, null, maxAgeMs));
  let current = state;
  if (state.key !== key || state.attempt !== attempt) {
    // Another file starts from its kept copy; reading the same file again keeps showing it.
    current = start(request, key, attempt, state.key === key ? state.copy : null, maxAgeMs);
    setState(current);
  }
  const { reading } = current;
  useEffect(() => {
    if (!request || !reading) return;
    const controller = new AbortController();
    const settle = (update: (previous: Tracked) => Tracked) =>
      setState((previous) => (previous.key === key && previous.attempt === attempt ? update(previous) : previous));
    readWorkerFile(request, controller.signal).then(
      (copy) => {
        if (controller.signal.aborted) return;
        settle((previous) => ({
          ...previous,
          // Unchanged bytes keep their identity, so nothing renders again.
          copy: previous.copy && sameBytes(previous.copy.bytes, copy.bytes) ? { ...copy, bytes: previous.copy.bytes } : copy,
          failure: null,
          reading: false,
        }));
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const message = error instanceof Error ? error.message : "File unavailable";
        const { status, code, final } = error as { status?: number; code?: unknown; final?: unknown };
        const failure: WorkerFileFailure = { message, status, ...(typeof code === "string" ? { code } : {}), ...(final === true ? { final: true } : {}) };
        // A file its owner stopped sharing goes from the screen too, not only from this page's memory.
        settle((previous) => ({ ...previous, ...(failure.final ? { copy: null } : {}), failure, reading: false }));
      },
    );
    return () => controller.abort();
    // The key names the request.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt, reading]);
  return { copy: current.copy, failure: current.failure, reading: current.reading };
}

/** An object URL of a copy's bytes as `type` (raster images only), revoked when it is no longer shown. It is made before the browser paints, so a kept copy shows without a loading frame. */
export function useObjectUrl(bytes: Uint8Array | null, type: string | null): string | null {
  const [url, setUrl] = useState<{ bytes: Uint8Array; type: string; url: string } | null>(null);
  useLayoutEffect(() => {
    if (!bytes || !type) return;
    const objectUrl = URL.createObjectURL(new Blob([bytes as Uint8Array<ArrayBuffer>], { type }));
    setUrl({ bytes, type, url: objectUrl });
    return () => URL.revokeObjectURL(objectUrl);
  }, [bytes, type]);
  return url && url.bytes === bytes && url.type === type ? url.url : null;
}

/** An SVG's type: it is drawn from a data URL, never opened as a document, which could run scripts. */
const SVG = "image/svg+xml";

/**
 * A picture of type `type` (`workerImageType`) as an image element shows it. `url` is the bytes read, or for a picture
 * larger than a preview reads, the file's own address. It is null until the picture is read, and for an SVG that large
 * (`whole` is false), which isn't drawn.
 */
export function useWorkerImage(
  request: WorkerFileRequest | null,
  type: string | null,
  options: { attempt?: number; maxAgeMs?: number } = {},
): WorkerFileState & { url: string | null; whole: boolean } {
  const file = useWorkerFile(request, options);
  const { copy } = file;
  const whole = copy ? wholeCopy(copy) : true;
  const bytes = copy && whole && type ? copy.bytes : null;
  const svgUrl = useMemo(() => (bytes && type === SVG ? svgDataUrl(bytes) : null), [bytes, type]);
  const objectUrl = useObjectUrl(type === SVG ? null : bytes, type);
  const streamUrl = copy && !whole && type && type !== SVG && request ? workerFileStreamUrl(request, copy.version) : null;
  return { ...file, url: svgUrl ?? objectUrl ?? streamUrl, whole };
}
