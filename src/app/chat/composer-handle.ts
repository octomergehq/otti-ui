import { artifactReference } from "./artifact-reference";

export interface ChatComposerHandle {
  focus: () => void;
  insertTextAtCursor: (text: string) => boolean;
  /** Replace the text, as an edit would (the setup checklist's example tasks), and focus it with the caret at its end. */
  setText: (text: string) => void;
}

export interface InsertTextResult {
  value: string;
  selectionStart: number;
  selectionEnd: number;
}

export function insertTextIntoValueAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  text: string,
): InsertTextResult {
  const beforeSelection = value.slice(0, selectionStart);
  const afterSelection = value.slice(selectionEnd);

  const needsLeadingSpace = beforeSelection.length > 0 && !/\s$/.test(beforeSelection);
  const needsTrailingSpace = afterSelection.length > 0 && !/^\s/.test(afterSelection);

  const insertion = `${needsLeadingSpace ? " " : ""}${text}${needsTrailingSpace ? " " : ""}`;
  const nextValue = `${beforeSelection}${insertion}${afterSelection}`;
  const caretPosition = beforeSelection.length + insertion.length;

  return {
    value: nextValue,
    selectionStart: caretPosition,
    selectionEnd: caretPosition,
  };
}

/**
 * Whether a key sends what a composer holds: the chat input's message, the
 * reply to the agent's questions. Enter sends; Shift+Enter and Alt+Enter add a
 * line. On a touch device (a phone, a tablet) Enter always adds a line, and
 * only the send button sends: its keyboard has no Shift+Enter, so Return is
 * how a message gets its lines.
 */
export function enterSends(event: KeyboardEvent): boolean {
  if (event.key !== "Enter" || event.shiftKey || event.altKey) return false;
  return !window.matchMedia("(pointer: coarse)").matches;
}

/** One insertion prevents batched React updates from overwriting earlier references. */
export function attachmentReferenceText(files: readonly { filename: string }[]): string {
  return files.map((file) => artifactReference(file.filename)).join("\n");
}
