/**
 * A highlighting worker that can't run Highlights refuses to start, so that the pool colors its diffs on the page
 * rather than not at all: Highlights compiles its WebAssembly only when it first colors, so a worker whose policy
 * refuses WebAssembly (a server that serves the workers' scripts with the page's policy) would start, then fail every
 * diff. Imported before Pierre's handlers (highlight-worker.ts), it sees their messages first.
 */
import { compilesSimd } from "../simd";

let compiles: boolean | undefined;

self.addEventListener("message", (event: MessageEvent<{ type?: unknown; id?: unknown; preferredHighlighter?: unknown }>) => {
  const request = event.data;
  if (request?.type !== "initialize" || request.preferredHighlighter !== "highlights" || (compiles ??= compilesSimd())) return;
  event.stopImmediatePropagation();
  postMessage({ type: "error", id: request.id, error: "This worker can't run Highlights: its policy refuses WebAssembly, or WebAssembly has no SIMD here" });
});
