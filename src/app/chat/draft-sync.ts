/**
 * One draft open in several tabs of a browser: the same chat in two tabs, or the same New Chat draft. Every composer
 * keeps its draft in the browser's storage and follows the other tabs' saves of it. These are the pure parts: what
 * changed between two versions of a text, where a caret goes when another tab's version replaces the text, and the
 * three-way merge of two tabs' edits made at the same time.
 */
import { settledRunOptions, type ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { chatDraftTargetKey, type ChatDraftContent } from "./draft-storage";

/** The one span in which two versions of a text differ: `before.slice(start, beforeEnd)` became `after.slice(start, afterEnd)`. */
export type TextChange = { start: number; beforeEnd: number; afterEnd: number };

const isHighSurrogate = (code: number) => code >= 0xd800 && code <= 0xdbff;
const isLowSurrogate = (code: number) => code >= 0xdc00 && code <= 0xdfff;

/** What changed from `before` to `after`: the span between their common start and their common end. A character
 * outside the basic plane is never split. */
export function textChange(before: string, after: string): TextChange {
  const shorter = Math.min(before.length, after.length);
  let start = 0;
  while (start < shorter && before.charCodeAt(start) === after.charCodeAt(start)) start += 1;
  if (start > 0 && start < shorter && isHighSurrogate(before.charCodeAt(start - 1))) start -= 1;
  let end = 0;
  while (end < shorter - start && before.charCodeAt(before.length - 1 - end) === after.charCodeAt(after.length - 1 - end)) end += 1;
  if (end > 0 && end < shorter - start && isLowSurrogate(before.charCodeAt(before.length - end))) end -= 1;
  return { start, beforeEnd: before.length - end, afterEnd: after.length - end };
}

/**
 * Where an offset of the text before `change` is after it. Before the change and after it, it moves with the text
 * around it. At an insertion, and inside a span that was replaced, it goes after what was put there, so a caret at
 * the end of the text stays at its end; just before a span that was replaced or deleted, it stays before it.
 */
export function mapTextOffset(offset: number, change: TextChange): number {
  if (offset < change.start) return offset;
  if (offset > change.beforeEnd) return offset + change.afterEnd - change.beforeEnd;
  if (offset === change.start && change.start < change.beforeEnd) return offset;
  return change.afterEnd;
}

/**
 * Two tabs' edits of one text since `base`, the version both last had: both, where they change different parts of
 * it (the other tab's first where both insert at the same place); null where they change the same part.
 */
export function mergeText(base: string, ours: string, theirs: string): string | null {
  if (ours === theirs || theirs === base) return ours;
  if (ours === base) return theirs;
  const own = textChange(base, ours);
  const other = textChange(base, theirs);
  const ownText = ours.slice(own.start, own.afterEnd);
  const otherText = theirs.slice(other.start, other.afterEnd);
  if (other.beforeEnd <= own.start) {
    return base.slice(0, other.start) + otherText + base.slice(other.beforeEnd, own.start) + ownText + base.slice(own.beforeEnd);
  }
  if (own.beforeEnd <= other.start) {
    return base.slice(0, own.start) + ownText + base.slice(own.beforeEnd, other.start) + otherText + base.slice(other.beforeEnd);
  }
  return null;
}

const EMPTY_DRAFT: ChatDraftContent = { message: "", pendingFiles: [] };

const modelKey = (draft: ChatDraftContent) => JSON.stringify([draft.connection ?? null, draft.model ?? null, settledRunOptions(draft)]);
const modelOf = (draft: ChatDraftContent): Pick<ChatDraftContent, "connection" | "model" | keyof ModelRunOptions> => ({
  ...(draft.connection ? { connection: draft.connection } : {}),
  ...(draft.model ? { model: draft.model } : {}),
  ...settledRunOptions(draft),
});

/**
 * A draft this tab and another one both changed since `base` (null: none, or an empty one): the text with both
 * tabs' edits (null when they change the same part of it); the files either tab added, less those either removed;
 * the model, the worker and where the draft goes (New Chat) as this tab chose them when it changed them, else as
 * the other tab has them (a model the other tab's version doesn't name, as when it was sent, stays this tab's).
 */
export function mergeChatDraftContent(
  base: ChatDraftContent | null,
  ours: ChatDraftContent | null,
  theirs: ChatDraftContent | null,
): ChatDraftContent | null {
  const before = base ?? EMPTY_DRAFT;
  const own = ours ?? EMPTY_DRAFT;
  const other = theirs ?? EMPTY_DRAFT;
  const message = mergeText(before.message, own.message, other.message);
  if (message === null) return null;
  const ids = (draft: ChatDraftContent) => new Set(draft.pendingFiles.map((file) => file.draftId));
  const baseFiles = ids(before);
  const ownFiles = ids(own);
  const otherFiles = ids(other);
  const pendingFiles = [
    // The other tab's files, less the ones this tab removed,
    ...other.pendingFiles.filter((file) => ownFiles.has(file.draftId) || !baseFiles.has(file.draftId)),
    // and the ones this tab added.
    ...own.pendingFiles.filter((file) => !baseFiles.has(file.draftId) && !otherFiles.has(file.draftId)),
  ];
  const workerLabel = own.workerLabel !== before.workerLabel ? own.workerLabel : other.workerLabel;
  const target = chatDraftTargetKey(own.target) !== chatDraftTargetKey(before.target) ? own.target : other.target;
  return {
    message,
    pendingFiles,
    ...modelOf(modelKey(own) !== modelKey(before) || !other.connection ? own : other),
    ...(workerLabel ? { workerLabel } : {}),
    ...(target ? { target } : {}),
  };
}
