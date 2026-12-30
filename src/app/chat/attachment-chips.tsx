/**
 * The chips of the composer's attachment bar (composer.tsx): files still
 * on this device (`PendingFileChip`, uploaded when the message is saved or
 * sent) and files already uploaded to a worker (`UploadedFileChip`: a
 * draft's, a queued message's or an edited message's). Clicking a chip
 * previews the file (an uploaded one no preview shows downloads; ⌘/Ctrl-click
 * on a file on this device inserts a reference to it); its × removes it (a
 * pending file) or offers to remove it from the message or to delete it from
 * its worker (an uploaded one).
 */
import { useState } from "react";
import { CloudCheck, ExternalLink, File, Image, Loader2, Trash2, Unlink, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { inDesktop } from "@/app/desktop/bridge";
import { cn } from "@/lib/utils";
import type { MessageAttachment } from "../../../shared/message-attachments";
import { useNamesWorkers } from "./chat-access";
import { pendingFileLabel, type PendingFile } from "./pending-files";
import { workerImageType } from "../../../shared/worker-file-types";
import { IMAGE_VIEWER_DIALOG_CLASS, ImageViewerStage, ImageZoomToggle, type ImageDimensions } from "./image-viewer-stage";
import { formatTransferBytes } from "./transfer-display";
import { previewableName } from "./worker-file-preview";

function LocalImagePreviewBody({ file }: { file: PendingFile & { previewUrl: string } }) {
  const [zoomed, setZoomed] = useState(false);
  const [dimensions, setDimensions] = useState<ImageDimensions | null>(null);
  const format = file.mimeType.startsWith("image/") ? file.mimeType.slice("image/".length).toUpperCase() : null;

  return (
    <>
      <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
        <Image className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium" title={file.filename}>
          {file.filename}
        </DialogTitle>
        <DialogDescription className="sr-only">On this device; it is uploaded when you save or send the message.</DialogDescription>
        <div className="flex shrink-0 items-center gap-0.5">
          <ImageZoomToggle zoomed={zoomed} onToggle={() => setZoomed((value) => !value)} />
          {/* Only this page has the picture until it is uploaded, so the browser that the desktop app would open can't show it. */}
          {inDesktop ? null : (
            <Button asChild variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground">
              <a href={file.previewUrl} target="_blank" rel="noopener noreferrer" aria-label="Open image in new tab" title="Open in new tab">
                <ExternalLink className="size-3.5" aria-hidden="true" />
              </a>
            </Button>
          )}
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground" aria-label="Close preview">
              <X className="size-4" aria-hidden="true" />
            </Button>
          </DialogClose>
        </div>
      </div>
      <ImageViewerStage
        src={file.previewUrl}
        alt={file.filename}
        zoomed={zoomed}
        onToggleZoom={() => setZoomed((value) => !value)}
        onDimensions={setDimensions}
      />
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-background px-4 py-2 text-xs text-muted-foreground">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5 tabular-nums">
          {dimensions ? (
            <span>
              {dimensions.width} × {dimensions.height}
            </span>
          ) : null}
          {format ? <span>{format}</span> : null}
          <span>{formatTransferBytes(file.file.size)}</span>
        </div>
        <span>On this device; uploaded when you save or send.</span>
      </div>
    </>
  );
}

/** A file still on this device, before it is uploaded. */
export function LocalFilePreviewDialog({ file, onClose }: { file: PendingFile | null; onClose: () => void }) {
  const isImage = file?.type === "image" && !!file.previewUrl;
  return (
    <Dialog open={file !== null} onOpenChange={(open) => !open && onClose()}>
      <DialogContent
        showCloseButton={false}
        className={
          isImage
            ? IMAGE_VIEWER_DIALOG_CLASS
            : "flex max-h-[85dvh] w-full max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
        }
      >
        {file && isImage && file.previewUrl ? (
          <LocalImagePreviewBody key={file.draftId} file={file as PendingFile & { previewUrl: string }} />
        ) : file ? (
          <>
            <div className="flex shrink-0 items-center gap-2 border-b border-border px-4 py-2.5">
              <File className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <DialogTitle className="min-w-0 flex-1 truncate text-sm font-medium" title={file.filename}>
                {file.filename}
              </DialogTitle>
              <DialogDescription className="sr-only">On this device; it is uploaded when you save or send the message.</DialogDescription>
              <DialogClose asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="text-muted-foreground hover:text-foreground" aria-label="Close preview">
                  <X className="size-4" aria-hidden="true" />
                </Button>
              </DialogClose>
            </div>
            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {file.type === "text" && file.textContent !== undefined ? (
                <pre className="whitespace-pre-wrap break-words rounded-md bg-muted/40 p-3 font-mono text-xs">{file.textContent}</pre>
              ) : (
                <p className="py-8 text-center text-sm text-muted-foreground">{file.type === "text" ? "This file is too large to preview." : "Preview is not available for this file type."}</p>
              )}
            </div>
            <div className="flex shrink-0 flex-wrap items-center justify-between gap-x-4 gap-y-1 border-t border-border bg-background px-4 py-2 text-xs text-muted-foreground">
              <span className="tabular-nums">{formatTransferBytes(file.file.size)}</span>
              <span>On this device; uploaded when you save or send.</span>
            </div>
          </>
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

export type UploadProgress = { draftId: string; fileBytes: number; fileTotal: number } | null;

export function PendingFileChip({
  file,
  disabled,
  progress,
  onPreview,
  onReference,
  onRemove,
  previewTitle = "Click to preview",
}: {
  file: PendingFile;
  disabled: boolean;
  progress?: UploadProgress;
  onPreview: () => void;
  /** ⌘/Ctrl-click: insert a reference to the file at the text's caret. */
  onReference?: () => void;
  onRemove: () => void;
  previewTitle?: string;
}) {
  const name = pendingFileLabel(file);
  const title = `${file.type === "binary" ? name : previewTitle}${onReference ? " · ⌘/Ctrl-click to reference it in the text" : ""} · not uploaded yet`;
  return (
    <div className="inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-md border border-dashed border-border bg-muted/50 px-1.5 py-1" data-attachment="pending">
      <button
        type="button"
        onClick={(event) => (onReference && (event.metaKey || event.ctrlKey) ? onReference() : onPreview())}
        className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 hover:opacity-80"
        title={title}
      >
        {file.previewUrl ? (
          // Decorative: the file name beside it names the attachment.
          <img src={file.previewUrl} alt="" className="h-5 w-5 shrink-0 rounded object-cover" />
        ) : (
          <File className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        )}
        <span className="min-w-0 max-w-[120px] truncate text-[11px] text-muted-foreground">{name}</span>
      </button>
      {progress && progress.draftId === file.draftId ? (
        <progress
          aria-label={`Uploading ${file.filename}`}
          title={`${progress.fileBytes.toLocaleString()} / ${progress.fileTotal.toLocaleString()} bytes acknowledged`}
          max={progress.fileTotal || 1}
          value={progress.fileBytes}
          className="h-1.5 w-16 shrink-0"
        />
      ) : null}
      <button
        type="button"
        disabled={disabled}
        onClick={onRemove}
        aria-label={`Remove ${name}`}
        title={`Remove ${name}`}
        className="shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-destructive/20 disabled:cursor-not-allowed disabled:opacity-50"
      >
        <X className="h-3 w-3" aria-hidden="true" />
      </button>
    </div>
  );
}

/** A file this message already uploaded: it is on `attachment.worker`, or on the conversation's worker. */
export function UploadedFileChip({
  attachment,
  disabled,
  deleting,
  onPreview,
  onRemove,
  onDelete,
}: {
  attachment: MessageAttachment;
  disabled: boolean;
  deleting?: boolean;
  onPreview: () => void;
  /** Remove it from this message; the file stays on its worker. Absent: a read-only chip. */
  onRemove?: () => void;
  /** Delete the file from its worker as well; absent: no delete option. */
  onDelete?: () => void;
}) {
  const namesWorkers = useNamesWorkers();
  const worker = namesWorkers ? attachment.worker?.label : undefined;
  const Icon = workerImageType(attachment.filename) ? Image : File;
  return (
    <div
      className={cn(
        "inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-md border border-emerald-600/30 bg-emerald-500/10 px-1.5 py-1 dark:border-emerald-400/30",
        deleting && "opacity-60",
      )}
      data-attachment="uploaded"
    >
      <button
        type="button"
        onClick={onPreview}
        className="inline-flex min-w-0 cursor-pointer items-center gap-1.5 hover:opacity-80"
        title={`Uploaded${worker ? ` to ${worker}` : ""} · click to ${previewableName(attachment.filename) ? "preview" : "download"}`}
      >
        <Icon className="h-3.5 w-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span className="min-w-0 max-w-[120px] truncate text-[11px] text-foreground/80">{attachment.filename}</span>
        <CloudCheck className="h-3 w-3 shrink-0 text-emerald-700 dark:text-emerald-400" aria-label="Uploaded" />
      </button>
      {onRemove ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={disabled || deleting}
            aria-label={`Remove ${attachment.filename}`}
            title={`Remove ${attachment.filename}`}
            className="shrink-0 cursor-pointer rounded p-0.5 transition-colors hover:bg-destructive/20 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {deleting ? <Loader2 className="h-3 w-3 animate-spin" aria-hidden="true" /> : <X className="h-3 w-3" aria-hidden="true" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-60">
          <DropdownMenuItem onSelect={onRemove}>
            <Unlink aria-hidden="true" />
            Remove from this message
          </DropdownMenuItem>
          {onDelete ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem variant="destructive" onSelect={onDelete}>
                <Trash2 aria-hidden="true" />
                {/* Deleting can't wait for Save: the file goes now, also for messages that already show it. */}
                <span className="flex min-w-0 flex-col">
                  <span>Delete file{worker ? ` from ${worker}` : ""}</span>
                  <span className="text-[11px] opacity-80">Right away; Cancel doesn't bring it back</span>
                </span>
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      ) : null}
    </div>
  );
}
