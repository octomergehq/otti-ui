/**
 * The diff worker: computes the change between two versions of a file (file-change.ts) off the page's main thread,
 * for the page's diffs (diff-workers.ts). The app's build bundles it by itself, beside the app.
 *
 * In: `{ id, request }` (a `FileChangeRequest`). Out: `{ id, fileDiff }`, or `{ id, error }` when it fails.
 */
import type { FileDiffMetadata } from "@pierre/diffs";
import { computeFileChange, type FileChangeRequest } from "../file-change";

export type ParseWorkerRequest = { id: number; request: FileChangeRequest };
export type ParseWorkerResponse = { id: number; fileDiff: FileDiffMetadata } | { id: number; error: string };

/** The worker's scope (the app's types are the page's). */
const scope = self as unknown as {
  addEventListener(type: "message", listener: (event: MessageEvent<ParseWorkerRequest>) => void): void;
  postMessage(message: ParseWorkerResponse): void;
};

scope.addEventListener("message", ({ data: { id, request } }) => {
  let response: ParseWorkerResponse;
  try {
    response = { id, fileDiff: computeFileChange(request) };
  } catch (error) {
    response = { id, error: error instanceof Error ? error.message : String(error) };
  }
  scope.postMessage(response);
});
