/**
 * The work behind the app's diffs, off the page's main thread (src/app/pierre/code-diff.tsx): the change between two
 * versions of a file (file-change.ts) is computed in the diff worker, and the diff is highlighted by Pierre's worker
 * pool (Shiki in its workers). Small changes stay on the page, computed and highlighted at once as before, since a
 * worker's round trip would cost them more than it saves. The page draws the diff plain as soon as its change is
 * known, and highlighted when the pool has highlighted it.
 *
 * The workers are the app's own scripts, built beside it, which the app's content security policy allows
 * (`worker-src 'self'`). Where they can't run (a build without them, or a worker that fails to start), the page does
 * their work itself.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import type { FileDiffMetadata } from "@pierre/diffs";
import { WorkerPoolManager } from "@pierre/diffs/worker";
import { computeFileChange, type FileChangeRequest } from "./file-change";
import { CODE_THEMES } from "./pierre-theme";
import type { ParseWorkerRequest, ParseWorkerResponse } from "./workers/parse-worker";

/** The workers' addresses, compiled in by the app's build (none in a build without the workers). */
declare const __R5D_DIFF_WORKERS__: { parse: string; highlight: string } | undefined;
const WORKERS = typeof __R5D_DIFF_WORKERS__ === "object" && typeof Worker !== "undefined" ? __R5D_DIFF_WORKERS__ : null;

/** A change this small is computed on the page, at once: jsdiff's worst case for it is a few milliseconds. */
const PAGE_CHANGE_LINES = 400;
const PAGE_CHANGE_CHARACTERS = 40_000;
/** A diff this small (both sides' characters, as Pierre counts) is highlighted on the page, at once: Shiki's JavaScript
 * engine takes about 5 µs a character of TypeScript there, more on longer files. */
const PAGE_HIGHLIGHT_CHARACTERS = 2_500;
/** How long the highlighting pool stays after the last diff closes. */
const POOL_IDLE_MS = 60_000;

/** How long the diff worker may go on with a change nobody needs any more before it is stopped. */
const ABANDONED_JOB_MS = 10_000;

type Computed = { fileDiff: FileDiffMetadata } | { error: unknown };

/** One change for the diff worker: `cancelled` once its diff no longer needs it. */
type Job = { id: number; request: FileChangeRequest; settle: (computed: Computed) => void; cancelled: boolean };

/** A change computed on the page, after the current task (the worker's fallback). */
function computeOnPage(job: Job) {
  setTimeout(() => {
    if (job.cancelled) return;
    let computed: Computed;
    try {
      computed = { fileDiff: computeFileChange(job.request) };
    } catch (error) {
      computed = { error };
    }
    job.settle(computed);
  });
}

/**
 * The diff worker, started with the first change it computes: one change at a time, in the order asked. A change no
 * longer needed is dropped from the queue; one the worker is computing is let finish (a few seconds at most: jsdiff is
 * bounded) and its answer ignored, so that an edit the model is still writing, which asks for a new change with every
 * delta, never restarts the worker. A worker still busy `ABANDONED_JOB_MS` after its change was dropped is stopped,
 * and the next change goes to a new one. A worker that fails before it has answered can't run here (its script didn't
 * load): the page computes every change from then on.
 */
class DiffWorker {
  private worker: Worker | undefined;
  private running: Job | undefined;
  private readonly queue: Job[] = [];
  private nextId = 0;
  private answered = false;
  private unavailable = false;
  private abandoned: ReturnType<typeof setTimeout> | undefined;

  /** Computes `request`'s change and settles with it; returns what cancels it. */
  compute(request: FileChangeRequest, settle: Job["settle"]): () => void {
    const job: Job = { id: this.nextId++, request, settle, cancelled: false };
    if (this.unavailable) computeOnPage(job);
    else {
      this.queue.push(job);
      this.dispatch();
    }
    return () => this.cancel(job);
  }

  private dispatch() {
    const job = this.running ? undefined : this.queue.shift();
    if (!job) return;
    this.running = job;
    this.start().postMessage({ id: job.id, request: job.request } satisfies ParseWorkerRequest);
  }

  /** The running job is done (answered, failed or abandoned): the next one goes. */
  private finish() {
    clearTimeout(this.abandoned);
    this.abandoned = undefined;
    this.running = undefined;
    this.dispatch();
  }

  private start(): Worker {
    if (this.worker) return this.worker;
    const worker = new Worker(WORKERS!.parse, { type: "module", name: "Diff" });
    worker.addEventListener("message", ({ data }: MessageEvent<ParseWorkerResponse>) => {
      const job = this.running;
      if (worker !== this.worker || job?.id !== data.id) return;
      this.answered = true;
      if (!job.cancelled) job.settle("error" in data ? { error: new Error(data.error) } : { fileDiff: data.fileDiff });
      this.finish();
    });
    const fail = (event: Event) => {
      if (worker !== this.worker) return;
      event.preventDefault();
      this.stop();
      const job = this.running;
      if (!this.answered) {
        clearTimeout(this.abandoned);
        this.abandoned = undefined;
        this.running = undefined;
        this.unavailable = true;
        console.warn("The diff worker can't run here; this page computes its diffs itself.");
        for (const waiting of [...(job && !job.cancelled ? [job] : []), ...this.queue.splice(0)]) computeOnPage(waiting);
        return;
      }
      if (job && !job.cancelled) job.settle({ error: new Error(event instanceof ErrorEvent && event.message ? event.message : "The diff worker failed") });
      this.finish();
    };
    worker.addEventListener("error", fail);
    worker.addEventListener("messageerror", fail);
    return (this.worker = worker);
  }

  private cancel(job: Job) {
    job.cancelled = true;
    const queued = this.queue.indexOf(job);
    if (queued >= 0) this.queue.splice(queued, 1);
    else if (this.running === job && this.abandoned === undefined)
      this.abandoned = setTimeout(() => {
        if (this.running !== job) return;
        this.stop();
        this.finish();
      }, ABANDONED_JOB_MS);
  }

  private stop() {
    this.worker?.terminate();
    this.worker = undefined;
  }
}

const diffWorker = new DiffWorker();

function lineCount(text: string | null): number {
  if (!text) return 0;
  let lines = 1;
  for (let index = text.indexOf("\n"); index >= 0; index = text.indexOf("\n", index + 1)) lines++;
  return lines;
}

function computesOnPage({ original, modified }: FileChangeRequest): boolean {
  if (!WORKERS) return true;
  if ((original?.length ?? 0) + (modified?.length ?? 0) > PAGE_CHANGE_CHARACTERS) return false;
  return lineCount(original) + lineCount(modified) <= PAGE_CHANGE_LINES;
}

/**
 * The changes `requests` ask for (keep the array and its requests the same while they don't change), each null until
 * it is known. A small change is computed at once, during the render; a larger one in the diff worker, while the
 * diff keeps showing the change it showed before (an edit the model is still writing) or null. A change that can't be
 * computed throws here, as computing it during the render would.
 */
export function useFileChanges(requests: readonly FileChangeRequest[]): Array<FileDiffMetadata | null> {
  const onPage = useMemo(() => requests.map((request) => (computesOnPage(request) ? computeFileChange(request) : undefined)), [requests]);
  const [computed, setComputed] = useState<ReadonlyMap<FileChangeRequest, Computed>>(() => new Map());
  useEffect(() => {
    const cancels = requests.flatMap((request, index) =>
      onPage[index]
        ? []
        : [
            diffWorker.compute(request, (result) =>
              setComputed((previous) => new Map([...[...previous].filter(([key]) => requests.includes(key)), [request, result]])),
            ),
          ],
    );
    return () => {
      for (const cancel of cancels) cancel();
    };
  }, [requests, onPage]);
  const shown = useRef<Array<FileDiffMetadata | null>>([]);
  const changes = requests.map((request, index) => {
    const result = computed.get(request);
    if (result && "error" in result) throw result.error;
    return onPage[index] ?? result?.fileDiff ?? shown.current[index] ?? null;
  });
  useEffect(() => {
    shown.current = changes;
  });
  return changes;
}

/** One change (`useFileChanges`). */
export function useFileChange(request: FileChangeRequest): FileDiffMetadata | null {
  return useFileChanges(useMemo(() => [request], [request]))[0]!;
}

let pool: WorkerPoolManager | undefined;
let poolHolders = 0;
let poolIdle: ReturnType<typeof setTimeout> | undefined;

function highlightPool(): WorkerPoolManager | undefined {
  if (!WORKERS) return undefined;
  pool ??= new WorkerPoolManager(
    {
      workerFactory: () => new Worker(WORKERS.highlight, { type: "module", name: "Diff highlighting" }),
      // One worker highlights one diff at a time; a second keeps a large diff from holding up the others.
      poolSize: Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)),
      mainThreadMaxCharacters: PAGE_HIGHLIGHT_CHARACTERS,
    },
    { theme: CODE_THEMES, langs: [] },
  );
  return pool;
}

/**
 * Pierre's highlighting pool, for a diff to provide to Pierre's components (`WorkerPoolContext`): started with the first
 * diff, stopped a while after the last one closes. Undefined where its workers can't run: the page highlights.
 */
export function useHighlightPool(): WorkerPoolManager | undefined {
  const [manager] = useState(highlightPool);
  useEffect(() => {
    if (!manager) return;
    poolHolders++;
    clearTimeout(poolIdle);
    return () => {
      if (--poolHolders) return;
      poolIdle = setTimeout(() => {
        if (poolHolders || pool !== manager) return;
        pool = undefined;
        manager.terminate();
      }, POOL_IDLE_MS);
    };
  }, [manager]);
  return manager;
}
