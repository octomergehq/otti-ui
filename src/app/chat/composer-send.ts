import type { ModelRunOptions } from "@ricsam/r5d-api/model-options";
import { sameRunOptions } from "../../../shared/model-selection";
import type { UserMessagePayload } from "../../../shared/user-message";
import type { SaveSessionDraft } from "../../../shared/session-draft";
import type { UploadedFiles } from "./use-artifact-upload";
import type { StoredPendingSend } from "./draft-storage";
import { messageModelFields } from "./model-selection";
import { bindPromptWorker } from "./worker-selection";

/**
 * Sending from the chat composer: the pipeline, the draft that feeds it
 * and the pending-send record that makes it retryable. The `ComposerDelivery`
 * says which conversation receives the message: an existing chat
 * (`existingConversationDelivery` below) or a launch's (its delivery is
 * in src/app/launch/launch-dialog.tsx). New Chat hands its messages to its
 * first-message queue instead (new-chat-queue.ts), which creates the
 * conversation, uploads and sends with the same identities.
 */

/** The parts of a send that identify it. Resending equal content retries the same message. */
export type ComposerSendContent = Pick<StoredPendingSend, "message" | "files" | "connection" | "model" | keyof ModelRunOptions | "workerLabel" | "target">;

/**
 * Whether `content` retries `pending` rather than being a new message. A retry
 * keeps the message identity, so a lost acknowledgement never delivers twice
 * and New Chat never creates a second conversation for one message.
 */
export function isSameSendContent(pending: StoredPendingSend, content: ComposerSendContent): boolean {
  return (
    pending.message === content.message &&
    JSON.stringify(pending.connection ?? null) === JSON.stringify(content.connection ?? null) &&
    pending.model === content.model &&
    sameRunOptions(pending, content) &&
    pending.workerLabel === content.workerLabel &&
    JSON.stringify(pending.files ?? []) === JSON.stringify(content.files ?? []) &&
    JSON.stringify(pending.target ?? null) === JSON.stringify(content.target ?? null)
  );
}

/** The one message shape both entry points deliver. */
export function composerMessagePayload(pending: StoredPendingSend, { attachments, inText }: UploadedFiles): UserMessagePayload {
  return {
    message: inText(pending.message),
    ...(attachments.length ? { attachments } : {}),
    // Agent is the one mode a user sends; a remediation session's fixed
    // mode wins on the server. The provider, model and options are the
    // composer's; none: the project and branch's default model.
    context: { mode: "agent", ...messageModelFields(pending) },
    optimisticResponseId: pending.optimisticResponseId,
    ...(pending.workerLabel ? { workerLabel: pending.workerLabel } : {}),
    ...(pending.delivery ? { delivery: pending.delivery } : {}),
  };
}

/** Which conversation receives a composed message: the lifecycle boundary between the entry points. */
export interface ComposerDelivery {
  /**
   * Make the receiving conversation ready and return its id: an existing chat
   * binds its first worker; New Chat creates the conversation, using the
   * message identity as its id so a retry reuses it.
   */
  prepare(pending: StoredPendingSend): Promise<string>;
  deliver(sessionId: string, payload: UserMessagePayload): Promise<unknown>;
  /**
   * An open chat reports delivery failures in its own error banner, which also
   * covers its connection's automatic resends. Without an open conversation,
   * the composer reports them.
   */
  reportsDeliveryErrors: boolean;
}

export type ComposerSendStage = "prepare" | "upload" | "deliver";
/** `message`: the text as it went, which names its files as they were saved. */
export type ComposerSendResult = { ok: true; sessionId: string; message: string } | { ok: false; stage: ComposerSendStage; error: unknown };
/** Uploads the composer's files to a conversation, on the worker their message goes to (`useArtifactUpload`). */
type ComposerUpload = (sessionId: string, workerLabel: string | null) => Promise<UploadedFiles>;

/**
 * Prepare the conversation, upload the draft's files to it, then deliver the
 * message with those files as its attachments. The files go to the worker the
 * message names: delivering it is what moves the chat there, also off a worker
 * that is offline or was removed. Every stage is idempotent for one pending
 * send, so a failed send is retried by sending the same draft again.
 */
export async function sendComposerMessage(pending: StoredPendingSend, delivery: ComposerDelivery, upload: ComposerUpload): Promise<ComposerSendResult> {
  let stage: ComposerSendStage = "prepare";
  try {
    const sessionId = await delivery.prepare(pending);
    stage = "upload";
    const payload = composerMessagePayload(pending, await upload(sessionId, pending.workerLabel ?? null));
    stage = "deliver";
    await delivery.deliver(sessionId, payload);
    return { ok: true, sessionId, message: payload.message };
  } catch (error) {
    return { ok: false, stage, error };
  }
}

/**
 * Save the composed message as the open conversation's draft instead of
 * sending it: prepare the conversation exactly as a send does (a chat
 * without a worker binds the shown one), upload the files to it, then save the
 * draft under the attempt's identity. Saving the same attempt again is safe:
 * the server recognises a repeated save. New Chat saves drafts through its
 * first-message queue (new-chat-queue.ts).
 */
export async function saveComposerDraft(
  pending: StoredPendingSend,
  delivery: ComposerDelivery,
  upload: ComposerUpload,
  save: (sessionId: string, draft: SaveSessionDraft) => Promise<unknown>,
  options: { workerLabel: string | null },
): Promise<ComposerSendResult> {
  let stage: ComposerSendStage = "prepare";
  try {
    const sessionId = await delivery.prepare(pending);
    stage = "upload";
    const { attachments, inText } = await upload(sessionId, options.workerLabel);
    const message = inText(pending.message);
    stage = "deliver";
    await save(sessionId, {
      id: pending.optimisticResponseId,
      expectedRevision: null,
      message,
      attachments,
      context: messageModelFields(pending),
      workerLabel: options.workerLabel,
    });
    return { ok: true, sessionId, message };
  } catch (error) {
    return { ok: false, stage, error };
  }
}

/**
 * An existing chat: bind its first worker if needed, then send through the
 * chat's connection. Later worker choices belong to the message and are
 * applied by the runner at delivery, never while the composer queues it.
 */
export function existingConversationDelivery(conversation: {
  sessionId: string;
  /** The worker the conversation is bound to; null until its first message binds one. */
  workerLabel: string | null;
  /** Whether a first worker may be bound now (nothing is running). */
  canBindWorker: boolean;
  bindWorker: (label: string) => Promise<string | null>;
  send: (payload: UserMessagePayload) => Promise<unknown>;
}): ComposerDelivery {
  return {
    // The open chat's error banner reports delivery failures, including its connection's automatic resends.
    reportsDeliveryErrors: true,
    async prepare(pending) {
      if (!conversation.workerLabel) await bindPromptWorker({
        selectedLabel: pending.workerLabel ?? null,
        persistedLabel: null,
        canBind: conversation.canBindWorker,
        bind: conversation.bindWorker,
      });
      return conversation.sessionId;
    },
    deliver: (_sessionId, payload) => conversation.send(payload),
  };
}
