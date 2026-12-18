/**
 * Pierre's highlighting worker (`@pierre/diffs/worker`): a worker of the page's highlighting pool (diff-workers.ts)
 * highlights a diff with Shiki and its JavaScript regex engine (the app's content security policy refuses
 * WebAssembly) and marks the words that changed. The page resolves the themes and grammars and sends them: the app's
 * build bundles this worker with `__DIFFS_WORKER__` set, which leaves Pierre's theme and grammar catalogs out.
 */
import "@pierre/diffs/worker/worker.js";
