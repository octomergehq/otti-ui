import type { ReactNode } from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Code2, Columns2, Download, Eye, Loader2, Lock, Menu, MoreHorizontal, RefreshCw, Save, Copy } from "lucide-react";
import { FileTypeIcon } from "@/app/pierre/file-icon";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { codeFileName, displayCodeFolder, displayCodePath } from "./code-file";

/**
 * The code view's one toolbar: the files button, the open file's name and
 * folder, and its actions. Beside a chat it stands in the panel's head (`slots`): the files button and the file in place
 * of the view's name, the actions before Expand and Close. On the Code page it is a row of its own.
 */
export type CodeToolbarSlots = { title: HTMLElement | null; actions: HTMLElement | null };

export function CodeToolbar({ slots, start, end }: { slots?: CodeToolbarSlots; start: ReactNode; end: ReactNode }) {
  if (slots) return <>{slots.title && createPortal(start, slots.title)}{slots.actions && createPortal(end, slots.actions)}</>;
  return (
    <div className="flex h-11 shrink-0 items-center gap-1 border-b border-border bg-background pl-1.5 pr-2">
      <div className="flex min-w-0 flex-1 items-center gap-1">{start}</div>
      <div className="flex shrink-0 items-center gap-1">{end}</div>
    </div>
  );
}

const ICON_BUTTON = "size-8 shrink-0 text-muted-foreground";
export const CODE_MOD_KEY = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent) ? "⌘" : "Ctrl+";

/** ☰: the file tree, as a drawer over the editor (narrow) or docked beside it (wide). */
export function FilesButton({ open, docked, onToggle, controls }: { open: boolean; docked: boolean; onToggle: () => void; controls?: string }) {
  const label = docked ? (open ? "Hide files" : "Show files") : open ? "Close files" : "Open files";
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon"
      className={cn(ICON_BUTTON, open && "bg-muted text-foreground")}
      aria-label={label}
      title={label}
      aria-expanded={open}
      aria-controls={controls}
      onClick={onToggle}
    >
      <Menu aria-hidden="true" />
    </Button>
  );
}

async function copyPath(path: string) {
  const shown = displayCodePath(path);
  try {
    await navigator.clipboard.writeText(shown);
    toast("Path copied", { description: shown });
  } catch {
    toast("Copy failed", { description: "The browser refused clipboard access.", tone: "error" });
  }
}

/**
 * The open file: its name over its folder, without a leading slash. A long folder is cut from its start, so the part
 * nearest the file stays; the whole path shows on hover, and a click copies it. `dirty`: a dot for unsaved edits.
 */
export function CodeFileTitle({ path, dirty, placeholder }: { path: string | null; dirty?: boolean; placeholder?: string }) {
  if (!path)
    return (
      <div className="flex min-w-0 flex-1 items-center gap-2 px-1 text-sm text-muted-foreground">
        <span className="truncate">{placeholder ?? "No file open"}</span>
      </div>
    );
  const name = codeFileName(path);
  const folder = displayCodeFolder(path);
  return (
    <button
      type="button"
      className="group flex min-w-0 flex-1 items-center gap-2 rounded-md px-1 py-0.5 text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
      title={`${displayCodePath(path)}\nClick to copy the path`}
      aria-label={`${displayCodePath(path)}${dirty ? ", unsaved changes" : ""}. Copy path`}
      onClick={() => void copyPath(path)}
    >
      <FileTypeIcon name={codeFileName(path)} />
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-4 text-foreground">
          <span className="truncate">{name}</span>
          {dirty && <span className="size-[7px] shrink-0 rounded-full bg-blue-500" aria-hidden="true" />}
        </span>
        {folder && (
          // Cut from its start: the right-to-left box puts the ellipsis on the left; the inner span keeps the path's own order.
          <span className="truncate text-left text-[11.5px] leading-[14px] text-muted-foreground [direction:rtl]">
            <span className="[direction:ltr] [unicode-bidi:embed]">{folder}</span>
          </span>
        )}
      </span>
    </button>
  );
}

/** Save: primary while there is something to save, resting otherwise. Its shortcut shows where there is room, and in
 * the tightest room it is its icon alone. */
export function SaveButton({ dirty, saving, compact, iconOnly = false, onSave }: { dirty: boolean; saving: boolean; compact: boolean; iconOnly?: boolean; onSave: () => void }) {
  return (
    <Button
      type="button"
      size="sm"
      variant={dirty ? "default" : "outline"}
      className={cn("h-7 shrink-0 gap-1.5 text-xs", iconOnly ? "w-7 px-0" : "px-2", !dirty && !saving && "text-muted-foreground")}
      disabled={!dirty || saving}
      onClick={onSave}
      title={`Save (${CODE_MOD_KEY}S)`}
      aria-label={iconOnly ? (saving ? "Saving" : "Save") : undefined}
      aria-keyshortcuts="Meta+S Control+S"
    >
      {saving ? <Loader2 className="size-3.5 animate-spin" aria-hidden="true" /> : <Save className="size-3.5" aria-hidden="true" />}
      {!iconOnly && (saving ? "Saving…" : "Save")}
      {!compact && !iconOnly && !saving && (
        <kbd className={cn("rounded px-1 font-sans text-[10.5px] font-medium tracking-wide", dirty ? "bg-white/15 text-primary-foreground/85" : "bg-muted text-muted-foreground/80")}>
          {CODE_MOD_KEY === "⌘" ? "⌘S" : "Ctrl+S"}
        </kbd>
      )}
    </Button>
  );
}

/** "Saved" for a moment after a save. */
export function SavedNote() {
  return (
    <span role="status" className="flex shrink-0 items-center gap-1 px-1 text-xs font-medium text-green-600 dark:text-green-500">
      <Check className="size-3.5" aria-hidden="true" />
      Saved
    </span>
  );
}

/** Read-only, with the reason on hover and focus; its lock alone in the tightest room. */
export function ReadOnlyChip({ reason, iconOnly = false }: { reason: string | null; iconOnly?: boolean }) {
  const chip = (
    <span
      tabIndex={reason ? 0 : undefined}
      className={cn(
        "flex h-7 shrink-0 items-center gap-1.5 rounded-full border border-border bg-muted/40 text-xs font-medium text-muted-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring",
        iconOnly ? "w-7 justify-center" : "px-2.5",
      )}
      aria-label={reason ? `Read-only: ${reason}` : "Read-only"}
    >
      <Lock className="size-3" aria-hidden="true" />
      {!iconOnly && "Read-only"}
    </span>
  );
  if (!reason) return chip;
  return (
    <TooltipProvider delayDuration={150}>
      <Tooltip>
        <TooltipTrigger asChild>{chip}</TooltipTrigger>
        <TooltipContent side="bottom" sideOffset={6} className="max-w-64">
          {reason}
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}

export type MarkdownMode = "edit" | "split" | "preview";
const MARKDOWN_MODES: ReadonlyArray<{ mode: MarkdownMode; label: string; Icon: typeof Code2 }> = [
  { mode: "edit", label: "Edit", Icon: Code2 },
  { mode: "split", label: "Split", Icon: Columns2 },
  { mode: "preview", label: "Preview", Icon: Eye },
];

/** Markdown: the source, the source beside its live preview, or the preview. `room`: the three with their labels, their
 * icons alone where the file's name needs the room, or one button that shows the view and opens the three. */
export function MarkdownModeSwitch({ mode, room, onChange }: { mode: MarkdownMode; room: "labels" | "icons" | "menu"; onChange: (mode: MarkdownMode) => void }) {
  if (room === "menu") {
    const current = MARKDOWN_MODES.find((option) => option.mode === mode) ?? MARKDOWN_MODES[2]!;
    return (
      <DropdownMenu modal={false}>
        <DropdownMenuTrigger asChild>
          <Button type="button" variant="ghost" size="sm" className="h-7 shrink-0 gap-0.5 px-1.5 text-muted-foreground data-[state=open]:bg-muted" aria-label={`Markdown view: ${current.label}`} title={`Markdown view: ${current.label}`}>
            <current.Icon className="size-3.5" aria-hidden="true" />
            <ChevronDown className="size-3" aria-hidden="true" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-40">
          {MARKDOWN_MODES.map(({ mode: option, label, Icon }) => (
            <DropdownMenuItem key={option} onSelect={() => onChange(option)} aria-current={mode === option ? "true" : undefined}>
              <Icon aria-hidden="true" />
              {label}
              {mode === option && <Check className="ml-auto" aria-hidden="true" />}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    );
  }
  return (
    <div role="group" aria-label="Markdown view" className="flex shrink-0 items-center gap-0.5 rounded-md bg-muted p-0.5">
      {MARKDOWN_MODES.map(({ mode: option, label, Icon }) => (
        <button
          key={option}
          type="button"
          aria-pressed={mode === option}
          aria-label={label}
          title={label}
          onClick={() => onChange(option)}
          className={cn(
            "flex h-6 items-center gap-1 rounded-[5px] text-xs font-medium text-muted-foreground outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring",
            room === "icons" ? "px-1.5" : "px-2",
            mode === option && "bg-background text-foreground shadow-sm",
          )}
        >
          <Icon className="size-3.5" aria-hidden="true" />
          {room === "labels" && label}
        </button>
      ))}
    </div>
  );
}

/** ⋯: what the old file header held. `onReload` re-reads the file (its caller asks first over unsaved edits). */
export function FileMenu({ path, downloadHref, onReload }: { path: string | null; downloadHref: string | null; onReload: (() => void) | null }) {
  return (
    <DropdownMenu modal={false}>
      <DropdownMenuTrigger asChild>
        <Button type="button" variant="ghost" size="icon" className={cn(ICON_BUTTON, "data-[state=open]:bg-muted data-[state=open]:text-foreground")} aria-label="File actions" title="File actions" disabled={!path}>
          <MoreHorizontal aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-56">
        {onReload && (
          <DropdownMenuItem onSelect={onReload}>
            <RefreshCw aria-hidden="true" />
            Reload from server
          </DropdownMenuItem>
        )}
        {path && (
          <DropdownMenuItem onSelect={() => void copyPath(path)}>
            <Copy aria-hidden="true" />
            Copy path
          </DropdownMenuItem>
        )}
        {path && downloadHref && (
          <DropdownMenuItem asChild>
            <a href={downloadHref} download={codeFileName(path)}>
              <Download aria-hidden="true" />
              Download
            </a>
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
