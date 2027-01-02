import { useLayoutEffect, useRef, useState, type ReactNode, type SyntheticEvent } from "react";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { bindImageZoom, type ImageMemory, type ImageZoom, type ImageZoomState } from "./image-zoom";

/** Shared DialogContent sizing for full-bleed image viewer popups. */
export const IMAGE_VIEWER_DIALOG_CLASS =
  "flex h-[min(88dvh,56rem)] w-full max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(92vw,80rem)]";

export type ImageDimensions = { width: number; height: number };

const ZOOM_BUTTON = "h-7 rounded-md text-muted-foreground hover:text-foreground aria-disabled:pointer-events-none aria-disabled:opacity-40";

/** The zoom's buttons, for a mouse or a trackpad: fingers zoom the image itself. */
function ZoomButtons({ state: { percent, whole, largest }, zoom }: { state: ImageZoomState; zoom: () => ImageZoom | null }) {
  // All of a small image is its actual size.
  const fixed = whole && percent === 100;
  const resets = whole ? "Actual size" : "Reset zoom";
  return (
    <div role="group" aria-label="Zoom" className="absolute right-2.5 bottom-2.5 hidden items-center rounded-lg border border-border bg-background p-0.5 shadow-sm select-none any-pointer-fine:flex">
      {/* Never disabled, so that each keeps the keyboard's focus at the end of its way. */}
      <Button type="button" variant="ghost" size="icon" className={cn(ZOOM_BUTTON, "w-7")} aria-label="Zoom out" title="Zoom out" aria-disabled={whole} onClick={() => zoom()?.step(-1)}>
        <Minus aria-hidden="true" />
      </Button>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        className={cn("w-12 px-0 text-xs font-normal tabular-nums", ZOOM_BUTTON, "aria-disabled:opacity-100")}
        aria-label={fixed ? `${percent}%` : `${percent}%, ${resets}`}
        title={fixed ? undefined : resets}
        aria-disabled={fixed}
        onClick={() => zoom()?.toggle()}
      >
        {percent}%
      </Button>
      <Button type="button" variant="ghost" size="icon" className={cn(ZOOM_BUTTON, "w-7")} aria-label="Zoom in" title="Zoom in" aria-disabled={largest} onClick={() => zoom()?.step(1)}>
        <Plus aria-hidden="true" />
      </Button>
    </div>
  );
}

/**
 * An image in the middle of its stage: all of it, never larger than its actual size, until someone zooms in
 * (image-zoom.ts). It shows once it has loaded. `memory` keeps where they are in it. `children` lie over the stage, such
 * as what says that it loads.
 */
export function ImageViewerStage({
  src,
  alt,
  onDimensions,
  onLoad,
  onError,
  memory,
  className,
  children,
}: {
  src: string;
  alt: string;
  onDimensions?: (dimensions: ImageDimensions) => void;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: () => void;
  memory?: ImageMemory;
  className?: string;
  children?: ReactNode;
}) {
  const stage = useRef<HTMLDivElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const zoom = useRef<ImageZoom | null>(null);
  const [state, setState] = useState<ImageZoomState | null>(null);
  useLayoutEffect(() => {
    if (!stage.current || !image.current) return;
    const bound = bindImageZoom(stage.current, image.current, setState, memory);
    zoom.current = bound;
    return () => {
      bound.unbind();
      zoom.current = null;
    };
  }, [memory]);
  const whole = state?.whole ?? true;

  return (
    <div className={cn("relative min-h-0 flex-1 overflow-hidden bg-muted/35 dark:bg-zinc-950/60", className)}>
      {/* One finger on an image that is zoomed in moves it, and is none of the browser's. A finger that rests on it would
          select the text nearest to it, such as the file's name. */}
      <div
        ref={stage}
        tabIndex={whole ? -1 : 0}
        className={cn(
          "absolute inset-0 overflow-hidden p-3 outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset sm:p-5 any-pointer-fine:pb-12",
          whole ? "touch-pan-x touch-pan-y" : "cursor-grab touch-none active:cursor-grabbing",
        )}
      >
        <img
          ref={image}
          src={src}
          alt={alt}
          draggable={whole}
          className={cn("invisible absolute top-0 left-0 max-w-none rounded-md shadow-sm ring-1 ring-border/50 will-change-transform", whole && "cursor-zoom-in")}
          onLoad={(event) => {
            const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
            if (width && height) onDimensions?.({ width, height });
            onLoad?.(event);
          }}
          onError={onError}
        />
      </div>
      {state ? <ZoomButtons state={state} zoom={() => zoom.current} /> : null}
      {children}
    </div>
  );
}
