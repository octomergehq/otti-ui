/**
 * AnswersPanel Component
 *
 * A reusable component for displaying user answers to AI questions, or that
 * the user dismissed them without answering, possibly quietly: without
 * telling the agent, which then never reads it. The agent's questions and
 * the chosen options are Markdown; the user's own words are shown as
 * typed, with their references to the conversation's files and links to
 * sessions as chips. Another agent may answer them with r5dctl:
 * the panel then names that agent. A reply that moved the chat to another
 * worker first says so. With the questions as the agent asked
 * them, **View questions** shows them again, read-only, with every option.
 * A long custom answer or note shows its start and expands in place, or
 * opens whole in a dialog when it is longer still, as a long message does
 * (`CappedPreview`). A question the reply left open, its notes standing in
 * for the answer, reads "No answer".
 */

import { useMemo } from "react";
import type { AnsweredQuestion } from "@/app/chat/chat-state";
import { replierName, useChatAccess, useNamesWorkers } from "@/app/chat/chat-access";
import { AskedQuestionsDialog, replyNote } from "@/app/chat/asked-questions-dialog";
import { CappedPreview } from "@/app/chat/capped-preview";
import { RequestMarkdown } from "@/app/chat/request-markdown";
import { TypedText } from "@/app/chat/user-message-content";
import type { AIQuestion } from "../../shared/conversation";
import type { RequestAnswerer } from "../../shared/agent-tool-results";
import { markdownPlainText } from "../../shared/markdown-text";
import type { MessageAttachment } from "../../shared/message-attachments";
import { describeMessageWorkerMove, type MessageSentBy } from "../../shared/message-origin";

export interface AnswersPanelProps {
  answers: AnsweredQuestion[];
  additionalNotes?: string;
  dismissed?: boolean;
  /** With `dismissed`: dismissed quietly, without telling the agent. */
  quiet?: boolean;
  /** The agent that answered with r5dctl; absent when the user answered. */
  answeredBy?: RequestAnswerer;
  /** The teammate who replied with the owner's prompt access; absent for the owner's own reply. */
  sentBy?: MessageSentBy;
  /** The move to another worker the reply made first; persisted display data. */
  workerMove?: unknown;
  /** The files the reply carries: its references to them preview them from the worker holding them. */
  attachments?: readonly MessageAttachment[];
  /** References naming this conversation's id are chips too. */
  sessionId?: string;
  /** The questions as the agent asked them, when the step that asked them is loaded: View questions shows them. */
  questions?: AIQuestion[];
  /** Names the reply among the chat's (its item's expansion scope), so that an expanded answer or note stays expanded
   * when its row remounts. */
  expansionKey: string;
}

export function AnswersPanel({ answers, additionalNotes, dismissed = false, quiet = false, answeredBy, sentBy, workerMove, attachments, sessionId, questions, expansionKey }: AnswersPanelProps) {
  // A teammate's read names no worker.
  const workers = useNamesWorkers();
  const move = describeMessageWorkerMove(workerMove, { workers });
  // Whose reply it is, unless it is the reader's own.
  const by = replierName(sentBy, useChatAccess());
  const note = replyNote({ dismissed, quiet, answeredBy, by, count: questions?.length, workers });
  return (
    <div className="space-y-2">
      {move && <p className="text-xs font-medium text-muted-foreground">{move}</p>}
      {note && <p className="text-xs font-medium text-muted-foreground">{note}</p>}
      {answers.map((a, j) => (
        <div key={j} className="space-y-1">
          <RequestMarkdown text={a.question} compact className="font-medium text-muted-foreground" />
          <div className="flex flex-wrap gap-1">
            {a.selectedOptions.map((opt, k) => (
              <div
                key={k}
                className="inline-flex min-w-0 max-w-full items-center gap-1 px-2 py-0.5 rounded border border-primary/50 text-foreground text-xs"
              >
                <RequestMarkdown text={opt} compact className="min-w-0 font-medium text-foreground" />
              </div>
            ))}
            {a.customAnswer && (
              <CustomAnswer question={a.question} text={a.customAnswer} attachments={attachments} sessionId={sessionId} expansionKey={`answers:${expansionKey}:${j}`} />
            )}
            {/* A question the reply left open: the notes stood in for its answer. */}
            {!dismissed && a.selectedOptions.length === 0 && !a.customAnswer ? <p className="text-xs text-muted-foreground">No answer</p> : null}
          </div>
        </div>
      ))}
      {additionalNotes && (
        <CappedPreview
          className="rounded-md text-xs text-muted-foreground"
          head={<p className="font-medium">{dismissed ? "Note:" : "Additional context:"}</p>}
          expansionKey={`answers:${expansionKey}:notes`}
          label={dismissed ? "View full note" : "View full context"}
          title={dismissed ? "Note" : "Additional context"}
          // Who answered or dismissed, when it wasn't the user's answer.
          description={note ?? undefined}
          regionLabel={dismissed ? "Full note" : "Full additional context"}
          full={
            <p className="whitespace-pre-wrap break-words text-sm text-foreground">
              <TypedText text={additionalNotes} attachments={attachments} sessionId={sessionId} />
            </p>
          }
        >
          <p className="whitespace-pre-wrap break-words text-sm">
            <TypedText text={additionalNotes} attachments={attachments} sessionId={sessionId} />
          </p>
        </CappedPreview>
      )}
      {questions?.length ? (
        <AskedQuestionsDialog
          questions={questions}
          answers={answers}
          notes={additionalNotes}
          dismissed={dismissed}
          quiet={quiet}
          answeredBy={answeredBy}
          by={by}
          attachments={attachments}
          sessionId={sessionId}
        />
      ) : null}
    </div>
  );
}

/** A custom answer: the user's own words, capped; its dialog names the question it answers, as plain text. */
function CustomAnswer({
  question,
  text,
  attachments,
  sessionId,
  expansionKey,
}: {
  question: string;
  text: string;
  attachments?: readonly MessageAttachment[];
  sessionId?: string;
  expansionKey: string;
}) {
  const asked = useMemo(() => markdownPlainText(question), [question]);
  return (
    <CappedPreview
      className="min-w-0 basis-full rounded-md border border-primary/40 bg-muted/20 px-2.5 py-1.5 text-xs text-foreground"
      head={<p className="mb-0.5 font-medium text-muted-foreground">Custom answer</p>}
      expansionKey={expansionKey}
      label="View full answer"
      title="Custom answer"
      description={asked || undefined}
      regionLabel="Full answer"
      full={
        <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-foreground">
          <TypedText text={text} attachments={attachments} sessionId={sessionId} />
        </p>
      }
    >
      <p className="whitespace-pre-wrap break-words leading-relaxed">
        <TypedText text={text} attachments={attachments} sessionId={sessionId} />
      </p>
    </CappedPreview>
  );
}
