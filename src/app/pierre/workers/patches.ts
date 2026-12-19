/**
 * `@pierre/patches` as file-change.ts's exact engine, for the diff worker (parse-worker.ts): a line diff in WebAssembly
 * whose patches are jsdiff's to the byte, 13 to 50 times faster. It can't give up, so file-change.ts runs it only on a
 * change known to be within its bound: 10,000 changed lines, about half a second (jsdiff's bound is 3,000, about a
 * second). Its options are its own: it refuses jsdiff's others.
 */
import { createTwoFilesPatch } from "@pierre/patches";
import type { ExactDiff } from "../file-change";

export const PATCHES: ExactDiff = {
  maxEditLength: 10_000,
  bounded: false,
  patch: (oldName, newName, oldText, newText, context) =>
    createTwoFilesPatch(oldName, newName, oldText, newText, undefined, undefined, context === undefined ? undefined : { context }),
};
