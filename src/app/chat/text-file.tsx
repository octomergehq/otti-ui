/**
 * A long text, such as a log, that goes with a message as a text file, which the agent reads in parts. A dialog takes it:
 * empty, for a text to paste (Paste text, in the composer's paperclip menu), or with what leaves a field whose text is
 * longer than a message may be, which a line over the field says (`TooLongLine`). Attached, it is a file of the message
 * like any other, and its reference is where the text was.
 */
import { useRef, useState, type ReactNode, type RefObject } from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { messageTooLong } from "@ricsam/r5d-api/message-length";
import { ChatBanner } from "./chat-banner";
import type { PromptEditorHandle } from "./prompt-editor";

/** The file's name; a second one in the same message or folder is `pasted-text-2.txt`. */
const TEXT_FILE_NAME = "pasted-text.txt";
/** Shorter pastes belong to what the person wrote. */
const LONG_PASTE_CHARS = 1_000;
/** How many of its latest long pastes a tab remembers, and where: a draft survives a reload, so what was pasted into it does too. */
const LONG_PASTES_KEPT = 20;
const LONG_PASTES_KEY = "r5d:long-pastes";
/** How much of its start and its end finds a paste again in a text. */
const PASTE_END_CHARS = 100;

type LongPaste = { length: number; start: string; end: string };

function loadLongPastes(): LongPaste[] {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(LONG_PASTES_KEY) ?? "[]");
    return Array.isArray(stored)
      ? stored.filter((paste): paste is LongPaste => paste?.length >= LONG_PASTE_CHARS && typeof paste.start === "string" && typeof paste.end === "string")
      : [];
  } catch {
    return [];
  }
}

/** Remember a text that was pasted into a field, if it is long: it is what leaves the field when its text is too long (`longPart`). */
export function rememberLongPaste(text: string): void {
  if (text.length < LONG_PASTE_CHARS) return;
  const paste: LongPaste = { length: text.length, start: text.slice(0, PASTE_END_CHARS), end: text.slice(-PASTE_END_CHARS) };
  try {
    sessionStorage.setItem(LONG_PASTES_KEY, JSON.stringify([...loadLongPastes(), paste].slice(-LONG_PASTES_KEPT)));
  } catch {
    // A field whose pastes aren't known gives all of its text.
  }
}

/** The paste as `text` holds it: as it was pasted, else what is left of it between its ends; null without them. */
function pasteIn(text: string, { length, start, end }: LongPaste): string | null {
  const first = text.indexOf(start);
  if (first < 0) return null;
  for (let at = first; at >= 0 && at + length <= text.length; at = text.indexOf(start, at + 1)) {
    if (text.startsWith(end, at + length - end.length)) return text.slice(at, at + length);
  }
  const last = text.lastIndexOf(end);
  return last >= first + start.length ? text.slice(first, last + end.length) : null;
}

/**
 * What leaves a text that is too long: the longest text pasted into it that it still holds, so that what was written
 * around it stays the message; without one, all of it.
 */
function longPart(text: string): string {
  let longest = "";
  for (const paste of loadLongPastes()) {
    const part = pasteIn(text, paste);
    if (part !== null && part.length > longest.length) longest = part;
  }
  return longest || text;
}

/** The dialog for a field: `text` is what the field holds, and `onAddFiles` adds files and puts their references at its caret. */
export function useTextFile({ text, editorRef, onAddFiles }: { text: string; editorRef: RefObject<PromptEditorHandle | null>; onAddFiles: (files: File[]) => void }): {
  /** Open the dialog for a text to paste into it. */
  open: () => void;
  /** Open it with what leaves the field's text. */
  takeOut: () => void;
  dialog: ReactNode;
} {
  // Closed, it keeps its text: the dialog still shows it while it fades out.
  const [shown, setShown] = useState({ open: false, text: "", takenOut: false });
  const close = () => setShown((current) => ({ ...current, open: false }));
  const attach = (content: string) => {
    // The reference takes the place of the text that leaves the field, unless another tab changed the draft meanwhile.
    const start = shown.takenOut ? text.indexOf(shown.text) : -1;
    if (start >= 0) editorRef.current?.selectText(start, start + shown.text.length);
    close();
    onAddFiles([new File([content], TEXT_FILE_NAME, { type: "text/plain" })]);
  };
  return {
    open: () => setShown({ open: true, text: "", takenOut: false }),
    takeOut: () => setShown({ open: true, text: longPart(text), takenOut: true }),
    dialog: <TextFileDialog open={shown.open} initialText={shown.text} onClose={close} onAttach={attach} onClosed={() => editorRef.current?.focus()} />,
  };
}

/**
 * The line over a field whose text is `length` characters, more than a message may have, with the way out of it. It stays
 * in view over a field that is scrolled or as tall as the page: `className` says where (`top-…`).
 */
export function TooLongLine({ length, subject, onTakeOut, className }: { length: number; subject?: string; onTakeOut?: () => void; className: string }) {
  return (
    <div className={cn("sticky z-10", className)} data-covers-text="">
      <ChatBanner type="error" message={messageTooLong(length, subject)} action={onTakeOut ? { label: "Attach as file", onClick: onTakeOut } : undefined} />
    </div>
  );
}

function TextFileDialog({
  open,
  initialText,
  onClose,
  onAttach,
  onClosed,
}: {
  open: boolean;
  /** What the dialog's field starts with. */
  initialText: string;
  onClose: () => void;
  onAttach: (text: string) => void;
  /** The dialog is gone: where the focus goes. */
  onClosed: () => void;
}) {
  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!next) onClose();
      }}
    >
      <DialogContent
        aria-describedby={undefined}
        className="flex h-[min(38rem,calc(100dvh-2rem))] flex-col sm:max-w-3xl"
        onCloseAutoFocus={(event) => {
          event.preventDefault();
          onClosed();
        }}
      >
        <DialogHeader>
          <DialogTitle>Attach text as a file</DialogTitle>
        </DialogHeader>
        <TextFileForm initialText={initialText} onClose={onClose} onAttach={onAttach} />
      </DialogContent>
    </Dialog>
  );
}

/** The text stays the text area's own, not the page's state: it copes with megabytes, which rendering at every key doesn't. */
function TextFileForm({ initialText, onClose, onAttach }: { initialText: string; onClose: () => void; onAttach: (text: string) => void }) {
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [empty, setEmpty] = useState(!initialText.trim());
  const attach = () => {
    const text = fieldRef.current?.value ?? "";
    if (text.trim()) onAttach(text);
  };
  return (
    <>
      <Textarea
        ref={fieldRef}
        autoFocus
        aria-label="Text"
        placeholder="Paste your text here"
        defaultValue={initialText}
        spellCheck={false}
        autoComplete="off"
        className="field-sizing-fixed min-h-24 flex-1 resize-none font-mono md:text-xs"
        onChange={(event) => setEmpty(!event.target.value.trim())}
        onKeyDown={(event) => {
          if (event.key !== "Enter" || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
          event.preventDefault();
          attach();
        }}
      />
      <DialogFooter>
        <Button type="button" variant="outline" onClick={onClose}>
          Cancel
        </Button>
        <Button type="button" disabled={empty} onClick={attach}>
          Attach file
        </Button>
      </DialogFooter>
    </>
  );
}
