/**
 * Delete in the transcript's ⋯ menus: what each of them takes, in words, and the dialog that asks first. The server
 * erases it for good: a message with the tool calls the agent made in it, a question with its answer, a tool call with
 * its result, or everything folded under one line.
 */
import { useRef, useState } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import type { ChatDeletion } from "../../../shared/chat-deletion";
import type { ChatOutlineWork } from "../../../shared/chat-outline";
import type { ResponseNode } from "../../../shared/conversation";
import { isQuestionToolCall, isToolRecord, toolEntries } from "../../../shared/tool-display-data";

/** What an item is, as its menu names it. */
export type DeletedItemKind = "message" | "question" | "request" | "answer" | "notice" | "result";

export type TranscriptDeletion = {
  deletion: ChatDeletion;
  /** What goes, as the menu and the dialog's button name it: "message", "6 tool calls". */
  what: string;
  /** `what` is more than one thing. */
  several?: boolean;
  /** What goes with it, as a sentence. */
  along?: string;
  /** It carries files. */
  files?: boolean;
  /** The depth on the displayed path of the last item it takes from. */
  depth: number;
};

const count = (value: number, noun: string) => `${value} ${noun}${value === 1 ? "" : "s"}`;
const list = (parts: string[]) => (parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts.at(-1)}` : (parts[0] ?? ""));
const capitalized = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

/** How many questions a step asks the user at once: one card shows them all. */
const questionCount = (node: ResponseNode): number =>
  node.type === "assistant_message"
    ? toolEntries(node.toolCalls).reduce((sum, call) => sum + (isQuestionToolCall(call) ? call.input.questions.length : 0), 0)
    : 0;

/** Deleting an item. `answered`: the question it asks has an answer. */
export function itemDeletion(kind: DeletedItemKind, node: ResponseNode, depth: number, answered = false): TranscriptDeletion {
  const calls = node.type === "assistant_message" ? toolEntries(node.toolCalls) : [];
  const asks = calls.some((call) => isToolRecord(call) && call.name === "ask_user_questions");
  const several = questionCount(node) > 1;
  // The call that asked is the question or the request itself.
  const others = calls.length - (asks || kind === "request" ? 1 : 0);
  const along: Array<{ text: string; several: boolean }> = [];
  if (asks && kind === "message") along.push({ text: several ? "the questions" : "the question", several });
  if (answered) along.push({ text: several ? "their answers" : "its answer", several });
  if (others > 0) along.push({ text: `${others === 1 ? "the tool call" : `the ${others} tool calls`} ${kind === "message" ? "in it" : several ? "made with them" : "made with it"}`, several: others > 1 });
  return {
    deletion: { kind: "item", itemId: node.id },
    ...(kind === "question" && several ? { what: "questions", several } : { what: kind }),
    ...(along.length ? { along: `${capitalized(list(along.map((part) => part.text)))} ${along.length > 1 || along[0]!.several ? "are" : "is"} deleted too.` } : {}),
    ...(node.type === "user_message" && node.attachments?.length ? { files: true } : {}),
    depth,
  };
}

/** What the card of a reply to questions deletes: the answer, or the question with it. An answered question has no row of
 * its own, so its card has both, unless the step that asked (`asked`) also says something: then that text's menu takes
 * the question. A dismissal is no answer to delete alone. `answers`: how many the reply has; none is a dismissal. */
export function answerDeletions(node: ResponseNode, depth: number, asked: ResponseNode | undefined, answers: number, files: boolean): TranscriptDeletion[] {
  const question = asked && itemDeletion("question", asked, depth);
  const reply: TranscriptDeletion = { ...itemDeletion(answers ? "answer" : "notice", node, depth), ...(answers > 1 ? { what: "answers", several: true } : {}) };
  const targets = !answers ? [question ?? reply] : question ? [reply, { ...question, what: question.several ? "questions and answers" : "question and answer" }] : [reply];
  return targets.map((target) => (files ? { ...target, files } : target));
}

/** Deleting one tool call, with its result. */
export function callDeletion(itemId: string, toolCallId: string, depth: number): TranscriptDeletion {
  return { deletion: { kind: "call", itemId, toolCallId }, what: "tool call", depth };
}

/** Deleting all that a folded line covers. */
export function workDeletion(block: ChatOutlineWork): TranscriptDeletion {
  const calls = Object.values(block.calls).reduce((sum, value) => sum + value, 0);
  const results = block.orphans?.length ?? 0;
  const notices = Math.max(0, (block.notices ?? 0) - results);
  return {
    deletion: { kind: "work", first: { itemId: block.first.id, index: block.first.index }, last: { itemId: block.last.id, index: block.last.index } },
    what: list([...(calls ? [count(calls, "tool call")] : []), ...(results ? [count(results, "result")] : []), ...(notices ? [count(notices, "notice")] : [])]),
    several: calls + results + notices > 1,
    depth: block.last.depth,
  };
}

/**
 * Asks before something is deleted, and says why it couldn't be. `summarized`: the agent went on from a summary of the
 * chat after it (a fresh context), which stays as it is.
 */
export function DeleteFromChatDialog({ target, summarized, onDelete, onClose }: {
  target: TranscriptDeletion | null;
  summarized: boolean;
  onDelete: (deletion: ChatDeletion) => Promise<void>;
  onClose: () => void;
}) {
  const [deleting, setDeleting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Its words stay while it closes.
  const shown = useRef({ target, summarized });
  if (target) shown.current = { target, summarized };
  const { what, several, along, files } = shown.current.target ?? { what: "" };

  const close = () => {
    setError(null);
    onClose();
  };
  const run = async () => {
    if (!target) return;
    setDeleting(true);
    setError(null);
    try {
      await onDelete(target.deletion);
      close();
    } catch (cause) {
      setError(apiErrorMessage(cause, "It couldn't be deleted. Try again."));
    } finally {
      setDeleting(false);
    }
  };

  return (
    <Dialog open={target !== null} onOpenChange={(open) => !open && !deleting && close()}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{/^\d/.test(what) ? `Delete ${what}?` : `Delete ${several ? "these" : "this"} ${what}?`}</DialogTitle>
          <DialogDescription>
            {[
              along,
              files ? "Its files stay on the worker." : null,
              shown.current.summarized ? `The agent's summary of the chat may still mention ${several ? "them" : "it"}.` : null,
              "This can't be undone.",
            ]
              .filter(Boolean)
              .join(" ")}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive [overflow-wrap:anywhere]">
            {error}
          </p>
        ) : null}
        <div className="flex justify-end gap-2">
          <Button type="button" variant="outline" disabled={deleting} onClick={close}>
            Cancel
          </Button>
          <Button type="button" variant="destructive" disabled={deleting} onClick={() => void run()}>
            {deleting ? <Loader2 aria-hidden className="size-4 animate-spin motion-reduce:animate-none" /> : <Trash2 aria-hidden className="size-4" />}
            Delete {what}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
