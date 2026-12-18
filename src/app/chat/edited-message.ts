import type { ResponseNode } from "../../../shared/conversation";
import type { UserMessagePayload } from "../../../shared/user-message";
import type { MessageAttachment } from "../../../shared/message-attachments";
import type { ContextSelection } from "../../../shared/model-selection";
import type { ContinueChoices } from "../../../shared/session-choices";
import { messageModelFields } from "./model-selection";

type EditableUserMessageNode = ResponseNode & { type: "user_message"; content: string };

/**
 * An edited message as the embedded composer leaves it: its text, the
 * files attached (those of the original that were kept, then new uploads),
 * the provider, model and effort, and the worker (null: the conversation's).
 */
export type MessageEdit = {
  message: string;
  attachments: MessageAttachment[];
  selection: ContextSelection | null;
  workerLabel: string | null;
  /** What sending it decides where that is a choice: the editor's Send asked it. */
  choices?: ContinueChoices;
};

/** Build a new user node beside the original one, as the editor left it, with what sending it decides where
 * continuing the chat is a choice. */
export function buildEditedUserMessagePayload(
  node: EditableUserMessageNode,
  edit: MessageEdit,
  optimisticResponseId: string,
  choices?: ContinueChoices,
): UserMessagePayload {
  return {
    message: edit.message,
    // Agent is the one mode a message is sent with (an edited message from the
    // former Plan mode is sent in Agent mode).
    context: { mode: "agent", ...messageModelFields(edit.selection) },
    ...(edit.attachments.length ? { attachments: edit.attachments } : {}),
    ...(edit.workerLabel ? { workerLabel: edit.workerLabel } : {}),
    ...(choices && Object.keys(choices).length ? { choices } : {}),
    optimisticResponseId,
    parentNodeId: node.parent,
  };
}
