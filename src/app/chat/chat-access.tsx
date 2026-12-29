import { createContext, useContext } from "react";
import { describeMessageOriginParts, sentByName, type MessageAttributionInput, type MessageSentBy } from "../../../shared/message-origin";
import { readerSessionPath } from "../../../shared/public-sessions";
import { replySentBy } from "../../../shared/tool-display-data";

/**
 * How the transcript on screen may be used. Its owner acts in it; a team
 * member reads a shared session, and anyone reads a published one (`team`
 * PUBLIC_READ_TEAM): no composer, no controls that change anything or reach
 * a worker, no MCP App views, and links to the other sessions of the
 * conversation open their team pages (their public pages); the owner's own
 * messages carry the owner's name. The owner's preview of a chat from Latest
 * (`preview`) shows the owner's own links but answers nothing: its questions
 * and requests say to open the chat to answer them. An archived branch's chat
 * (`archived`) is read-only for its owner too until the branch is unarchived:
 * no composer, edit, rewind or fork, and its questions and requests say to
 * unarchive it. So is an archived conversation (`archivedSession`), whose
 * questions and requests say to unarchive it. In a team's own chat (`viewerId`)
 * every member acts as in one of theirs, and each message names who wrote it.
 */
export type ChatAccess =
  | {
      readOnly: false;
      preview?: boolean;
      archived?: boolean;
      archivedSession?: boolean;
      /** In a team's own chat, the member at the transcript: the messages they wrote read "You". */
      viewerId?: string | null;
      /** There, for a member who neither started the chat nor is an admin of the team: they can't remove a line that names
       * who deleted a message. */
      deletedLinesStay?: boolean;
    }
  | {
      readOnly: true;
      /** The team it is read through; `PUBLIC_READ_TEAM` for a published conversation, which anyone reads. */
      team: string;
      /** The session routes' base path for this read (`/api/teams/<team>/sessions`, `/api/public/sessions`). */
      basePath: string;
      /** The session owner's name, over their messages as the landing page's demo shows them; null when the
       * reader is the owner, whose messages need no label, as in their own chat. */
      ownerName: string | null;
      /** The signed-in reader: the messages they wrote with the owner's prompt access read "You". */
      viewerId?: string | null;
      /** The reader has the owner's prompt access: they answer the agent's questions and its requests for environment
       * values, pin messages, edit them and go back to an earlier point. */
      prompts?: boolean;
    };

const OWNER: ChatAccess = { readOnly: false };
export const ChatAccessContext = createContext<ChatAccess>(OWNER);

export function useChatAccess(): ChatAccess {
  return useContext(ChatAccessContext);
}

/** Whether the person at the transcript on screen reads the agent's requests without answering them: a team member
 * without the owner's prompt access, and anyone reading a published conversation. */
export function readsRequestsOnly(access: ChatAccess): boolean {
  return access.readOnly && !access.prompts;
}

/** Whether the person at the transcript on screen may edit its messages and go back in it (Continue from here): its
 * owner, and a teammate with the owner's prompt access; never in an archived chat or a preview of one. */
export function mayRewind(access: ChatAccess): boolean {
  return access.readOnly ? access.prompts === true : !access.archived && !access.preview;
}

/**
 * Whether the transcript on screen names the workers its conversation ran on:
 * its owner's chat does; a teammate's read of a shared session never does.
 * There, turn dividers show the model and effort only, and rows, notes,
 * details and attributions leave the worker out; raw tool output (results'
 * JSON, shell output) stays as the conversation recorded it, since the whole
 * transcript is shared.
 */
export function useNamesWorkers(): boolean {
  return !useChatAccess().readOnly;
}

const NO_WORKERS: readonly string[] = [];
/**
 * The workers the loaded records of the transcript on screen name (each
 * step's `fileOrigin.worker`, a message's sender and move), which the
 * transcript provides: where a template of the platform's text quotes one
 * without the word "worker", a teammate's read leaves it out there too
 * (`withoutWorkerNames`). None outside a transcript.
 */
export const RecordedWorkersContext = createContext<readonly string[]>(NO_WORKERS);

export function useRecordedWorkers(): readonly string[] {
  return useContext(RecordedWorkersContext);
}

/** Where another session of the conversation opens: its owner's chat route,
 * or its page in the team a member reads it through, or its public page. */
export function useSessionHref(): (sessionId: string, ownerPath: string) => string {
  const access = useChatAccess();
  return (sessionId, ownerPath) => (access.readOnly ? readerSessionPath(access.team, sessionId) : ownerPath);
}

/** Who sent the owner's message, as a teammate reads it in a shared session
 * (`ownerName`): the owner's name, with the message's title when it has
 * one ("Alex Kim · Deploy check", where the owner reads "You · Deploy check"). */
export function ownerMessageLabel(ownerName: string, message: MessageAttributionInput): string {
  const parts = describeMessageOriginParts(message);
  return parts.kind === "user" && parts.subject ? `${ownerName} · ${parts.subject}` : ownerName;
}

/** Who gave a reply to the agent's questions, by name, as the chat on screen says it: the teammate who gave it with the
 * owner's prompt access or in the team's own chat (`sentBy`), or in a teammate's read the owner; null for the reader's own. */
export function replierName(sentBy: MessageSentBy | undefined, access: ChatAccess): string | null {
  if (sentBy) return access.viewerId === sentBy.userId ? null : sentByName(sentBy);
  return access.readOnly ? access.ownerName : null;
}

/** Who else gave a recorded reply to the agent's environment request, by name: another member in a team's own chat, a
 * teammate with the owner's prompt access, or in a teammate's read the owner. Null for the reader's own, and for another
 * agent's, which the record names itself. */
export function replierOf(result: { sentBy?: unknown; answeredBy?: unknown } | undefined, access: ChatAccess): string | null {
  return result && !result.answeredBy ? replierName(replySentBy(result.sentBy), access) : null;
}

/** Who wrote a message that names its writer, a teammate with the owner's prompt access or a member in the team's own
 * chat: their name for every other reader, or "You" for the one reading their own; with the message's title when it has
 * one. */
export function teammateMessageLabel(sentBy: MessageSentBy, access: ChatAccess, message: MessageAttributionInput): string {
  const who = access.viewerId && access.viewerId === sentBy.userId ? "You" : sentByName(sentBy);
  const parts = describeMessageOriginParts(message);
  return parts.kind === "user" && parts.subject ? `${who} · ${parts.subject}` : who;
}
