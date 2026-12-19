/**
 * The diff worker: computes the change between two versions of a file (file-change.ts) off the page's main thread,
 * for the page's diffs (diff-workers.ts). The app's build bundles it by itself, beside the app.
 *
 * Its exact line diff is `@pierre/patches` (patches.ts), whose WebAssembly the worker script's own policy allows
 * (build.ts): a change of up to 10,000 changed lines is jsdiff's exactly, against 3,000 with jsdiff. Where WebAssembly
 * is refused anyway, it uses jsdiff.
 *
 * In: `{ id, request }` (a `FileChangeRequest`). Out: `{ id, fileDiff }`, or `{ id, error }` when it fails.
 */
import type { FileDiffMetadata } from "@pierre/diffs";
import { computeFileChange, JSDIFF, type ExactDiff, type FileChangeRequest } from "../file-change";
import { PATCHES } from "./patches";

export type ParseWorkerRequest = { id: number; request: FileChangeRequest };
export type ParseWorkerResponse = { id: number; fileDiff: FileDiffMetadata } | { id: number; error: string };

/** The exact engine here: `@pierre/patches` where its WebAssembly runs (its first diff compiles it), else jsdiff. */
const exact = ((): ExactDiff => {
  try {
    PATCHES.patch("a", "a", "a\n", "b\n", undefined);
    return PATCHES;
  } catch (error) {
    console.warn(`Diffs here are computed with jsdiff: WebAssembly is refused (${error instanceof Error ? error.message : String(error)}).`);
    return JSDIFF;
  }
})();

/** The worker's scope (the app's types are the page's). */
const scope = self as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent<ParseWorkerRequest>) => void): void;
  postMessage(message: ParseWorkerResponse): void;
};

scope.addEventListener("message", ({ data: { id, request } }) => {
  let response: ParseWorkerResponse;
  try {
    response = { id, fileDiff: computeFileChange(request, exact) };
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  scope.postMessage(response);
});
