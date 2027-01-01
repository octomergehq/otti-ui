/**
 * The message editors: the composer (composer.tsx) in the place of a
 * draft, an earlier message or a queued message, with that message's text,
 * files, model and worker, and Cancel / Save / Send. It is the chat input's
 * box with an edit's lifecycle: the files the message uploaded already show
 * beside the new ones (which upload when it is saved or sent), a draft and a
 * queued message show the conversation's context meter, and Escape cancels, as
 * Back does on a phone;
 * Ctrl/⌘+Enter sends (or saves when the editor only saves).
 *
 * What Save and Send do belongs to the caller: a draft saves (and Send saves,
 * then sends it), a queued message saves its replacement, an earlier message
 * sends a new branch from where the original was sent.
 *
 * Its model menu offers the models the message may run on (`cliBinding`,
 * cli-availability.ts): the conversation's for a draft or a queued message,
 * the edit's own thread's for an earlier message. A message that ran on a model
 * it may no longer run on shows the default it may, and Send names it.
 *
 * A queued message's editor holds the message while it is open (`hold`,
 * queued-edit-hold.tsx): activity in the box renews the hold, and a countdown
 * left of Cancel says when the edit is cancelled without activity. Once the
 * message left the queue meanwhile, its Save keeps what was written as a draft
 * (`saveLabel`, queued-messages.tsx).
 *
 * A message that can't choose its worker names none (`workerFixed`): a
 * remediation chat's shows no worker chip, and a queued message sent with otti
 * shows the worker it keeps, locked (`fixedWorker`).
 *
 * A teammate with the owner's prompt access edits here too (`teammate`): the
 * message runs on the model and worker the owner chose for them, whose chips
 * show locked, its files upload through the team, and files already uploaded
 * are only taken out of the message, never deleted.
 */
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { Loader2, Monitor, Save, Send } from "lucide-react";
import { useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { excessMessageLength } from "@ricsam/r5d-api/message-length";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useBackCloses } from "@/app/navigation/use-app-history";
import type { CliBinding } from "../../../shared/cli-binding";
import { MESSAGE_FILES_MAX, type MessageAttachment } from "../../../shared/message-attachments";
import { contextSelectionOf, type ModelSelection } from "../../../shared/model-selection";
import type { SessionTarget } from "../../../shared/session-target";
import { deleteArtifactFile } from "@/lib/worker-file";
import { sendFailure, useArtifactUpload, type SendFailure } from "./use-artifact-upload";
import { attachmentReferenceText } from "./composer-handle";
import { referencedArtifacts, removeArtifactReferences } from "./artifact-reference";
import { useNamesWorkers } from "./chat-access";
import { ChatBlockedContext, useBlockedFailureEnds } from "./chat-blocked";
import { Composer, NAME_CHIP_CLASS, type AvailableArtifact } from "./composer";
import { SessionContextMeter } from "./context-panel";
import { selectedModelContextWindow } from "./context-window";
import { boundSelection, cliModelNote, keepsDefaultModel, scopeProvidersToBinding } from "./cli-availability";
import { resolveModelSelection, type WantedModelSelection } from "./model-selection";
import { usePromptWorkers } from "./use-prompt-workers";
import { useShownWhole } from "./use-shown-whole";
import { resolvePromptWorkerSelection } from "./worker-selection";
import { chatWorkerAway, PromptTargetContext, workerMoveNote } from "./prompt-target";
import type { ArtifactReferenceActions, PromptEditorHandle } from "./prompt-editor";
import { namesOfMissing, type PendingFile } from "./pending-files";
import type { SkillSource } from "./skill-data";
import { useArtifactPreview } from "./worker-file-viewer";
import { QueuedEditCountdown, queuedEditActivityHandlers, type QueuedEditHold } from "./queued-edit-hold";
import { continuePlanAsks, type ContinueChoicePlan, type ContinueChoices } from "../../../shared/session-choices";
import { choiceRefusalOf } from "../../../shared/chat-session-client";
import { ContinueChoicePopover, type ContinueTrigger } from "./session-choices-ui";
import { LockedChip } from "./locked-chip";

export type MessageEditorMode = "draft" | "message" | "queued";

/** A teammate with the owner's prompt access edits a message of the chat: the team they read it through, and what their
 * composer shows in the place of the owner's chips and context meter (shared-session-composer.tsx). */
export type TeammateEditing = { team: string; chips: ReactNode; context: ReactNode };

/** What the editor leaves: the text, every file attached (kept, then new uploads), the model and the worker. */
export type MessageEditorResult = {
  message: string;
  attachments: MessageAttachment[];
  /** Null: the scope's default model (the message named none and none was chosen), or a teammate's edit, which chooses none. */
  selection: ModelSelection | null;
  /** Null: the conversation's worker, or a teammate's edit, which chooses none. */
  workerLabel: string | null;
  /** What sending it decides where continuing the chat is a choice: Send's
   * popover's answer. Absent when nothing was asked. */
  choices?: ContinueChoices;
};

export interface MessageEditorProps {
  sessionId: string;
  target?: SessionTarget;
  mode: MessageEditorMode;
  initialMessage: string;
  initialAttachments: readonly MessageAttachment[];
  /** Files on this device that belong to the message and aren't uploaded yet; the text names them already. */
  initialFiles?: readonly File[];
  /** Uploaded files that the message got since the editor opened, as from another browser: it takes each in once. */
  arrivedAttachments?: readonly MessageAttachment[];
  /** The names of the files that the message still lacks: a new file takes one only if it can be that file. */
  missingFiles?: readonly string[];
  /** It is the chat's first message. */
  firstMessage?: boolean;
  /** The recorded context (or a draft's selection) the model selector starts from. */
  initialContext: unknown;
  /** The worker the message names; null: the conversation's. */
  initialWorkerLabel: string | null;
  /** The conversation's worker: shown when the message names none. New files upload to it. */
  sessionWorkerLabel: string | null;
  /** The message can't choose its worker, and the editor names none: a workspace remediation chat's messages, and a
   * queued message that keeps its worker (queued-messages.tsx). */
  workerFixed?: boolean;
  /** With `workerFixed`: the worker the message keeps, shown locked, whose click shows `note` saying why (a queued
   * message sent with otti keeps the worker it was accepted on). Absent: no worker shows. */
  fixedWorker?: { label: string; note: ReactNode };
  /** The conversation's artifacts folder: new files never replace its files, and Select artifact offers them. */
  artifacts?: readonly AvailableArtifact[];
  /** `/` offers the chat's skills: for a person's message in a chat that has skills. Not a remediation chat's, nor another agent's queued message. */
  offersSkills: boolean;
  /**
   * Which agent of Your agents may run the message (shared/cli-binding.ts): the conversation's binding for a draft or
   * a queued message, `editCliBinding` for an earlier message's edit. The model menu offers what it allows. Absent:
   * every model.
   */
  cliBinding?: CliBinding;
  /** The person at the editor isn't the chat's owner: a teammate with prompt access. */
  teammate?: TeammateEditing;
  onCancel: () => void;
  /** Told whether the text or the files differ from what the editor opened with. */
  onChanged?: (changed: boolean) => void;
  /** Told the text as it is written. */
  onText?: (text: string) => void;
  /** Told the names of the message's files, uploaded or not. */
  onFiles?: (filenames: readonly string[]) => void;
  /** Draft and queued message. Resolves true when saved (the caller closes the editor). */
  onSave?: (result: MessageEditorResult) => Promise<boolean>;
  /** How Save names itself where it does something else than save the message. */
  saveLabel?: string;
  saveTitle?: string;
  /** Draft and earlier message. Resolves true when sent. */
  onSend?: (result: MessageEditorResult) => Promise<boolean>;
  /** Sending it can be a choice: `load` reads what sending asks when Send is
   * pressed, and Send asks it in its popover, then sends with the answer. A refusal for a choice that appeared
   * meanwhile asks it too. */
  sendChoices?: { load: () => Promise<ContinueChoicePlan>; trigger: ContinueTrigger };
  /** How Send names itself ("Send", "Queue"…). */
  sendLabel?: string;
  sendTitle?: string;
  /** Why it can't be sent for now, said under the box: Send is off, and the edit stays open. */
  sendOff?: string | null;
  /**
   * A queued message's hold while it is edited (queued-edit-hold.tsx): activity in the box renews it, a save in
   * flight (uploads included) keeps it, and a countdown left of Cancel says when the edit is cancelled without
   * activity.
   */
  hold?: QueuedEditHold;
  className?: string;
}

const lineEnds = (text: string) => text.replace(/\r\n?/g, "\n");
const NO_ARTIFACTS: readonly AvailableArtifact[] = [];
const NO_ATTACHMENTS: readonly MessageAttachment[] = [];
const NO_NAMES: readonly string[] = [];
const EDITOR_LABELS: Record<MessageEditorMode, { box: string; text: string }> = {
  draft: { box: "Draft editor", text: "Edit draft" },
  message: { box: "Message editor", text: "Edit message text" },
  queued: { box: "Queued message editor", text: "Edit queued message" },
};

export function MessageEditor({
  sessionId,
  target,
  mode,
  initialMessage,
  initialAttachments,
  initialFiles,
  arrivedAttachments = NO_ATTACHMENTS,
  missingFiles = NO_NAMES,
  firstMessage = false,
  initialContext,
  initialWorkerLabel,
  sessionWorkerLabel,
  workerFixed = false,
  fixedWorker,
  artifacts = NO_ARTIFACTS,
  offersSkills,
  cliBinding,
  teammate,
  onCancel,
  onChanged,
  onText,
  onFiles,
  onSave,
  saveLabel,
  saveTitle,
  onSend,
  sendChoices,
  sendLabel = "Send",
  sendTitle,
  sendOff,
  hold,
  className,
}: MessageEditorProps) {
  // Send's popover: what sending asks, once Send found that it asks something.
  const [choicePlan, setChoicePlan] = useState<ContinueChoicePlan | null>(null);
  const projectId = target?.type === "project" ? target.projectId : undefined;
  const branchName = target?.type === "project" ? target.branchName : undefined;
  const editorRef = useRef<PromptEditorHandle>(null);
  const box = useRef<HTMLDivElement>(null);
  // A draft's and a queued message's stand in the message box's place, or over it.
  useShownWhole(box, mode === "message");
  const team = teammate?.team ?? null;
  const skills = useMemo<SkillSource | null>(() => (offersSkills ? (team ? { kind: "teammate", team, sessionId } : { kind: "chat", sessionId }) : null), [offersSkills, sessionId, team]);
  const [text, setText] = useState(initialMessage);
  // Longer than a message may be, sent or saved.
  const tooLong = useMemo(() => excessMessageLength(text), [text]);
  const [kept, setKept] = useState<MessageAttachment[]>(() => [...initialAttachments]);
  const [wanted, setWanted] = useState<WantedModelSelection>(() => contextSelectionOf(initialContext));
  // A message that names no model runs on the scope's default: it keeps doing
  // so unless a model is chosen here.
  const [modelChosen, setModelChosen] = useState(() => !!contextSelectionOf(initialContext).connection);
  const [workerLabel, setWorkerLabel] = useState<string | null>(initialWorkerLabel);
  const [busy, setBusy] = useState<"save" | "send" | null>(null);
  const [failure, setFailure] = useState<SendFailure | null>(null);
  const setError = (text: string | null) => setFailure(text === null ? null : { text, cancelled: false });
  useBlockedFailureEnds(useContext(ChatBlockedContext), setFailure);
  const [deleting, setDeleting] = useState<ReadonlySet<string>>(() => new Set());
  const previewArtifact = useArtifactPreview();
  const namesWorkers = useNamesWorkers();

  const upload = useArtifactUpload({ team, firstMessage });
  const { pendingFiles, addFiles, removeFile, clearFiles, uploadFiles } = upload;

  const tookInitialFiles = useRef(false);
  useEffect(() => {
    if (!initialFiles?.length || tookInitialFiles.current) return;
    tookInitialFiles.current = true;
    void addFiles([...initialFiles]);
  }, [addFiles, initialFiles]);
  // One that is removed here stays out, and one of its name that is here already stands in its place. What is being saved or
  // sent holds the files it had.
  const tookArrived = useRef(new Set<string>());
  useEffect(() => {
    const came = busy ? [] : arrivedAttachments.filter((file) => !tookArrived.current.has(file.filename));
    if (!came.length) return;
    for (const file of came) tookArrived.current.add(file.filename);
    setKept((current) => [...current, ...came.filter((file) => ![...current, ...pendingFiles].some((other) => other.filename === file.filename))]);
  }, [arrivedAttachments, busy, pendingFiles]);

  const providersQuery = api.getModelProviders.useQuery({
    queryKey: ["getModelProviders", projectId ?? null, branchName ?? null],
    queryData: { query: { projectId, branchName } },
    // A teammate has none of the owner's.
    enabled: !team,
  });
  // Every model the account offers here, and those the message may run on, with why the others aren't there.
  const allProviders = !team && providersQuery.data?.status === 200 ? providersQuery.data.payload : null;
  const shown = allProviders ? boundSelection(allProviders, cliBinding, wanted) : wanted;
  const providers = allProviders ? scopeProvidersToBinding(allProviders, cliBinding, [contextSelectionOf(initialContext), shown]) : null;
  const modelNote = allProviders ? cliModelNote(allProviders, cliBinding) : null;
  const selection = providers ? resolveModelSelection(providers, shown) : null;
  // A message that names no model runs on the scope's default: one the message may not run on, it names the shown one.
  const namesModel = modelChosen || (!!allProviders && !!providers && !keepsDefaultModel(allProviders, providers));
  // The account has models, and the message may run on none of them: it can be saved, never sent.
  const noAllowedModel = !!providers && !providers.providers.length && !!modelNote;
  const workersQuery = usePromptWorkers();
  const { workers } = workersQuery;
  // What sending it to another worker does to the chat: a sent draft or
  // edit moves a chat that isn't running there first; a queued message moves
  // it when the agent reads it.
  const chat = useContext(PromptTargetContext);
  // While the chat can't move (`chatMoveLock`), a sent draft or edit goes to its own worker, whatever it named.
  const moveLock = mode === "queued" ? null : (chat?.moveLock ?? null);
  const shownWorker = resolvePromptWorkerSelection(workers, (moveLock ? null : workerLabel) ?? sessionWorkerLabel, null);
  const moveNote = workerFixed || team || moveLock ? null : workerMoveNote({
    subject: mode === "queued" ? "This message" : "Sending it",
    target: workerLabel,
    chatWorker: sessionWorkerLabel,
    chatSettled: mode !== "queued" && chat?.chatSettled === true,
    chatWorkerAway: chatWorkerAway(workers, workersQuery.loaded, sessionWorkerLabel),
  });

  // The message can change under its editor: what was written is what differs from the text and files it opened with.
  // The box gives line ends back as \n.
  const [opened] = useState(() => ({ text: lineEnds(initialMessage), files: initialAttachments.map((attachment) => attachment.filename) }));
  const changed =
    lineEnds(text) !== opened.text || pendingFiles.length > 0 || kept.length !== opened.files.length || kept.some((attachment) => !opened.files.includes(attachment.filename));
  useEffect(() => onChanged?.(changed), [changed, onChanged]);
  const latestText = useRef(text);
  useEffect(() => {
    latestText.current = text;
    onText?.(text);
  }, [onText, text]);
  useEffect(() => onFiles?.([...kept, ...pendingFiles].map((file) => file.filename)), [kept, onFiles, pendingFiles]);
  // Save does something else now: why the last one failed no longer matters.
  useEffect(() => setFailure(null), [saveLabel]);

  const disabled = busy !== null;
  // A send of its own that is under way is no reason.
  const sendWaits = busy ? null : (sendOff ?? null);
  useEffect(() => {
    if (sendWaits) setChoicePlan(null);
  }, [sendWaits]);
  useBackCloses(true, () => {
    if (!busy) onCancel();
  });
  const hasContent = !!text.trim() || kept.length + pendingFiles.length > 0;
  const usedNames = useMemo(() => [...artifacts.map((artifact) => artifact.filename), ...kept.map((attachment) => attachment.filename)], [artifacts, kept]);
  // Every event in the box is activity for the hold, and a save in flight keeps the countdown from cancelling the edit.
  const activityHandlers = useMemo(() => (hold ? queuedEditActivityHandlers(hold) : {}), [hold]);
  useEffect(() => hold?.setBusy(busy !== null), [hold, busy]);

  const attach = useCallback(
    async (files: File[]) => {
      if (!files.length || disabled) return;
      // One that the text names already takes that place: the message had it, and lost it.
      const named = referencedArtifacts(latestText.current, sessionId);
      const added = (await addFiles(files, [...usedNames, ...namesOfMissing(missingFiles, files)])).filter((file) => !named.includes(file.filename));
      if (added.length && !editorRef.current?.insertTextAtCursor(attachmentReferenceText(added)))
        setText((current) => `${current}${current && !/\s$/.test(current) ? "\n" : ""}${attachmentReferenceText(added)}`);
    },
    [addFiles, disabled, missingFiles, sessionId, usedNames],
  );

  const removePending = (file: PendingFile) => {
    const index = pendingFiles.findIndex((candidate) => candidate.draftId === file.draftId);
    if (index >= 0) removeFile(index);
  };

  /** Delete an uploaded file from its worker; true when it is gone. */
  const deleteUploaded = async (filename: string): Promise<boolean> => {
    const attachment = kept.find((candidate) => candidate.filename === filename);
    setDeleting((current) => new Set([...current, filename]));
    setError(null);
    try {
      await deleteArtifactFile(sessionId, filename, attachment?.worker ?? null);
      setKept((current) => current.filter((candidate) => candidate.filename !== filename));
      return true;
    } catch (deleteError) {
      setError(apiErrorMessage(deleteError, `Could not delete ${filename}`));
      return false;
    } finally {
      setDeleting((current) => new Set([...current].filter((name) => name !== filename)));
    }
  };

  // Chips in the text: what each reference names, and its preview and delete
  // (the composer previews files on this device).
  const references = useMemo(
    (): ArtifactReferenceActions => ({
      describe: (filename) => {
        if (pendingFiles.some((file) => file.filename === filename)) return { state: "pending", title: `${filename}: on this device, uploaded when you save or send` };
        const attachment = kept.find((candidate) => candidate.filename === filename);
        if (attachment) return { state: "uploaded", title: `${filename}: uploaded${attachment.worker && namesWorkers ? ` to ${attachment.worker.label}` : ""}` };
        if (artifacts.some((artifact) => artifact.filename === filename)) return { state: "artifact", title: `${filename} in this chat's artifacts folder` };
        // A teammate's editor doesn't know what the folder holds.
        return { state: "unknown", title: `${filename}: not attached to this message${team ? "" : " and not in this chat's artifacts folder"}` };
      },
      preview: (filename) => previewArtifact?.(filename, kept.find((candidate) => candidate.filename === filename)?.worker ?? null),
      // Files on a worker are the chat's owner's to delete: a teammate removes them from the message in the attachment bar.
      deleteFile: team
        ? undefined
        : async (filename) => {
            const pending = pendingFiles.find((file) => file.filename === filename);
            if (pending) {
              removePending(pending);
              return true;
            }
            return deleteUploaded(filename);
          },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [artifacts, kept, namesWorkers, pendingFiles, previewArtifact, sessionId, team],
  );

  const submit = async (kind: "save" | "send", choices?: ContinueChoices) => {
    const handler = kind === "save" ? onSave : onSend;
    if (!handler || busy || tooLong !== null) return;
    if (kind === "send" && (noAllowedModel || sendWaits)) return;
    if (!hasContent) {
      setError("Write a message or attach a file.");
      return;
    }
    if (kept.length + pendingFiles.length > MESSAGE_FILES_MAX) {
      setError(`A message carries up to ${MESSAGE_FILES_MAX} files.`);
      return;
    }
    setBusy(kind);
    setError(null);
    // Sending can be a choice: ask it before anything uploads or moves.
    if (kind === "send" && sendChoices && !choices) {
      try {
        const plan = await sendChoices.load();
        if (continuePlanAsks(plan)) {
          setChoicePlan(plan);
          setBusy(null);
          return;
        }
      } catch (loadError) {
        setError(apiErrorMessage(loadError, "Could not check what sending it does. Try again."));
        setBusy(null);
        return;
      }
    }
    try {
      let message = text;
      let attachments = kept;
      const messageWorker = workerFixed || team || (moveLock && kind === "send") ? null : workerLabel;
      if (pendingFiles.length) {
        // New files upload to the conversation first, on the worker the message is for; from then on they are
        // uploaded files of this message, also when saving fails.
        const uploaded = await uploadFiles(sessionId, messageWorker, kept.map((attachment) => attachment.filename));
        attachments = [...kept, ...uploaded.attachments.filter((file) => !kept.some((candidate) => candidate.filename === file.filename))];
        message = uploaded.inText(text);
        setText(message);
        setKept(attachments);
        await clearFiles();
      }
      await handler({ message, attachments, selection: namesModel ? selection : null, workerLabel: messageWorker, ...(choices ? { choices } : {}) });
      setChoicePlan(null);
    } catch (submitError) {
      // A choice that appeared meanwhile: Send asks it.
      const refusal = choiceRefusalOf(submitError);
      if (refusal && !("workingSubagents" in refusal.choices)) setChoicePlan(refusal.choices);
      else setFailure(kind === "save" ? sendFailure(submitError, "saved", "The message was not saved. Try again.") : sendFailure(submitError, "sent", "The message was not sent. Try again."));
    } finally {
      setBusy(null);
    }
  };

  const primary: "save" | "send" = onSend ? "send" : "save";
  const onKeyDown = (event: KeyboardEvent) => {
    if (event.key === "Escape" && !busy) {
      event.preventDefault();
      onCancel();
      return true;
    }
    if (event.key === "Enter" && (event.metaKey || event.ctrlKey) && !busy) {
      event.preventDefault();
      void submit(primary);
      return true;
    }
    return false;
  };

  const labels = EDITOR_LABELS[mode];
  return (
    // Never a scroll container, whatever gives it its width (`chat-max-width` scrolls): its text field scrolls itself,
    // and the field's `@` list opens past the editor's edges (mention-list-placement.ts).
    <div ref={box} className={cn("w-full space-y-1", className, "overflow-visible!")} {...activityHandlers}>
      <Composer
        label={labels.box}
        busy={disabled}
        editorRef={editorRef}
        text={text}
        onTextChange={setText}
        tooLong={tooLong}
        textLabel={labels.text}
        placeholder={mode === "draft" ? "Write your draft…" : "Write your message…"}
        onKeyDown={onKeyDown}
        autoFocus
        skills={skills}
        sessionId={sessionId}
        references={references}
        files={upload}
        onAddFiles={(files) => void attach(files)}
        onRemovePending={(file) => {
          removePending(file);
          setText((current) => removeArtifactReferences(current, file.filename, sessionId));
        }}
        uploaded={{
          attachments: kept,
          deleting,
          onRemove: (attachment) => {
            setKept((current) => current.filter((candidate) => candidate.filename !== attachment.filename));
            setText((current) => removeArtifactReferences(current, attachment.filename, sessionId));
          },
          onDelete: team
            ? undefined
            : (attachment) =>
                void deleteUploaded(attachment.filename).then((deleted) => {
                  if (deleted) setText((current) => removeArtifactReferences(current, attachment.filename, sessionId));
                }),
        }}
        artifacts={artifacts}
        model={
          providers
            ? {
                providers,
                selection,
                onSelect: (next) => {
                  setModelChosen(true);
                  setWanted(next);
                },
                disabled,
                popoverLabel: "Model and effort for this message",
                footerNote: "applies to this message",
                note: modelNote,
              }
            : null
        }
        worker={
          workerFixed || team
            ? null
            : {
                workers,
                selectedLabel: shownWorker.label,
                onSelect: (label) => setWorkerLabel(label),
                disabled: disabled || !!moveLock,
                lockedReason: moveLock,
                movesFrom: sessionWorkerLabel,
                loading: workersQuery.isPending,
                useLabel: "Use for this message",
              }
        }
        chips={
          teammate ? (
            teammate.chips
          ) : workerFixed && fixedWorker ? (
            <LockedChip label={`Worker: ${fixedWorker.label}, which this message keeps`} className={NAME_CHIP_CLASS} note={fixedWorker.note}>
              <Monitor aria-hidden className="h-3.5 w-3.5 shrink-0 @max-[400px]/composer:hidden" />
              <span className="truncate">{fixedWorker.label}</span>
            </LockedChip>
          ) : null
        }
        // A draft and a queued message continue the conversation's context. An earlier message's edit starts a branch
        // from where the original was sent, which the conversation's latest request doesn't describe: no meter.
        context={mode === "message" ? null : teammate ? teammate.context : providers ? <SessionContextMeter sessionId={sessionId} fallbackWindow={selectedModelContextWindow(providers, selection)} /> : null}
        actions={
          <>
            {hold ? <QueuedEditCountdown hold={hold} /> : null}
            <Button type="button" variant="ghost" size="sm" className="h-7 cursor-pointer rounded-md px-2 text-xs" disabled={disabled} onClick={onCancel} title="Cancel (Esc)">
              Cancel
            </Button>
            {onSave ? (
              <Button
                type="button"
                variant={onSend ? "outline" : "default"}
                size="sm"
                className="h-7 cursor-pointer rounded-md px-2.5 text-xs"
                disabled={disabled || !hasContent || tooLong !== null}
                onClick={() => void submit("save")}
                title={saveTitle ?? (mode === "draft" ? "Save the draft without sending it" : "Save the changes to this queued message (Ctrl/⌘+Enter)")}
              >
                {busy === "save" ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
                {saveLabel ?? "Save"}
              </Button>
            ) : null}
            {onSend ? (
              // Sending can be a choice: Send asks it here.
              <ContinueChoicePopover
                open={!!choicePlan}
                onOpenChange={(open) => { if (!open) setChoicePlan(null); }}
                plan={choicePlan}
                sessionId={sessionId}
                trigger={sendChoices?.trigger ?? "edit"}
                confirmLabel={sendLabel}
                busy={busy === "send"}
                onConfirm={(choices) => void submit("send", choices)}
              >
                <Button
                  type="button"
                  size="sm"
                  className="h-7 cursor-pointer rounded-md px-3 text-xs"
                  disabled={disabled || !hasContent || tooLong !== null || noAllowedModel || !!sendWaits}
                  onClick={() => void submit("send")}
                  title={noAllowedModel ? (modelNote ?? undefined) : (sendWaits ?? sendTitle ?? `${sendLabel} (Ctrl/⌘+Enter)`)}
                >
                  {busy === "send" ? <Loader2 className="size-3.5 animate-spin" /> : <Send className="size-3.5" />}
                  {sendLabel}
                </Button>
              </ContinueChoicePopover>
            ) : null}
          </>
        }
      />
      {/* Opaque: docked over the transcript (a draft's editor), its lines would run through it. */}
      {failure && (
        <p role="alert" className={cn("rounded-md bg-background px-1 text-xs [overflow-wrap:anywhere]", failure.cancelled ? "text-muted-foreground" : "text-destructive")}>
          {failure.text}
        </p>
      )}
      {[sendWaits, moveNote].filter(Boolean).map((note) => (
        <p key={note} className="rounded-md bg-background px-1 text-[11px] text-muted-foreground [overflow-wrap:anywhere]" role="status">
          {note}
        </p>
      ))}
    </div>
  );
}
