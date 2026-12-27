/**
 * The composer: the one box every prompt to the agent is written in. The chat
 * input renders it (prompt.tsx: an existing chat, New Chat, a launch and the
 * setup checklist's first task), and so do the editors of a draft, an earlier
 * message and a queued message (message-editor.tsx) and the reply to the
 * agent's questions (questions-panel.tsx), which folds while it is empty and
 * has no focus (`folded`). It has the same arrangement at every width:
 * - top row: attach (Upload file, Select artifact) and the attachment chips
 *   (files already uploaded, then files on this device) at the left, the
 *   context meter at the right;
 * - the text, where file references, session links and the skills the message names are chips;
 * - bottom row: the model, the worker and the chat's browser, further chips
 *   (a locked model or worker), then the actions. When the box is too narrow
 *   for both, the actions wrap under the chips.
 *
 * A narrow box (below 400px, as on a phone) keeps its chips short: the model
 * chip shows the effort's bars without its name, and the worker and the browser
 * are one chip, the worker's name without its icon or chevron followed by the
 * browser's icon, which opens one menu for both (worker-browser-selector.tsx).
 * A wider box shows them as two chips, each with its own menu. The context
 * meter keeps its bar, unless the attachment chips beside it need its room:
 * then it shows its numbers alone ("15k/1M", `data-attachments-crowded`).
 *
 * The model's and the worker's names share the bottom row's room at every
 * width, with no fixed cap (`NAME_CHIP_CLASS`): both show whole when they fit,
 * else each gets at least half of the room, so a short name stays whole and a
 * long one takes what the other leaves.
 *
 * Files chosen with the paperclip, dropped on the box or pasted into the text
 * go to the caller, which adds them and inserts their references. What the
 * text and files start from, what the actions do and what shows around the
 * box (banners, the queue, notes) belong to the caller.
 */
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode, type RefObject } from "react";
import { File, FolderOpen, Image, Paperclip, Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Streamdown } from "@/components/ui/streamdown";
import { cn } from "@/lib/utils";
import type { MessageAttachment } from "../../../shared/message-attachments";
import type { ModelSelection } from "../../../shared/model-selection";
import { SESSION_ARTIFACTS_REF } from "./artifact-reference";
import { LocalFilePreviewDialog, PendingFileChip, UploadedFileChip } from "./attachment-chips";
import { ModelSelector } from "./model-selector";
import type { ModelProviders } from "./model-selection";
import { NoModelSelector } from "./no-model-selector";
import type { PendingFile } from "./pending-files";
import { PromptEditor, type ArtifactReferenceActions, type PromptEditorHandle } from "./prompt-editor";
import type { SkillSource } from "./skill-data";
import type { useArtifactUpload } from "./use-artifact-upload";
import type { ShellBranch } from "./worker-row";
import { WorkerSelector } from "./worker-selector";
import type { PromptWorker } from "./worker-selection";
import { useArtifactPreview, useLocalFilePreview } from "./worker-file-viewer";
import { BrowserSelector, type BrowserMenuOptions } from "./browser-selector";
import { WorkerBrowserSelector } from "./worker-browser-selector";
import { CONTEXT_BAR_ROOM_PX } from "./context-panel";

/** A file in the conversation's artifacts folder, which Select artifact offers. */
export interface AvailableArtifact {
  filename: string;
  agentPath: string;
  type: "image" | "text" | "binary";
  size: number;
}

/** The caller's files on this device and their upload (`useArtifactUpload`). */
export type ComposerFiles = Pick<
  ReturnType<typeof useArtifactUpload>,
  "pendingFiles" | "fileInputRef" | "openFilePicker" | "isUploading" | "uploadProgress" | "cancelUpload"
>;

/** How a file reached the composer: the caller may insert its reference elsewhere for the paperclip. */
export type ComposerFileSource = "picker" | "drop" | "paste";

/**
 * The bottom row's chips that name something (the model, the worker with the browser, a locked model or worker): each
 * takes at most its own width and at least an even share of the row's room, so their names fill the row together, a
 * short one whole and a long one in what the other leaves.
 */
export const NAME_CHIP_CLASS = "min-w-0 max-w-max flex-1";

/**
 * The grey icon actions before Send (Save draft): one height, grey and hover, and 14px icons (`size-3.5`, as the chips'
 * icons), so they read as one set with the chips' icons beside the primary Send. A narrow box (below 480px, a phone's)
 * shows their icons alone, and then each is a square (`COMPOSER_ICON_ACTION_SQUARE_CLASS`). How a message reaches a busy
 * agent is part of Send's own button (delivery-selector.tsx).
 */
export const COMPOSER_ICON_ACTION_CLASS =
  "inline-flex h-7 shrink-0 cursor-pointer items-center justify-center gap-1 whitespace-nowrap rounded-md px-2 text-xs font-medium text-muted-foreground outline-none transition-colors hover:bg-muted/50 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50";
/** A grey action that shows only its icon in a narrow box: a 28px square there. */
export const COMPOSER_ICON_ACTION_SQUARE_CLASS = "@max-[480px]/composer:w-7 @max-[480px]/composer:px-0";

/** An edited message's files, uploaded already. */
export interface ComposerUploadedFiles {
  attachments: readonly MessageAttachment[];
  /** Files being deleted from their worker. */
  deleting: ReadonlySet<string>;
  /** Remove from this message; the file stays on its worker. */
  onRemove: (attachment: MessageAttachment) => void;
  /** Delete the file from its worker as well. */
  onDelete: (attachment: MessageAttachment) => void;
}

/** The model chip. The labels name what the choice applies to (the next message by default). */
export interface ComposerModel {
  providers: ModelProviders;
  /** Null while the providers' models are not known: no chip. */
  selection: ModelSelection | null;
  onSelect: (next: ModelSelection) => void;
  disabled?: boolean;
  label?: string;
  popoverLabel?: string;
  footerNote?: string;
  /**
   * Why the conversation leaves out models the account has (`cliModelNote`, cli-availability.ts): under the picker's
   * list, or, when it leaves out all of them, in the menu of a chip that says no model can continue the chat.
   */
  note?: string | null;
}

/** The worker chip. */
export interface ComposerWorker {
  workers: PromptWorker[];
  selectedLabel: string | null;
  onSelect: (label: string) => void;
  disabled?: boolean;
  loading?: boolean;
  /** The Add dialog's button that chooses the machine it connected ("Use for this message"). */
  useLabel?: string;
  /** The branch whose Shell page the menu's rows open on their machine, if any. */
  shellBranch?: ShellBranch | null;
  /** The worker of the chat a choice moves (`WorkerMenuOptions.movesFrom`); absent where it moves none. */
  movesFrom?: string | null;
  /** Why the worker can't change while `disabled` (`WorkerMenuLock`). */
  lockedReason?: string | null;
}

/** The browser chip: the chat's browser (`sessionId`), else New Chat's choice (`newChat`), else the account's default. */
export type ComposerBrowser = BrowserMenuOptions & { disabled?: boolean };

export interface ComposerProps {
  /** The box's accessible name: "Message composer" for the chat input, else what it edits. */
  label: string;
  /** The chat input: on a phone it folds while the reader scrolls up the transcript (composer.css). */
  collapsible?: boolean;
  /**
   * A box its caller folds, at every width (the reply to the agent's questions while it is empty): `true` folds its bars
   * away and keeps its text to one line beside the context meter, as the chat input folds on a phone, until it has focus
   * or a menu of its bars is open; `false` unfolds it. Absent, the box never folds this way.
   */
  folded?: boolean;
  /** Saving, sending or uploading: the text, the paperclip and the chips' buttons wait. */
  busy: boolean;
  className?: string;

  editorRef: RefObject<PromptEditorHandle | null>;
  text: string;
  onTextChange: (value: string) => void;
  /** The text field's accessible name. */
  textLabel: string;
  placeholder: string;
  /** Key handling before the text field's own (Enter sends in the chat input; Escape cancels an edit). */
  onKeyDown?: (event: KeyboardEvent) => boolean;
  autoFocus?: boolean;
  /** No `@` or `/` suggestions while the text is a recalled prompt. */
  suppressMentions?: boolean;
  /** The skills `/` offers for the message. Null: none (a workspace remediation chat's messages, an agent's). */
  skills: SkillSource | null;
  /** The text is stored as a draft: an automatic reload may happen while it has focus. */
  reloadSafe?: boolean;
  /** The conversation the references and `@` belong to; null before it exists. */
  sessionId: string | null;
  /** The chips in the text. Files on this device preview here; the caller handles the rest. */
  references: ArtifactReferenceActions;

  files: ComposerFiles;
  onAddFiles: (files: File[], source: ComposerFileSource) => void;
  onRemovePending: (file: PendingFile) => void;
  uploaded?: ComposerUploadedFiles;
  /** The conversation's artifacts: Select artifact inserts references to them. */
  artifacts?: readonly AvailableArtifact[];

  /** Null: no model chip. Without configured providers the chip reads "Select a model to start" and offers what gets
   * one: signing in the agents of Your agents when they are all signed out, else Settings (no-model-selector.tsx). When
   * the conversation leaves out every model the account has (`model.note`), it says so and why instead. */
  model: ComposerModel | null;
  /** Null: no worker chip (a remediation chat's messages can't choose one). */
  worker: ComposerWorker | null;
  /** The chat's browser chip, after the worker's: in a narrow box the two are one chip with one menu. Its menu offers
   * to connect a browser when there is none. */
  browser?: ComposerBrowser | null;
  /** More chips after the worker and the browser: a locked model or worker, which share the row as `NAME_CHIP_CLASS` says. */
  chips?: ReactNode;
  /** The context meter, at the right of the top row. */
  context?: ReactNode;
  /** The bottom row's right: Send, Save, Cancel, Continue… as compact buttons, the same in every composer: `size="sm"`, `h-7`, `rounded-md`, `text-xs` labels.
   * The grey icon actions before Send (Save draft) share `COMPOSER_ICON_ACTION_CLASS`; while the agent is busy, Send is a split
   * button with the delivery choice (`SendWithDelivery`).
   * Absent where the box's prompt is sent from outside it (the reply to the agent's questions, by Continue under it). */
  actions?: ReactNode;
}

/** A reference to a file of the conversation's artifacts folder, as Select artifact inserts it. */
function artifactReference(artifacts: readonly AvailableArtifact[] | undefined, filename: string): string {
  return `[${artifacts?.find((artifact) => artifact.filename === filename)?.agentPath ?? `${SESSION_ARTIFACTS_REF}/${filename}`}]`;
}

/** Horizontally scrollable chip row with non-interactive edge fades when chips overflow: the composer's attachments,
 * and the chat's drafts in their banner above it (drafts-banner.tsx). `onFit` hears how many chips it holds, their
 * width and the row's whenever either changes. */
export function ChipStrip({
  children,
  className,
  onFit,
}: {
  children: ReactNode;
  className?: string;
  onFit?: (fit: { items: number; content: number; viewport: number }) => void;
}) {
  const viewportRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [overflow, setOverflow] = useState({ left: false, right: false });
  const onFitRef = useRef(onFit);
  onFitRef.current = onFit;

  useLayoutEffect(() => {
    const viewport = viewportRef.current;
    const content = contentRef.current;
    if (!viewport || !content) return;
    const update = () => {
      const maxScroll = viewport.scrollWidth - viewport.clientWidth;
      const canScroll = maxScroll > 1;
      const next = canScroll
        ? {
            left: viewport.scrollLeft > 1,
            right: maxScroll - viewport.scrollLeft > 1,
          }
        : { left: false, right: false };
      setOverflow((previous) => (previous.left === next.left && previous.right === next.right ? previous : next));
      onFitRef.current?.({ items: content.childElementCount, content: content.getBoundingClientRect().width, viewport: viewport.clientWidth });
    };
    update();
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    observer.observe(content);
    viewport.addEventListener("scroll", update, { passive: true });
    return () => {
      observer.disconnect();
      viewport.removeEventListener("scroll", update);
    };
  }, []);

  return (
    <div className={cn("composer-attachments-shell relative min-w-0 flex-1", className)}>
      <div
        ref={viewportRef}
        className="flex scroll-px-5 items-center gap-1.5 overflow-x-auto overflow-y-hidden scrollbar-none"
        data-attachment-strip=""
      >
        <div ref={contentRef} className="composer-attachments-track flex w-max items-center gap-1.5">
          {children}
        </div>
      </div>
      <span
        aria-hidden="true"
        data-overflow-fade="left"
        data-visible={overflow.left ? "" : undefined}
        className={cn("composer-attachments-fade composer-attachments-fade-left", overflow.left ? "opacity-100" : "opacity-0")}
      />
      <span
        aria-hidden="true"
        data-overflow-fade="right"
        data-visible={overflow.right ? "" : undefined}
        className={cn("composer-attachments-fade composer-attachments-fade-right", overflow.right ? "opacity-100" : "opacity-0")}
      />
    </div>
  );
}

export function Composer({
  label,
  collapsible = false,
  folded,
  busy,
  className,
  editorRef,
  text,
  onTextChange,
  textLabel,
  placeholder,
  onKeyDown,
  autoFocus = false,
  suppressMentions = false,
  skills,
  reloadSafe = false,
  sessionId,
  references,
  files,
  onAddFiles,
  onRemovePending,
  uploaded,
  artifacts,
  model,
  worker,
  browser,
  chips,
  context,
  actions,
}: ComposerProps) {
  const [isDragOver, setIsDragOver] = useState(false);
  const [attachOpen, setAttachOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [previewPending, setPreviewPending] = useState<PendingFile | null>(null);
  const previewArtifact = useArtifactPreview();
  // In a chat, files on this device show in its file viewer; elsewhere (New Chat) in a dialog of their own.
  const previewLocal = useLocalFilePreview();
  const showPending = (file: PendingFile) => (previewLocal ? previewLocal(file.file, file.filename) : setPreviewPending(file));
  const insertReference = (filename: string) => editorRef.current?.insertTextAtCursor(artifactReference(artifacts, filename));
  const hasProviders = !model || model.providers.providers.length > 0;
  const { pendingFiles, isUploading, uploadProgress } = files;
  const hasAttachments = (uploaded?.attachments.length ?? 0) + pendingFiles.length > 0;
  // Whether the attachment chips need the context meter's bar's room, which a narrow box then gives them (the meter shows
  // "15k/1M", context-panel.tsx): two or more chips that wouldn't fit beside the bar, so the row would scroll. One chip
  // never needs it: it shortens its name to the row's width instead. Decided against the room the chips would have with
  // the bar shown, so giving them its room never brings it straight back.
  const [attachmentsNeedRoom, setAttachmentsNeedRoom] = useState(false);
  const fitAttachments = useCallback(({ items, content, viewport }: { items: number; content: number; viewport: number }) => {
    setAttachmentsNeedRoom((crowded) => items > 1 && content > viewport - (crowded ? CONTEXT_BAR_ROOM_PX : 0) + 1);
  }, []);
  const attachmentsCrowded = hasAttachments && attachmentsNeedRoom;

  // A chip in the text naming a file on this device previews it here.
  const textReferences: ArtifactReferenceActions = {
    ...references,
    preview: (filename) => {
      const pending = pendingFiles.find((file) => file.filename === filename);
      if (pending) return showPending(pending);
      references.preview(filename);
    },
  };

  // Only files: a text dragged into the field is the field's own.
  const dragsFiles = (event: React.DragEvent) => event.dataTransfer.types.includes("Files");
  // Its bars fold: the chat input's on a phone, a reply's at every width.
  const foldable = collapsible || folded !== undefined;

  return (
    <section
      aria-label={label}
      aria-busy={busy}
      data-folded={folded ? "" : undefined}
      data-attachments-crowded={attachmentsCrowded ? "" : undefined}
      className={cn(
        collapsible && "composer-box",
        folded !== undefined && "composer-fold",
        "@container/composer rounded-xl border border-border bg-background transition-colors focus-within:border-primary/50 focus-within:bg-background focus-within:ring-1 focus-within:ring-primary/20",
        isDragOver && "border-primary ring-2 ring-primary/30",
        className,
      )}
      onDragOver={(event) => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setIsDragOver(true);
      }}
      onDragLeave={(event) => {
        if (!dragsFiles(event)) return;
        event.preventDefault();
        event.stopPropagation();
        setIsDragOver(false);
      }}
      onDrop={(event) => {
        if (!event.dataTransfer.files.length) return;
        event.preventDefault();
        event.stopPropagation();
        setIsDragOver(false);
        onAddFiles(Array.from(event.dataTransfer.files), "drop");
      }}
    >
      <input
        ref={files.fileInputRef}
        type="file"
        multiple
        className="hidden"
        aria-label="Upload attachments"
        onChange={(event) => {
          const chosen = Array.from(event.target.files ?? []);
          event.target.value = "";
          if (chosen.length) onAddFiles(chosen, "picker");
        }}
      />
      {isUploading && (
        <div className="flex items-center gap-2 px-3 pt-2 text-xs" role="status" aria-live="polite">
          <span className="min-w-0 flex-1 truncate">
            {uploadProgress
              ? `Uploading ${uploadProgress.filename}: ${uploadProgress.uploadedBytes.toLocaleString()} / ${uploadProgress.totalBytes.toLocaleString()} bytes${uploadProgress.bytesPerSecond === null ? "" : ` · ${Math.round(uploadProgress.bytesPerSecond).toLocaleString()} B/s`}${uploadProgress.etaSeconds === null ? "" : ` · File ETA ${Math.ceil(uploadProgress.etaSeconds)}s`}`
              : "Starting upload…"}
          </span>
          {uploadProgress && <progress aria-label="Attachment upload progress" max={uploadProgress.totalBytes || 1} value={uploadProgress.uploadedBytes} className="w-20" />}
          <button type="button" className="cursor-pointer underline" onClick={files.cancelUpload}>
            Cancel upload
          </button>
        </div>
      )}
      {/* Top row and text: attach and attachment chips at the top-left, context usage at the top-right, and the text
          field below. The attach button's 7px side padding puts the paperclip's centre 23px in, over the model chip's
          maker mark in the bottom row (8px row padding, 8px chip padding, a 14px mark). While a phone's chat input is
          collapsed, or a reply folded (composer.css), attach and the chips fold away and the context meter stays beside
          the collapsed text. */}
      <div className="composer-main">
        <div className={foldable ? "composer-bar composer-top-bar" : "composer-top-bar"}>
          <div className={cn("flex min-w-0 items-center gap-1.5 pt-1.5 pl-2", context ? "pr-1.5" : "pr-2")}>
            <Popover open={attachOpen} onOpenChange={setAttachOpen}>
              <PopoverTrigger asChild>
                <button
                  type="button"
                  disabled={busy}
                  className="shrink-0 cursor-pointer rounded px-[7px] py-1.5 text-muted-foreground/60 transition-colors hover:bg-muted/50 hover:text-muted-foreground disabled:opacity-50"
                  title="Attach files"
                  aria-label="Attach files"
                >
                  <Paperclip className="h-4 w-4" />
                </button>
              </PopoverTrigger>
              <PopoverContent className="w-44 p-1" align="start" side="top">
                <button
                  type="button"
                  onClick={() => {
                    setAttachOpen(false);
                    files.openFilePicker();
                  }}
                  className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs transition-colors hover:bg-muted/50"
                >
                  <Upload className="h-3.5 w-3.5" />
                  Upload file
                </button>
                {artifacts?.length ? (
                  <button
                    type="button"
                    onClick={() => {
                      setAttachOpen(false);
                      setLibraryOpen(true);
                    }}
                    className="flex w-full cursor-pointer items-center gap-2 rounded px-2.5 py-1.5 text-xs transition-colors hover:bg-muted/50"
                  >
                    <FolderOpen className="h-3.5 w-3.5" />
                    Select artifact
                  </button>
                ) : null}
              </PopoverContent>
            </Popover>
            {hasAttachments ? (
              <ChipStrip onFit={fitAttachments}>
                {uploaded?.attachments.map((attachment) => (
                  <UploadedFileChip
                    key={`uploaded:${attachment.filename}`}
                    attachment={attachment}
                    disabled={busy}
                    deleting={uploaded.deleting.has(attachment.filename)}
                    onPreview={() => previewArtifact?.(attachment.filename, attachment.worker ?? null)}
                    onRemove={() => uploaded.onRemove(attachment)}
                    onDelete={() => uploaded.onDelete(attachment)}
                  />
                ))}
                {pendingFiles.map((file) => (
                  <PendingFileChip
                    key={`pending:${file.draftId}`}
                    file={file}
                    disabled={busy}
                    progress={isUploading && uploadProgress ? { draftId: uploadProgress.draftId, fileBytes: uploadProgress.fileBytes, fileTotal: uploadProgress.fileTotal } : null}
                    onPreview={() => showPending(file)}
                    onReference={() => insertReference(file.filename)}
                    onRemove={() => onRemovePending(file)}
                  />
                ))}
              </ChipStrip>
            ) : null}
          </div>
        </div>
        {context ? <div className="composer-context">{context}</div> : null}

        {/* The text, where references to files are chips. */}
        <PromptEditor
          ref={editorRef}
          aria-label={textLabel}
          {...(reloadSafe ? { "data-reload-safe": "" } : {})}
          value={text}
          onValueChange={onTextChange}
          placeholder={placeholder}
          className="rounded-none bg-transparent! focus-visible:ring-0"
          variant="composer"
          disabled={busy}
          onKeyDown={onKeyDown}
          onPasteFiles={(pasted) => onAddFiles(pasted, "paste")}
          mentions
          suppressMentions={suppressMentions}
          skills={skills}
          sessionId={sessionId}
          references={textReferences}
          autoFocus={autoFocus}
        />
        {collapsible ? <div className="composer-collapse-shade" aria-hidden="true" /> : null}
      </div>

      {/* Bottom row: the model, the worker and the browser, and further chips at the left; the actions at the right,
          under the chips when the box is too narrow for both. */}
      <div className={foldable ? "composer-bar" : undefined}>
        <div className="flex flex-wrap items-center gap-1 px-2 py-1.5">
          <div className="flex min-w-0 grow basis-40 items-center gap-1">
            {model && !hasProviders ? (
              <NoModelSelector disabled={model.disabled} reason={model.note} />
            ) : model && model.selection ? (
              <ModelSelector
                providers={model.providers}
                selection={model.selection}
                onSelect={model.onSelect}
                disabled={model.disabled}
                label={model.label}
                popoverLabel={model.popoverLabel}
                footerNote={model.footerNote}
                note={model.note}
                className={NAME_CHIP_CLASS}
                nameClassName="max-w-none"
              />
            ) : null}
            {/* Where the agent works: the worker and the chat's browser. A narrow box makes them one chip with one menu,
                the worker's name (without its icon and chevron) and the browser's icon right after it
                (worker-browser-selector.tsx). Its name shares the row with the model's. */}
            {worker && browser ? (
              <WorkerBrowserSelector
                worker={{
                  workers: worker.workers,
                  selectedLabel: worker.selectedLabel,
                  disabled: worker.disabled ?? false,
                  loading: worker.loading ?? false,
                  onSelect: worker.onSelect,
                  useLabel: worker.useLabel,
                  shellBranch: worker.shellBranch,
                  movesFrom: worker.movesFrom,
                  lockedReason: worker.lockedReason,
                }}
                browser={browser}
                className={NAME_CHIP_CLASS}
              />
            ) : worker || browser ? (
              <div className={cn("flex items-center gap-1", NAME_CHIP_CLASS)}>
                {worker ? (
                  <WorkerSelector
                    workers={worker.workers}
                    selectedLabel={worker.selectedLabel}
                    disabled={worker.disabled ?? false}
                    loading={worker.loading ?? false}
                    className="min-w-0 max-w-full"
                    onSelect={worker.onSelect}
                    useLabel={worker.useLabel}
                    shellBranch={worker.shellBranch}
                    movesFrom={worker.movesFrom}
                    lockedReason={worker.lockedReason}
                  />
                ) : null}
                {browser ? <BrowserSelector sessionId={browser.sessionId} newChat={browser.newChat} disabled={browser.disabled} /> : null}
              </div>
            ) : null}
            {chips}
          </div>
          {actions ? <div className="ml-auto flex shrink-0 items-center gap-1">{actions}</div> : null}
        </div>
      </div>

      <LocalFilePreviewDialog file={previewPending} onClose={() => setPreviewPending(null)} />
      {artifacts?.length ? (
        <ArtifactLibraryDialog
          open={libraryOpen}
          onOpenChange={setLibraryOpen}
          artifacts={artifacts}
          pendingFiles={pendingFiles}
          onAdd={(filenames) => {
            for (const filename of filenames) insertReference(filename);
          }}
        />
      ) : null}
    </section>
  );
}

/** Select artifact: references to files of the conversation's artifacts folder go into the text. */
function ArtifactLibraryDialog({
  open,
  onOpenChange,
  artifacts,
  pendingFiles,
  onAdd,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  artifacts: readonly AvailableArtifact[];
  pendingFiles: readonly PendingFile[];
  onAdd: (filenames: string[]) => void;
}) {
  const [selection, setSelection] = useState<Set<string>>(new Set());
  const [previewing, setPreviewing] = useState<string | null>(null);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) {
      setSelection(new Set());
      setPreviewing(null);
    }
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogContent className="flex max-h-[70dvh] max-w-2xl flex-col overflow-hidden">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="h-4 w-4" />
            Artifacts
          </DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 gap-3 overflow-hidden">
          {/* File list */}
          <div className="w-1/2 overflow-y-auto rounded-md border border-border">
            {artifacts.map(({ filename, type }) => (
              <div
                key={filename}
                className={cn("flex items-center gap-2 border-b border-border px-3 py-2 transition-colors last:border-b-0", previewing === filename && "bg-muted/50")}
              >
                <Checkbox
                  checked={selection.has(filename)}
                  onCheckedChange={() =>
                    setSelection((previous) => {
                      const next = new Set(previous);
                      if (next.has(filename)) next.delete(filename);
                      else next.add(filename);
                      return next;
                    })
                  }
                />
                <button
                  type="button"
                  onClick={() => setPreviewing(filename)}
                  className="flex min-w-0 flex-1 cursor-pointer items-center gap-1.5 text-left hover:text-foreground"
                >
                  {type === "image" ? <Image className="h-3.5 w-3.5 shrink-0 text-muted-foreground" /> : <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" />}
                  <span className="truncate text-xs">{filename}</span>
                </button>
              </div>
            ))}
          </div>

          {/* Preview pane */}
          <div className="w-1/2 overflow-y-auto rounded-md border border-border p-3">
            {(() => {
              if (!previewing) return <p className="py-8 text-center text-xs text-muted-foreground">Click a filename to preview</p>;
              const pending = pendingFiles.find((file) => file.filename === previewing);
              const artifact = artifacts.find((candidate) => candidate.filename === previewing);
              if (pending?.type === "image" && pending.previewUrl) return <img src={pending.previewUrl} alt={pending.filename} className="max-w-full rounded" />;
              if (pending?.type === "text" && pending.textContent) {
                return (
                  <Streamdown mode="static" className="prose prose-sm max-w-none dark:prose-invert">
                    {pending.textContent}
                  </Streamdown>
                );
              }
              if (artifact?.type === "image") return <p className="py-8 text-center text-xs text-muted-foreground">Image preview not available for server artifacts</p>;
              return <p className="py-8 text-center text-xs text-muted-foreground">Preview not available</p>;
            })()}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-border pt-3">
          <span className="text-xs text-muted-foreground">{selection.size} selected</span>
          <Button
            size="sm"
            disabled={selection.size === 0}
            onClick={() => {
              onAdd([...selection]);
              close(false);
            }}
          >
            Add {selection.size > 0 ? `${selection.size} file${selection.size > 1 ? "s" : ""}` : "files"}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
