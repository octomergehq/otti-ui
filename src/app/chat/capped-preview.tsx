import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Maximize2, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** The clipped content fades out at its bottom; its last line's height stays clear for the trigger's label. */
const FADE = "[mask-image:linear-gradient(to_bottom,black_calc(100%_-_4rem),transparent_calc(100%_-_1.25rem))]";

/**
 * Something a person wrote that may be long, kept compact in the conversation without cutting it, as a long user
 * message is (`UserMessageContent`): the custom answers and notes of a reply to the agent's questions. The
 * preview is at most 20rem tall, measured by its actual overflow (responsive wrapping and late content sizing
 * included). Taller content fades out at the bottom, and the whole frame becomes one keyboard-accessible button,
 * `label` ("View full answer"), that opens the full content in a scrollable, viewport-bounded dialog whose header is
 * one row, as the message's dialog has (its title, its description cut to that row, and Close). The clipped preview is
 * inert: its links and controls are reached in the dialog. Shorter content shows as it is.
 *
 * `className` styles the frame (border, radius, padding, background); the button takes its radius and padding, so
 * the label sits where the content ends on any frame. The fade is a mask, so it suits any background.
 */
export function CappedPreview({
  children,
  className,
  head,
  label,
  title,
  description,
  regionLabel,
  full,
}: {
  /** The content: capped in the frame, and whole in the dialog unless `full` says otherwise. */
  children: ReactNode;
  className?: string;
  /** A caption above the content, inside the frame and outside the cap, such as an answer's "Custom answer". */
  head?: ReactNode;
  /** The button's text and name, such as "View full answer". */
  label: string;
  title: string;
  /** What the content is about, when that says something (the question an answer answers): beside the title, cut to
   * the header's row, whole in its tooltip. */
  description?: string;
  /** The name of the dialog's scrolling region, such as "Full answer". */
  regionLabel: string;
  /** What the dialog shows, when the content should read differently there (larger type, say). */
  full?: ReactNode;
}) {
  const previewRef = useRef<HTMLDivElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [clipped, setClipped] = useState(false);

  useLayoutEffect(() => {
    const preview = previewRef.current;
    const body = bodyRef.current;
    if (!preview || !body) return;
    const measure = () => setClipped(body.scrollHeight > preview.clientHeight + 1);
    measure();
    // The natural-height body catches content, image, font and Markdown changes even while the preview stays
    // capped; the preview catches responsive width changes.
    const observer = new ResizeObserver(measure);
    observer.observe(preview);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  return (
    <Dialog>
      <div className={cn("relative", className)}>
        {head}
        {/* Positioned as well as clipping: absolutely positioned content (a chip's screen-reader text) is clipped with
            the rest, instead of reaching past the preview. */}
        <div ref={previewRef} className={cn("relative max-h-80 overflow-hidden", clipped && FADE)}>
          {/* A clipped preview has one action. Its hidden links and controls
              must not receive focus; they remain available in the dialog. */}
          <div ref={bodyRef} className="flow-root" inert={clipped}>
            {children}
          </div>
        </div>
        {clipped && (
          <DialogTrigger asChild>
            <button
              type="button"
              className="group absolute inset-0 flex cursor-pointer items-end rounded-[inherit] p-[inherit] text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={label}
            >
              <span className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground group-hover:text-foreground">
                <Maximize2 className="size-3.5" aria-hidden="true" />
                {label}
              </span>
            </button>
          </DialogTrigger>
        )}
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
