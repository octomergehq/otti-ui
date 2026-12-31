/**
 * A reply to a to-do: a button of its row opens a field right under it, wherever the to-do shows, and what is written there goes to
 * its chat's agent as a message that quotes the to-do ("do this for me in my browser"). The to-do stays on the list. What isn't sent
 * yet is there again when the field opens the next time, until the app is reloaded.
 */
import { useRef, useState, type FormEvent, type KeyboardEvent, type RefObject } from "react";
import { flushSync } from "react-dom";
import { ArrowUp, Loader2, Reply } from "lucide-react";
import { enterSends } from "@/app/chat/composer-handle";
import { cn } from "@/lib/utils";
import { markdownPlainText } from "../../../shared/markdown-text";
import type { TodoEntry } from "../../../shared/user-todos";
import { ENTRY_BUTTON } from "./TodoParts";
import { replyToTodo } from "./todos";

/** What was written and not sent, by the to-do's ID. */
const written = new Map<string, string>();

/** The button and the field of a to-do's row, which places them; none for what a chat asks by itself: that is answered there.
 * `className`: where the field stands. */
export function useTodoReply(entry: TodoEntry, className: string) {
  const [open, setOpen] = useState(false);
  const field = useRef<HTMLTextAreaElement>(null), button = useRef<HTMLButtonElement>(null);
  if (entry.kind !== "todo") return { button: null, field: null };
  const close = () => {
    setOpen(false);
    button.current?.focus({ preventScroll: true });
  };
  return {
    button: (
      <button
        ref={button}
        type="button"
        aria-label={`Reply to “${markdownPlainText(entry.text)}”`}
        aria-expanded={open}
        title="Reply"
        onClick={() => {
          if (open) return close();
          // In the click itself: a phone's keyboard opens only for a field that is focused there.
          flushSync(() => setOpen(true));
          field.current?.focus();
        }}
        className={cn(ENTRY_BUTTON, open && "bg-foreground/[0.08] text-foreground")}
      >
        <Reply />
      </button>
    ),
    field: open ? <ReplyField entry={entry} field={field} onClose={close} className={className} /> : null,
  };
}

function ReplyField({ entry, field, onClose, className }: { entry: TodoEntry; field: RefObject<HTMLTextAreaElement | null>; onClose: () => void; className: string }) {
  const [text, setText] = useState(() => written.get(entry.id) ?? "");
  const [sending, setSending] = useState(false);
  // The same words again are the same message: one whose answer was lost isn't sent twice.
  const request = useRef({ message: "", id: "" });
  const message = text.trim();
  const send = async (event: FormEvent | KeyboardEvent) => {
    event.preventDefault();
    if (!message || sending) return;
    if (request.current.message !== message) request.current = { message, id: crypto.randomUUID() };
    setSending(true);
    const sent = await replyToTodo(entry, message, request.current.id);
    setSending(false);
    if (!sent) return;
    written.delete(entry.id);
    onClose();
  };
  return (
    <form data-reply="" onSubmit={(event) => void send(event)} className={cn("flex items-end rounded-md border border-input bg-background focus-within:border-ring", className)}>
      <textarea
        ref={field}
        rows={1}
        value={text}
        readOnly={sending}
        placeholder="Reply to the agent"
        aria-label={`Reply to “${markdownPlainText(entry.text)}”`}
        onChange={(event) => {
          setText(event.target.value);
          written.set(entry.id, event.target.value);
        }}
        onKeyDown={(event) => {
          // Its keys are its own, not the list's or the page's.
          event.stopPropagation();
          if (event.key === "Escape") onClose();
          else if (!event.nativeEvent.isComposing && enterSends(event.nativeEvent)) void send(event);
        }}
        // 16 px on a phone: Safari zooms into a smaller field.
        className="field-sizing-content max-h-40 min-w-0 flex-1 resize-none bg-transparent px-2 py-1 text-xs leading-[18px] outline-none placeholder:text-muted-foreground max-md:py-2 max-md:text-base max-md:leading-6"
      />
      <button
        type="submit"
        aria-label="Send"
        title="Send"
        disabled={!message || sending}
        className="m-0.5 flex size-[22px] shrink-0 cursor-pointer items-center justify-center rounded-[5px] bg-primary text-primary-foreground transition-opacity focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default disabled:opacity-40 touch:m-1 touch:size-8 [&_svg]:size-3.5 touch:[&_svg]:size-4"
      >
        {sending ? <Loader2 aria-hidden="true" className="animate-spin" /> : <ArrowUp aria-hidden="true" />}
      </button>
    </form>
  );
}
