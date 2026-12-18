import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ChevronDown, ChevronUp, Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { useChatExpansion } from "./chat-expansion-state";

/** How tall long content shows until it is expanded, in CSS pixels. */
const PREVIEW_HEIGHT = 320;
/** The tallest content that expands in place; taller content opens in a dialog. */
const INLINE_HEIGHT = 600;

/** How content shows: whole, its start with "Show more", or its start with "View full …". */
type PreviewFit = "whole" | "inline" | "dialog";

/** A pixel of slack for rounding. */
const previewFit = (height: number): PreviewFit => (height <= PREVIEW_HEIGHT + 1 ? "whole" : height <= INLINE_HEIGHT + 1 ? "inline" : "dialog");

/** The clipped content fades out at its bottom; its last line's height stays clear for the action's label. */
const FADE = "[mask-image:linear-gradient(to_bottom,black_calc(100%_-_4rem),transparent_calc(100%_-_1.25rem))]";
/** Over clipped content, the frame's one action: with the frame's radius and padding, its label sits where the content is cut. */
const CLIPPED_ACTION =
  "group absolute inset-0 flex cursor-pointer items-end rounded-[inherit] p-[inherit] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring";
/** Below expanded content. */
const EXPANDED_ACTION =
  "group mt-2 flex w-fit cursor-pointer items-center rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background";
const ACTION_LABEL = "flex items-center gap-1.5 text-xs font-medium text-muted-foreground group-hover:text-foreground";

/**
 * Something a person wrote that may be long, kept compact in the conversation without cutting it: a sent message
 * (`UserMessageContent`), the custom answers and notes of a reply to the agent's questions (`AnswersPanel`), and the
 * additional context of a reply to an environment request. Content up to `PREVIEW_HEIGHT` tall shows whole. Taller
 * content shows its start, fading out at the bottom, and the whole frame becomes one keyboard-accessible button: up
 * to `INLINE_HEIGHT` tall, **Show more** expands it in place (Show less below it folds it again); taller, `label`
 * ("View full answer") opens it whole in a scrollable, viewport-bounded dialog whose header is one row (its title,
 * its description cut to that row, and Close). Heights are measured from the content's natural height, so responsive
 * wrapping and late image, font and Markdown sizing count. The clipped preview is inert: its links and controls are
 * reached expanded or in the dialog. Whether it is expanded outlives its row as the history virtualizes
 * (`useChatExpansion`, by `expansionKey`).
 *
 * `className` styles the frame (border, radius, padding, background); the action takes its radius and padding, so
 * the label sits where the content is cut on any frame. The fade is a mask, so it suits any background.
 */
export function CappedPreview({
  children,
  className,
  head,
  expansionKey,
  label,
  title,
  description,
  regionLabel,
  full,
}: {
  /** The content: capped in the frame, whole when expanded, and whole in the dialog unless `full` says otherwise. */
  children: ReactNode;
  className?: string;
  /** A caption above the content, inside the frame and outside the cap, such as an answer's "Custom answer". */
  head?: ReactNode;
  /** Names this preview in its chat item's expansion scope, so that it stays expanded when its row remounts. */
  expansionKey: string;
  /** The dialog button's text and name, such as "View full answer". */
  label: string;
  title: string;
  /** What the content is about, when that says something (the question an answer answers, who sent a message):
   * beside the title, cut to the header's row, whole in its tooltip. */
  description?: string;
  /** The name of the dialog's scrolling region, such as "Full answer". */
  regionLabel: string;
  /** What the dialog shows, when the content should read differently there (larger type, say). */
  full?: ReactNode;
}) {
  const bodyRef = useRef<HTMLDivElement>(null);
  const previewId = useId();
  const [expanded, setExpanded] = useChatExpansion(expansionKey);
  const [measured, setMeasured] = useState<PreviewFit | null>(null);

  useLayoutEffect(() => {
    const body = bodyRef.current;
    if (!body) return;
    // The body keeps its natural height while the preview clips it, so it measures the content collapsed or
    // expanded, and catches width, image, font and Markdown changes.
    const measure = () => setMeasured(previewFit(body.scrollHeight));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  // Until it is measured, an expanded preview shows expanded (its row remounting as the history virtualizes) and any
  // other shows its start, so the row is already as tall as it will be.
  const fit = measured ?? (expanded ? "inline" : null);
  const whole = fit === "whole" || (fit === "inline" && expanded);
  const clipped = !whole && fit !== null;

  return (
    <Dialog>
      <div className={cn("relative", className)}>
        {head}
        {/* Positioned as well as clipping: absolutely positioned content (a chip's screen-reader text) is clipped with
            the rest, instead of reaching past the preview and making the conversation scroll. */}
        <div id={previewId} className={cn("relative overflow-hidden", clipped && FADE)} style={whole ? undefined : { maxHeight: PREVIEW_HEIGHT }}>
          {/* A clipped preview has one action. Its hidden links and controls must not receive focus; they are there
              expanded or in the dialog. */}
          <div ref={bodyRef} className="flow-root" inert={clipped}>
            {children}
          </div>
        </div>
        {fit === "inline" ? (
          // One button, over the clipped content or below the expanded content, so it keeps the focus.
          <button type="button" aria-expanded={expanded} aria-controls={previewId} onClick={() => setExpanded((value) => !value)} className={expanded ? EXPANDED_ACTION : CLIPPED_ACTION}>
            <span className={ACTION_LABEL}>
              {expanded ? <ChevronUp className="size-3.5" aria-hidden="true" /> : <ChevronDown className="size-3.5" aria-hidden="true" />}
              {expanded ? "Show less" : "Show more"}
            </span>
          </button>
        ) : fit === "dialog" ? (
          <DialogTrigger asChild>
            <button type="button" className={CLIPPED_ACTION} aria-label={label}>
              <span className={ACTION_LABEL}>
                <Maximize2 className="size-3.5" aria-hidden="true" />
                {label}
              </span>
            </button>
          </DialogTrigger>
        ) : null}
      </div>
      <DialogContent
        showCloseButton={false}
        // Only a description describes the content.
        {...(description ? {} : { "aria-describedby": undefined })}
        className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden p-0 sm:max-w-3xl"
      >
        <DialogHeader className="shrink-0 flex-row items-center gap-2 border-b py-1.5 pl-5 pr-3 text-left">
          <DialogTitle className="shrink-0 text-sm">{title}</DialogTitle>
          {description ? (
            <DialogDescription className="min-w-0 truncate text-xs" title={description}>
              {description}
            </DialogDescription>
          ) : null}
          <DialogClose asChild>
            <Button type="button" variant="ghost" size="icon-sm" className="ml-auto text-muted-foreground" aria-label="Close">
              <X />
            </Button>
          </DialogClose>
        </DialogHeader>
        <div className="min-h-0 overflow-y-auto overscroll-contain px-5 py-4" tabIndex={0} role="region" aria-label={regionLabel}>
          {full ?? children}
        </div>
      </DialogContent>
    </Dialog>
  );
}
