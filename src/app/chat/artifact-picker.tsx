/**
 * Select artifact: the files of the conversation's artifacts folder, newest first, of which the composer puts references
 * to the chosen ones into its text. Every file is a tile that a click or a tap chooses: a picture shows as it is, another
 * file as its kind's icon with its name. The button on a tile opens its file in the chat's file viewer, above this dialog,
 * or downloads one no preview shows.
 */
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { Download, Eye, FolderOpen, ImageOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DIALOG_BODY, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkerImage } from "@/hooks/use-worker-file";
import { cn } from "@/lib/utils";
import type { WorkerFileRequest } from "@/lib/worker-file-cache";
import { workerImageType } from "../../../shared/worker-file-types";
import type { AvailableArtifact } from "./composer";
import { savedFileIcon } from "./saved-file-preview";
import { savedFileName } from "./transfer-display";
import { previewableName } from "./worker-file-preview";
import { useArtifactPreview } from "./worker-file-viewer";

/** The coordinate map of a browser screenshot, which the server keeps for the agent's clicks. */
const SCREENSHOT_MAP = /^[0-9a-f]{16}-screenshot-map\.json$/;
/** The copy of a picture the agent read, which the server keeps to show what it saw. */
const READ_COPY = /^[0-9a-f]{24}-[0-9a-f]{24}\.(?:png|jpg)$/;

/**
 * The files to choose from, newest first. Those the server makes for itself are none: the maps of the agent's browser
 * screenshots, and the copy of a picture that is in the folder too, which would show twice. The listing has no checksums:
 * the picture a copy was made of is the one of its size.
 */
export function selectableArtifacts(artifacts: readonly AvailableArtifact[]): AvailableArtifact[] {
  const pictures = new Set(artifacts.flatMap(({ filename, size }) => (workerImageType(filename) && !READ_COPY.test(filename) ? [size] : [])));
  return artifacts
    .filter(({ filename, size }) => !SCREENSHOT_MAP.test(filename) && !(READ_COPY.test(filename) && pictures.has(size)))
    .sort((a, b) => Date.parse(b.modifiedAt) - Date.parse(a.modifiedAt));
}

/**
 * How many pictures are read at once. A worker reads a conversation's files one after another, so more would come no
 * sooner, and a file opened meanwhile, or one the agent reads, would wait for all of them.
 */
const PICTURES_AT_ONCE = 3;
/** A picture shown again within this long uses the copy this page kept, as the transcript's do. */
const PICTURE_MAX_AGE_MS = 30_000;

/** Calls `start` when it is `tile`'s turn to be read. What it returns ends the turn, or the wait for it. */
type WaitForTurn = (tile: Element, start: () => void) => () => void;

/** The tiles in view take turns, `PICTURES_AT_ONCE` at a time, from the first on. One that scrolls away before its turn waits until it is back. */
function createTurns(): WaitForTurn {
  let reading = 0;
  const starts = new Map<Element, () => void>();
  const inView = new Set<Element>();
  const startNext = () => {
    for (const tile of inView) {
      if (reading >= PICTURES_AT_ONCE) return;
      const start = starts.get(tile)!;
      leave(tile);
      reading++;
      start();
    }
  };
  // One observer for all of them: it reports them in their order.
  const observer = new IntersectionObserver((entries) => {
    for (const { target, isIntersecting } of entries) {
      if (isIntersecting && starts.has(target)) inView.add(target);
      else inView.delete(target);
    }
    startNext();
  });
  const leave = (tile: Element) => {
    observer.unobserve(tile);
    inView.delete(tile);
    return starts.delete(tile);
  };
  return (tile, start) => {
    starts.set(tile, start);
    observer.observe(tile);
    return () => {
      if (!leave(tile)) reading--;
      startNext();
    };
  };
}

/** A picture of the folder, read once its tile is in view and its turn has come. */
function ArtifactPicture({ sessionId, filename, type, waitForTurn }: { sessionId: string; filename: string; type: string; waitForTurn: WaitForTurn }) {
  const frame = useRef<HTMLSpanElement>(null);
  const [started, setStarted] = useState(false);
  const [undrawable, setUndrawable] = useState(false);
  const request = useMemo<WorkerFileRequest | null>(() => (started ? { kind: "artifact", sessionId, filename, worker: null } : null), [started, sessionId, filename]);
  const { url, failure, reading } = useWorkerImage(request, type, { maxAgeMs: PICTURE_MAX_AGE_MS });
  const done = started && !reading;
  useEffect(() => {
    if (!done && frame.current) return waitForTurn(frame.current, () => setStarted(true));
  }, [done, waitForTurn]);
  return (
    // Out of the flow: a tall picture would stretch its tile, whose height is only a preference (`aspect-ratio`).
    <span ref={frame} className="absolute inset-0 flex items-center justify-center" title={failure?.message}>
      {url && !undrawable ? (
        // Decorative: the name under it names it.
        <img src={url} alt="" decoding="async" draggable={false} className="size-full object-cover" onError={() => setUndrawable(true)} />
      ) : done ? (
        <ImageOff className="size-6 text-muted-foreground" aria-hidden="true" />
      ) : (
        <span className="size-full animate-pulse bg-muted motion-reduce:animate-none" />
      )}
    </span>
  );
}

const ArtifactTile = memo(function ArtifactTile({
  sessionId,
  filename,
  selected,
  onToggle,
  waitForTurn,
}: {
  sessionId: string;
  filename: string;
  selected: boolean;
  onToggle: (filename: string) => void;
  waitForTurn: WaitForTurn;
}) {
  const id = useId();
  const preview = useArtifactPreview();
  const name = savedFileName(filename);
  const type = workerImageType(filename);
  const Icon = savedFileIcon(filename);
  const [OpenIcon, action] = previewableName(filename) ? [Eye, "Preview"] : [Download, "Download"];
  return (
    // The focus shows around the tile: around the checkbox it could be lost in the picture.
    <li
      className={cn(
        "flex min-w-0 flex-col overflow-hidden rounded-lg border transition-colors has-[[role=checkbox]:focus-visible]:ring-[3px] has-[[role=checkbox]:focus-visible]:ring-ring/50",
        selected ? "border-primary ring-1 ring-primary" : "hover:border-foreground/40",
      )}
    >
      <label htmlFor={id} className="relative flex aspect-[4/3] cursor-pointer items-center justify-center bg-muted/30">
        {type ? <ArtifactPicture sessionId={sessionId} filename={filename} type={type} waitForTurn={waitForTurn} /> : <Icon className="size-7 text-muted-foreground" aria-hidden="true" />}
        <Checkbox
          id={id}
          checked={selected}
          onCheckedChange={() => onToggle(filename)}
          // Outlined in the page's colour, so that it stands out on a picture of its own colour.
          className="absolute top-2 left-2 size-5 border-foreground/60 bg-background/80 ring-2 ring-background/80 focus-visible:ring-2 focus-visible:ring-background/80 dark:bg-background/80"
        />
      </label>
      <div className="flex flex-1 items-center">
        <label htmlFor={id} title={filename} className="flex min-w-0 flex-1 cursor-pointer items-center self-stretch py-1.5 pl-2.5 select-none">
          <span className="line-clamp-2 text-xs wrap-anywhere">{name}</span>
        </label>
        {preview ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            onClick={() => preview(filename)}
            aria-label={`${action} ${name}`}
            title={action}
            className="shrink-0 text-muted-foreground ring-inset hover:text-foreground"
          >
            <OpenIcon />
          </Button>
        ) : null}
      </div>
    </li>
  );
});

/** How many tiles show at first, and are added whenever the last ones come near: a folder can hold thousands of files. */
const TILES_AT_ONCE = 40;

/** The dialog's tiles and its button. What is chosen lasts as long as the dialog is open. */
function ArtifactChoice({ sessionId, artifacts, onAdd }: { sessionId: string; artifacts: readonly AvailableArtifact[]; onAdd: (filenames: string[]) => void }) {
  // In the order they are chosen, which their references keep.
  const [selection, setSelection] = useState<readonly string[]>([]);
  const toggle = useCallback(
    (filename: string) => setSelection((previous) => (previous.includes(filename) ? previous.filter((other) => other !== filename) : [...previous, filename])),
    [],
  );
  const [waitForTurn] = useState(createTurns);
  const [shown, setShown] = useState(TILES_AT_ONCE);
  const list = useRef<HTMLDivElement>(null);
  const end = useRef<HTMLDivElement>(null);
  const more = shown < artifacts.length;
  useEffect(() => {
    if (!more || !end.current) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry?.isIntersecting) setShown((count) => count + TILES_AT_ONCE);
      },
      { root: list.current, rootMargin: "100%" },
    );
    observer.observe(end.current);
    return () => observer.disconnect();
  }, [more, shown]);
  const count = selection.length;
  return (
    <>
      <div ref={list} className={cn(DIALOG_BODY, "-mx-1 p-1")}>
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
          {artifacts.slice(0, shown).map(({ filename }) => (
            <ArtifactTile key={filename} sessionId={sessionId} filename={filename} selected={selection.includes(filename)} onToggle={toggle} waitForTurn={waitForTurn} />
          ))}
        </ul>
        {more ? <div ref={end} /> : null}
      </div>
      <div className="flex shrink-0 justify-end">
        <Button size="sm" disabled={count === 0} onClick={() => onAdd([...selection])}>
          Add {count === 0 ? "files" : count === 1 ? "1 file" : `${count} files`}
        </Button>
      </div>
    </>
  );
}

export function ArtifactPicker({
  sessionId,
  artifacts,
  open,
  onOpenChange,
  onAdd,
}: {
  sessionId: string;
  artifacts: readonly AvailableArtifact[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onAdd: (filenames: string[]) => void;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent aria-describedby={undefined} className="flex max-h-[85dvh] flex-col overflow-hidden sm:max-w-[min(48rem,calc(100%-2rem))]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FolderOpen className="size-4" aria-hidden="true" />
            Artifacts
          </DialogTitle>
        </DialogHeader>
        <ArtifactChoice
          sessionId={sessionId}
          artifacts={artifacts}
          onAdd={(filenames) => {
            onAdd(filenames);
            onOpenChange(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
}
