import { z } from "zod";
import { RuntimeId } from "./runtime/protocol";
import { FILENAME_MAX_LENGTH, MESSAGE_FILES_MAX, messageAttachmentsSchema, type MessageAttachment } from "./message-attachments";
import { titleLine } from "./message-words";
import { modelConnectionSchema, modelIdSchema, type ContextSelection } from "./model-selection";
import { modelRunOptionFields } from "@ricsam/r5d-api/model-options";
import { sentByName, type MessageSentBy } from "./message-origin";
import { continueChoicesSchema } from "./session-choices";

/**
 * One of a conversation's drafts: a message saved instead of sent, by its
 * owner, by a teammate with the owner's prompt access or by an agent with
 * otti. A conversation holds several. They are stored with the conversation,
 * so any of the owner's devices shows them, and so does its page for everyone
 * it is shared with; their files are already uploaded to the worker. Nothing
 * runs until a person sends one. The chat shows them as chips in a banner
 * above the composer: opening one puts it in the composer, and sending it
 * accepts it as an ordinary message (its `id` is the message's input ID),
 * removing the draft in the same transaction. Whoever sends a draft, the owner
 * or a teammate with prompt access, it is then their message, also one an
 * agent wrote.
 *
 * Every save names the revision it replaces (`expectedRevision`): an edit made
 * meanwhile on another device, or by somebody else, is never overwritten, and a
 * retried save of the same content is recognised. A conversation published to
 * the web shows none.
 */
export type SessionDraft = {
  /** The message identity the draft is sent with; it stays across saves. */
  id: string;
  /** Increases with every save. */
  revision: number;
  message: string;
  /** Files uploaded with the draft, each with the worker that holds it. */
  attachments: MessageAttachment[];
  /** The provider, model and options the message is sent with; empty: the scope's default model. */
  context: ContextSelection;
  /** The worker the message is sent to; null: the conversation's worker. */
  workerLabel: string | null;
  /** The agent that wrote it with otti; null: a person wrote it. */
  author: SessionDraftAuthor | null;
  /** The owner changed it since an agent wrote it: that agent may no longer replace or withdraw it. */
  editedByOwner: boolean;
  /** The teammate who saved it last, with the owner's prompt access (their name and handle as they were then): it is
   * theirs until the owner saves it. Null: the owner, or the agent that wrote it, saved it last. */
  savedBy: MessageSentBy | null;
  /** The teammate with the owner's prompt access who took it out of the chat's queue, where it waited as a message: the
   * chat says so until the owner saves, sends or discards it, which a teammate can't discard. Null for any other. */
  takenOutBy: MessageSentBy | null;
  /** How far it is, of a chat's first message that New Chat still brings from the browser it was written in. Null for any
   * other. */
  arriving: DraftArrivingState | null;
  /** The names of the files that only that browser has. It goes on uploading them when somebody else has saved the draft
   * meanwhile. Empty for any other draft. */
  missingFiles: string[];
  createdAt: string;
  updatedAt: string;
};

/**
 * How far a chat's first message is. New Chat creates a chat with its message as a draft of the chat's own ID, then
 * uploads the message's files from the browser they are in, and sends the draft. So the chat holds its message from the
 * start, whatever becomes of that browser.
 *
 * - `sending`: the browser is at it. It says so again and again (`ARRIVING_MARK_MS`).
 * - `stopped`: it isn't. It was closed or went offline, it waits for the chat's worker, or the message was refused. It
 *   goes on once it can; until then anyone who has the draft can change it, send it or discard it. From their first save
 *   on it is a draft like any other, which that browser no longer sends, but still brings the missing files of.
 */
export const DRAFT_ARRIVING_STATES = ["sending", "stopped"] as const;
export type DraftArrivingState = (typeof DRAFT_ARRIVING_STATES)[number];

/** For how long a browser's word that it is bringing a chat's first message holds, and how often it says so. */
export const ARRIVING_MARK_MS = 60_000;
export const ARRIVING_RENEW_MS = 20_000;
/** How long it holds once the page goes away: a reload's next page, or another tab, takes it up again within that. */
export const ARRIVING_LEAVING_MS = 20_000;
/** The `code` of what is refused while a chat's first message is being sent: deleting the chat, or archiving it. */
export const FIRST_MESSAGE_ARRIVING = "first_message_arriving";

/** The agent session that wrote a draft with otti, as its credential names it (never what the caller says). */
export type SessionDraftAuthor = { kind: "agent"; sessionId: string; sessionName?: string; workerLabel?: string };

/** The `code` of a refusal for a draft that somebody changed, sent or discarded since the chat opened it. */
export const DRAFT_CHANGED = "draft_changed";

/** The drafts one conversation holds at most: a save beyond them is refused until one is sent or discarded. */
export const SESSION_DRAFTS_MAX = 50;

export const sessionDraftAuthorSchema = z.object({
  kind: z.literal("agent"),
  sessionId: z.string(),
  sessionName: z.string().optional(),
  workerLabel: z.string().optional(),
});

/** A worker label, as a message's `workerLabel` names it. */
export const messageWorkerLabelSchema = z.string().regex(/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,62}$/);

/** The model fields of a draft or a queued-message edit: a model is always named with its connection. */
export const messageSelectionSchema = z
  .object({ connection: modelConnectionSchema.optional(), model: modelIdSchema.optional(), ...modelRunOptionFields })
  .strict()
  .refine((selection) => !selection.model || !!selection.connection, { message: "A model is named with its connection", path: ["connection"] });

/** A draft as a chat session carries it. */
export const sessionDraftSchema = z.object({
  id: z.string(),
  revision: z.number().int().min(1),
  message: z.string(),
  attachments: messageAttachmentsSchema,
  context: z.object({ connection: modelConnectionSchema.optional(), model: z.string().optional(), ...modelRunOptionFields }),
  workerLabel: z.string().nullable(),
  author: sessionDraftAuthorSchema.nullable(),
  editedByOwner: z.boolean(),
  savedBy: z.object({ userId: z.string(), name: z.string(), handle: z.string() }).nullable().default(null),
  takenOutBy: z.object({ userId: z.string(), name: z.string(), handle: z.string() }).nullable().default(null),
  arriving: z.enum(DRAFT_ARRIVING_STATES).nullable().default(null),
  missingFiles: z.array(z.string()).default([]),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** Whose draft it is now: the teammate who saved it last, else the agent that wrote it until the owner saved it, else
 * its chat's owner. */
export function sessionDraftWriter(draft: Pick<SessionDraft, "author" | "editedByOwner" | "savedBy">): { kind: "teammate"; teammate: MessageSentBy } | { kind: "agent"; agent: SessionDraftAuthor } | { kind: "owner" } {
  if (draft.savedBy) return { kind: "teammate", teammate: draft.savedBy };
  return draft.author && !draft.editedByOwner ? { kind: "agent", agent: draft.author } : { kind: "owner" };
}

/** Who changed a draft since somebody opened it, as a sentence. `reader`: the teammate with prompt access who has it
 * open, with the name of the chat's owner; null for the owner. */
export function sessionDraftChange(draft: Pick<SessionDraft, "author" | "editedByOwner" | "savedBy">, reader: { userId: string; ownerName: string } | null): string {
  const writer = sessionDraftWriter(draft);
  const own = writer.kind === "teammate" ? writer.teammate.userId === reader?.userId : writer.kind === "owner" && !reader;
  if (own) return "This draft changed since you opened it, on another device.";
  const who = writer.kind === "teammate" ? sentByName(writer.teammate) : writer.kind === "agent" ? "The agent that wrote this draft" : (reader?.ownerName ?? "The chat's owner");
  return `${who} changed ${writer.kind === "agent" ? "it" : "this draft"} since you opened it.`;
}

/** A draft's line for a chip (`titleLine`) as a person reads it (`read`): at most `max` characters. */
export function sessionDraftTitle(draft: Pick<SessionDraft, "message">, read: (line: string) => string, max = 80): string {
  const line = read(titleLine(draft.message));
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const draftContentFields = {
  // As long as a message may be (`@ricsam/r5d-api/message-length`): the server refuses a longer one and says so.
  message: z.string(),
  attachments: messageAttachmentsSchema,
  context: messageSelectionSchema,
  workerLabel: messageWorkerLabelSchema.nullable(),
};

/** `PUT /api/sessions/:id/draft`: create a draft (`expectedRevision` null) or replace the revision named of the draft `id`.
 * `arriving`: New Chat saves its first message with the files it has uploaded, and sends it next. `filesShown`: the names of
 * the files that the editor has shown, of a draft whose files were still to come as it opened: one that it hasn't shown stays
 * in the draft, though the save doesn't hold it. */
export const saveSessionDraftSchema = z
  .object({
    id: RuntimeId,
    expectedRevision: z.number().int().min(1).nullable(),
    ...draftContentFields,
    arriving: z.literal(true).optional(),
    filesShown: z.array(z.string()).optional(),
  })
  .strict()
  .refine((draft) => !!draft.message.trim() || draft.attachments.length > 0, { message: "A draft needs text or an attachment", path: ["message"] });
export type SaveSessionDraft = z.infer<typeof saveSessionDraftSchema>;

/** What New Chat creates a chat with (`first`): the message it sends there, or a draft. The chat has it from the start, as
 * a draft of the chat's own ID. `files`: the names of its files, which are uploaded to the chat next. */
export const firstMessageSchema = z
  .object({
    kind: z.enum(["message", "draft"]),
    message: draftContentFields.message,
    context: draftContentFields.context,
    files: z.array(z.string().min(1).max(FILENAME_MAX_LENGTH)).max(MESSAGE_FILES_MAX),
  })
  .strict()
  .refine((first) => !!first.message.trim() || first.files.length > 0, { message: "A message needs text or a file", path: ["message"] });
export type FirstMessage = z.infer<typeof firstMessageSchema>;

/** What a chat's first message is once it is no longer New Chat's to bring: `sent`, from anywhere; `taken`, a draft that
 * somebody saved as theirs, with the files it still lacks and the worker they go to (null: its chat has none); or `gone`,
 * discarded, or deleted with its chat. */
export type FirstMessageEnd = { state: "sent" } | { state: "taken"; missingFiles: string[]; workerLabel: string | null } | { state: "gone" };
/** What became of `first` as the chat was created: `sent`, a message without files, which the chat's worker could take; or
 * `saved`, as the chat's draft at `revision`, for New Chat to go on with. A request repeated later may find any other end. */
export const firstMessageOutcomeSchema = z.discriminatedUnion("state", [
  z.object({ state: z.literal("saved"), revision: z.number().int().min(1) }),
  z.object({ state: z.literal("sent") }),
  z.object({ state: z.literal("taken"), missingFiles: z.array(z.string()), workerLabel: z.string().nullable() }),
  z.object({ state: z.literal("gone") }),
]);
export type FirstMessageOutcome = z.infer<typeof firstMessageOutcomeSchema>;

/** `POST /api/sessions/:id/draft/arriving`: the browser that brings a chat's first message says that it is at it
 * (`sending`), that its page goes away, perhaps to come back (`leaving`), or that it stopped. */
export const draftArrivingSchema = z.object({ state: z.enum(["sending", "leaving", "stopped"]) }).strict();
export type MarkDraftArriving = z.infer<typeof draftArrivingSchema>;
/** Its answer: the message is still that browser's to bring (`arriving`), or how it ended. Nothing else says that it did: a
 * browser that hears no such answer keeps the message with its files. */
export type DraftArrivingAnswer = { state: "arriving" } | FirstMessageEnd;

/** `DELETE /api/sessions/:id/draft`: discard exactly the revision the client shows. */
export const discardSessionDraftSchema = z.object({ id: RuntimeId, revision: z.number().int().min(1) }).strict();
export type DiscardSessionDraft = z.infer<typeof discardSessionDraftSchema>;

/** `POST /api/sessions/:id/draft/send`: send exactly the revision the client shows. */
export const sendSessionDraftSchema = z
  .object({
    id: RuntimeId,
    revision: z.number().int().min(1),
    delivery: z.enum(["queue", "steer", "force"]).optional(),
    // What sending it decides where continuing the chat is a choice.
    choices: continueChoicesSchema.optional(),
  })
  .strict();
export type SendSessionDraft = z.infer<typeof sendSessionDraftSchema>;

/**
 * `PATCH /api/sessions/:id/queue/:key`: what an edit of a queued message
 * changes. Each field replaces the recorded one: the text, the
 * delivery, the files attached (empty: none), the provider, model and options
 * (empty: the scope's default model) and the worker (null: the
 * conversation's). The edit is a new input that keeps the card's queue time.
 */
export const queuedMessageUpdateSchema = z
  .object({
    message: z.string().optional(),
    delivery: z.enum(["queue", "steer", "force"]).optional(),
    attachments: messageAttachmentsSchema.optional(),
    context: messageSelectionSchema.optional(),
    workerLabel: messageWorkerLabelSchema.nullable().optional(),
  })
  .strict();
export type QueuedMessageUpdate = z.infer<typeof queuedMessageUpdateSchema>;

/** Whether two drafts hold the same content (a retried save is recognised by it). */
export function sameDraftContent(
  left: Pick<SessionDraft, "message" | "attachments" | "context" | "workerLabel">,
  right: Pick<SessionDraft, "message" | "attachments" | "context" | "workerLabel">,
): boolean {
  return (
    left.message === right.message &&
    (left.workerLabel ?? null) === (right.workerLabel ?? null) &&
    stableJson(left.attachments) === stableJson(right.attachments) &&
    stableJson(left.context) === stableJson(right.context)
  );
}

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, item) =>
    item && typeof item === "object" && !Array.isArray(item)
      ? Object.fromEntries(Object.entries(item as Record<string, unknown>).sort(([a], [b]) => a.localeCompare(b)))
      : item,
  );
}
