/**
 * What the person at an open chat does to it besides writing in its composer: save, send and discard its drafts, go back
 * to an earlier point (Continue from here), send an edit of an earlier message and reply to the agent's requests. The
 * owner's chat has them, and a shared chat's page for a teammate with prompt access, each through its own transport
 * (`useChat`).
 *
 * What continuing the chat decides is asked first, where that is a choice: a move asks before anything happens, an edit's
 * Send asks in its editor, and the inputs without room for a popover ask in a dialog (`dialog`) what the server refused
 * them for leaving open.
 */
import { useCallback, useMemo, useRef, type ReactNode } from "react";
import { apiErrorMessage } from "@/api/api-error";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import type { ContinueChoicePlan, ContinueChoices } from "../../../shared/session-choices";
import type { DraftActions } from "./drafts-banner";
import type { MessageEdit } from "./edited-message";
import { useContinueWithChoices, type ContinueTrigger } from "./session-choices-ui";
import type { useChat } from "./use-chat";

type Chat = ReturnType<typeof useChat>;
type ChatChanges = {
  /** Sends with what the dialog chose; a cancelled dialog leaves the form as it is. */
  sentWithChoices: (action: (choices?: ContinueChoices) => Promise<unknown>, options: { trigger: ContinueTrigger; confirmLabel: string }) => Promise<void>;
  draftActions: DraftActions;
  /** Continue from here: the item the chat goes on from. */
  moveHead: (nodeId: string) => Promise<void>;
  editMessage: (nodeId: string, edit: MessageEdit) => Promise<"sent" | "cancelled" | "failed">;
  /** What sending an edit of a message asks: from the edited message's parent, where its new branch starts. */
  loadEditChoices: (nodeId: string) => Promise<ContinueChoicePlan>;
  answerQuestions: (reply: Parameters<Chat["handleSubmitAnswers"]>[0]) => Promise<void>;
  /** Gives the values of an environment request, or says why not. */
  provideEnvironment: (reply: Parameters<Chat["handleSubmitEnvValues"]>[0]) => Promise<void>;
  dismissRequest: (dismissal: Parameters<Chat["handleDismissRequest"]>[0]) => Promise<void>;
  dialog: ReactNode;
};

export function useChatChanges({
  sessionId,
  chat,
  headMoveRefusal,
  onBranchSwitched,
}: {
  sessionId: string;
  chat: Pick<
    Chat,
    | "saveDraft" | "sendDraft" | "discardDraft" | "moveConversationHead" | "goBack" | "editUserMessage" | "handleSubmitAnswers" | "handleSubmitEnvValues" | "handleDismissRequest"
    | "readContinueChoices" | "reportError" | "state"
  >;
  /** Why the chat can't go back to an earlier point (`cliHeadMoveRefusal`); null when it can. */
  headMoveRefusal: string | null;
  /** The chat switched back to the branch it was on at that point. */
  onBranchSwitched?: (branchName: string) => void;
}): ChatChanges {
  const { saveDraft, sendDraft, discardDraft, moveConversationHead, goBack, editUserMessage, handleSubmitAnswers, handleSubmitEnvValues, handleDismissRequest, readContinueChoices, reportError } = chat;
  const { responses } = chat.state.conversation;
  const { run, ask, dialog } = useContinueWithChoices(sessionId);
  const sentWithChoices = useCallback<ChatChanges["sentWithChoices"]>(
    async (action, options) => {
      if (!(await run(action, options))) throw new Error("Not sent: choose how continuing this chat goes to send it.");
    },
    [run],
  );

  const draftActions = useMemo(
    (): DraftActions => ({
      save: (draft, content) => saveDraft({ id: draft.id, expectedRevision: draft.revision, ...content }),
      send: async (draft, delivery) => {
        await sentWithChoices(
          (choices) => sendDraft({ id: draft.id, revision: draft.revision, ...(delivery ? { delivery } : {}), ...(choices ? { choices } : {}) }),
          { trigger: "send", confirmLabel: "Send" },
        );
      },
      discard: (draft) => discardDraft(draft),
    }),
    [discardDraft, saveDraft, sendDraft, sentWithChoices],
  );

  // Continue from here asks what a rollback decides: the branch the conversation
  // was on there and the subagents started after it, in a dialog, before anything moves.
  const continueFrom = useCallback(
    async (nodeId: string): Promise<boolean> => {
      let plan: ContinueChoicePlan;
      try {
        plan = await readContinueChoices("head", nodeId);
      } catch (cause) {
        reportError(apiErrorMessage(cause, "Could not check what continuing from here does"));
        return false;
      }
      for (let attempt = 0; attempt < 3; attempt++) {
        const choices = await ask(plan, { sessionId, trigger: "rollback", confirmLabel: "Continue from here" });
        if (!choices) return false;
        try {
          const moved = await moveConversationHead(nodeId, choices);
          if (moved && choices.branch === "switch" && plan.branch) onBranchSwitched?.(plan.branch.nodeBranch);
          return moved;
        } catch (cause) {
          // A choice that appeared meanwhile: ask it.
          const refusal = choiceRefusalOf(cause);
          if (!refusal || "workingSubagents" in refusal.choices) return false;
          plan = refusal.choices;
        }
      }
      return false;
    },
    [ask, moveConversationHead, onBranchSwitched, readContinueChoices, reportError, sessionId],
  );
  const moveHead = useCallback(
    async (nodeId: string) => {
      if (headMoveRefusal) reportError(headMoveRefusal);
      else await goBack(() => continueFrom(nodeId));
    },
    [continueFrom, goBack, headMoveRefusal, reportError],
  );

  const editPlans = useRef(new Map<string, ContinueChoicePlan>());
  const editMessage = useCallback<ChatChanges["editMessage"]>(
    async (nodeId, edit) => {
      if (headMoveRefusal) {
        reportError(headMoveRefusal);
        return "failed";
      }
      if (responses[nodeId]?.type !== "user_message") {
        reportError("The message is no longer available to edit");
        return "failed";
      }
      // What sending it decides was asked in its Send's popover; a refusal for a
      // choice that appeared meanwhile goes back to the editor, which asks it.
      const sent = await editUserMessage(nodeId, edit, edit.choices);
      const plan = editPlans.current.get(nodeId);
      if (sent && edit.choices?.branch === "switch" && plan?.branch) onBranchSwitched?.(plan.branch.nodeBranch);
      return sent ? "sent" : "failed";
    },
    [editUserMessage, headMoveRefusal, onBranchSwitched, reportError, responses],
  );
  const loadEditChoices = useCallback(
    async (nodeId: string) => {
      const plan = await readContinueChoices("message", responses[nodeId]?.parent ?? null);
      editPlans.current.set(nodeId, plan);
      return plan;
    },
    [readContinueChoices, responses],
  );

  const answerQuestions = useCallback<ChatChanges["answerQuestions"]>(
    (reply) => sentWithChoices((choices) => handleSubmitAnswers({ ...reply, ...(choices ? { choices } : {}) }), { trigger: "reply", confirmLabel: "Continue" }),
    [handleSubmitAnswers, sentWithChoices],
  );
  const provideEnvironment = useCallback<ChatChanges["provideEnvironment"]>(
    (reply) => sentWithChoices((choices) => handleSubmitEnvValues({ ...reply, ...(choices ? { choices } : {}) }), { trigger: "reply", confirmLabel: "Save" }),
    [handleSubmitEnvValues, sentWithChoices],
  );
  // A quiet dismissal continues nothing: it asks nothing.
  const dismissRequest = useCallback<ChatChanges["dismissRequest"]>(
    (dismissal) =>
      dismissal.quiet
        ? handleDismissRequest(dismissal)
        : sentWithChoices((choices) => handleDismissRequest({ ...dismissal, ...(choices ? { choices } : {}) }), { trigger: "reply", confirmLabel: "Dismiss" }),
    [handleDismissRequest, sentWithChoices],
  );

  return { sentWithChoices, draftActions, moveHead, editMessage, loadEditChoices, answerQuestions, provideEnvironment, dismissRequest, dialog };
}
