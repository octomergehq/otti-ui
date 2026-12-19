import { z } from "zod";
import { RuntimeId } from "./runtime/protocol";
import { messageAttachmentsSchema, type MessageAttachment } from "./message-attachments";
import { modelConnectionSchema, modelIdSchema, type ContextSelection } from "./model-selection";
import { modelEffortSchema } from "@ricsam/r5d-api/model-efforts";
import { continueChoicesSchema } from "./session-choices";

/**
 * One of a conversation's drafts: a message saved instead of sent, by its
 * owner or by an agent with otti. A conversation holds several. They are
 * stored with the conversation, so any of the owner's devices shows them;
 * their files are already uploaded to the worker. Nothing runs until the owner
 * sends one. The chat shows them as chips in a banner above the composer:
 * opening one puts it in the composer, and sending it accepts it as an
 * ordinary message (its `id` is the message's input ID), removing the draft in
 * the same transaction. Only the owner sends a draft, also one an agent wrote:
 * it is then the owner's message.
 *
 * Every save names the revision it replaces (`expectedRevision`): an edit made
 * on another device meanwhile is never overwritten, and a retried save of the
 * same content is recognised. A team member reading a shared conversation
 * never sees its drafts.
 */
export type SessionDraft = {
  /** The message identity the draft is sent with; it stays across saves. */
  id: string;
  /** Increases with every save. */
  revision: number;
  message: string;
  /** Files uploaded with the draft, each with the worker that holds it. */
  attachments: MessageAttachment[];
  /** The provider, model and effort the message is sent with; empty: the scope's default model. */
  context: ContextSelection;
  /** The worker the message is sent to; null: the conversation's worker. */
  workerLabel: string | null;
  /** The agent that wrote it with otti; null: the owner wrote it. */
  author: SessionDraftAuthor | null;
  /** The owner changed it since an agent wrote it: that agent may no longer replace or withdraw it. */
  editedByOwner: boolean;
  createdAt: string;
  updatedAt: string;
};

/** The agent session that wrote a draft with otti, as its credential names it (never what the caller says). */
export type SessionDraftAuthor = { kind: "agent"; sessionId: string; sessionName?: string; workerLabel?: string };

/** As long as a message may be. */
export const SESSION_DRAFT_MAX_CHARS = 256_000;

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
  .object({ connection: modelConnectionSchema.optional(), model: modelIdSchema.optional(), effort: modelEffortSchema.optional() })
  .strict()
  .refine((selection) => !selection.model || !!selection.connection, { message: "A model is named with its connection", path: ["connection"] });

/** A draft as a chat session carries it. */
export const sessionDraftSchema = z.object({
  id: z.string(),
  revision: z.number().int().min(1),
  message: z.string(),
  attachments: messageAttachmentsSchema,
  context: z.object({ connection: modelConnectionSchema.optional(), model: z.string().optional(), effort: modelEffortSchema.optional() }),
  workerLabel: z.string().nullable(),
  author: sessionDraftAuthorSchema.nullable(),
  editedByOwner: z.boolean(),
  createdAt: z.string(),
  updatedAt: z.string(),
});

/** A draft's first line, for a chip or a list: at most `max` characters. */
export function sessionDraftTitle(draft: Pick<SessionDraft, "message">, max = 80): string {
  const line = draft.message.split("\n").map((part) => part.trim()).find(Boolean) ?? "";
  return line.length > max ? `${line.slice(0, max - 1)}…` : line;
}

const draftContentFields = {
  message: z.string().max(SESSION_DRAFT_MAX_CHARS),
  attachments: messageAttachmentsSchema,
  context: messageSelectionSchema,
  workerLabel: messageWorkerLabelSchema.nullable(),
};

/** `PUT /api/sessions/:id/draft`: create a draft (`expectedRevision` null) or replace the revision named of the draft `id`. */
export const saveSessionDraftSchema = z
  .object({ id: RuntimeId, expectedRevision: z.number().int().min(1).nullable(), ...draftContentFields })
  .strict()
  .refine((draft) => !!draft.message.trim() || draft.attachments.length > 0, { message: "A draft needs text or an attachment", path: ["message"] });
export type SaveSessionDraft = z.infer<typeof saveSessionDraftSchema>;

/** `DELETE /api/sessions/:id/draft`: discard exactly the revision the client shows. */
export const discardSessionDraftSchema = z.object({ id: RuntimeId, revision: z.number().int().min(1) }).strict();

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
 * delivery, the files attached (empty: none), the provider, model and effort
 * (empty: the scope's default model) and the worker (null: the
 * conversation's). The edit is a new input that keeps the card's queue time.
 */
export const queuedMessageUpdateSchema = z
  .object({
    message: z.string().max(SESSION_DRAFT_MAX_CHARS).optional(),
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
