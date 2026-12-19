/**
 * Pierre's highlighting worker (`@pierre/diffs/worker`): a worker of the page's highlighting pool (highlight-pool.ts)
 * colors a diff with Highlights, Pierre's WebAssembly highlighter, which its script's own policy allows (build.ts), or
 * with Shiki's JavaScript engine where WebAssembly has no SIMD. The page resolves the themes and grammars and sends
 * them: the app's build bundles this worker with `__DIFFS_WORKER__` set, which leaves Pierre's catalogs out.
 *
 * wasm-guard.ts comes first: it sees the pool's messages before Pierre's handlers do.
 */
import "./wasm-guard";
import "@pierre/diffs/worker/worker.js";
