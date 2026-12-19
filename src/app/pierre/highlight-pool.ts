/**
 * The diffs' highlighting: Pierre's worker pool (`@pierre/diffs/worker`), whose workers color diffs with Highlights,
 * Pierre's WebAssembly highlighter: a 22,000-line file both ways in about a tenth of a second, where Shiki's JavaScript
 * engine takes six. The app's pages refuse WebAssembly; the workers' scripts are served with a policy of their own
 * that allows it (workers/build.ts).
 *
 * The page keeps Shiki's JavaScript engine: for the plain rows it draws before the workers answer, and to color diffs
 * itself when no worker can. Pierre's pool would load its workers' highlighter on the page too, which the page's
 * policy refuses, so `DiffHighlightPool` gives the page Shiki's instead.
 *
 * Every diff is colored in the workers, the small ones too, so that every diff is colored alike. Where WebAssembly has
 * no SIMD, which Highlights needs (`validatesSimd`, ./simd.ts), the workers use Shiki's JavaScript engine, and a small
 * diff is colored on the page at once: a worker's round trip would cost it more. Where a worker's policy refuses
 * WebAssembly (a server that serves its script with the page's), it refuses to start (workers/wasm-guard.ts), and the
 * page colors the diffs itself, with Shiki.
 */
import { getSharedHighlighter, HighlighterDisposedError, type DiffsThemeNames, type HighlighterTypes, type SupportedLanguages } from "@pierre/diffs";
import { WorkerPoolManager } from "@pierre/diffs/worker";
import { CODE_THEMES } from "./pierre-theme";
import { validatesSimd } from "./simd";

/** The page's highlighter: Shiki with its JavaScript regex engine, which needs no WebAssembly. */
const PAGE_HIGHLIGHTER: HighlighterTypes = "shiki-js";

/** With Shiki in the workers: a diff this small (both sides' characters, as Pierre counts) is colored on the page. */
const PAGE_HIGHLIGHT_CHARACTERS = 2_500;

/** Pierre's pool, with the page on Shiki's JavaScript engine whatever its workers use. */
class DiffHighlightPool extends WorkerPoolManager {
  /** The highlighter Pierre's components load on the page while they draw with this pool. */
  override getPreferredHighlighter(): HighlighterTypes {
    return PAGE_HIGHLIGHTER;
  }
}

/**
 * The pool's own loads on the page (for its plain rows, and to color diffs there when its workers can't) go through
 * `loadSharedHighlighter`, which Pierre's types declare private: it is replaced on the subclass, where the pool's
 * constructor, which already loads, finds it. Without it (another version of Pierre), the pool and the page both use
 * Shiki's JavaScript engine.
 */
const PAGE_LOADS_ITS_OWN = typeof (WorkerPoolManager.prototype as unknown as Record<string, unknown>).loadSharedHighlighter === "function";
if (PAGE_LOADS_ITS_OWN)
  Object.defineProperty(DiffHighlightPool.prototype, "loadSharedHighlighter", {
    value: async function loadSharedHighlighter(themes: DiffsThemeNames[], langs: SupportedLanguages[]) {
      try {
        await getSharedHighlighter({ themes, langs, preferredHighlighter: PAGE_HIGHLIGHTER });
      } catch (error) {
        if (!(error instanceof HighlighterDisposedError)) throw error;
      }
    },
  });

/** A highlighting pool whose workers run `workerUrl` (workers/highlight-worker.ts). */
export function createHighlightPool(workerUrl: string): WorkerPoolManager {
  const highlights = PAGE_LOADS_ITS_OWN && validatesSimd();
  return new DiffHighlightPool(
    {
      workerFactory: () => new Worker(workerUrl, { type: "module", name: "Diff highlighting" }),
      // One worker colors one diff at a time; a second keeps a large diff from holding up the others.
      poolSize: Math.min(2, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)),
      ...(highlights ? {} : { mainThreadMaxCharacters: PAGE_HIGHLIGHT_CHARACTERS }),
    },
    { theme: CODE_THEMES, langs: [], preferredHighlighter: highlights ? "highlights" : PAGE_HIGHLIGHTER },
  );
}
