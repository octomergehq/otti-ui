import type { SyntheticEvent } from "react";
import { ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/** Shared DialogContent sizing for full-bleed image viewer popups. */
export const IMAGE_VIEWER_DIALOG_CLASS =
  "flex h-[min(88dvh,56rem)] w-full max-w-[calc(100vw-1rem)] flex-col gap-0 overflow-hidden p-0 sm:max-w-[min(92vw,80rem)]";

export type ImageDimensions = { width: number; height: number };

export function ImageZoomToggle({
  zoomed,
  onToggle,
  disabled,
}: {
  zoomed: boolean;
  onToggle: () => void;
  disabled?: boolean;
}) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      disabled={disabled}
      onClick={onToggle}
      aria-pressed={zoomed}
      title={zoomed ? "Fit image to view" : "View at actual size (100%)"}
      className="h-8 gap-1.5 px-2 text-xs text-muted-foreground hover:text-foreground"
    >
      {zoomed ? <ZoomOut className="size-3.5" aria-hidden /> : <ZoomIn className="size-3.5" aria-hidden />}
      <span className="hidden sm:inline">{zoomed ? "Fit" : "100%"}</span>
    </Button>
  );
}

/**
 * Centered image stage with Fit ↔ 100% actual-size zoom.
 * In Fit mode the image scales down to fill the available stage without
 * upscaling small images; in 100% mode it renders at natural pixels with
 * four-way scrolling (`m-auto` inside flex avoids negative-scroll clipping).
 */
export function ImageViewerStage({
  src,
  alt,
  zoomed,
  onToggleZoom,
  onDimensions,
  onLoad,
  onError,
  className,
}: {
  src: string;
  alt: string;
  zoomed: boolean;
  onToggleZoom: () => void;
  onDimensions?: (dimensions: ImageDimensions) => void;
  onLoad?: (event: SyntheticEvent<HTMLImageElement>) => void;
  onError?: () => void;
  className?: string;
}) {
  const handleLoad = (event: SyntheticEvent<HTMLImageElement>) => {
    const { naturalWidth: width, naturalHeight: height } = event.currentTarget;
    if (width && height) onDimensions?.({ width, height });
    onLoad?.(event);
  };

  return (
    <div
      className={cn(
        "relative min-h-0 flex-1 bg-muted/35 dark:bg-zinc-950/60",
        zoomed ? "overflow-auto p-4" : "flex items-center justify-center overflow-hidden p-3 sm:p-5",
        className,
      )}
    >
      {zoomed ? (
        <div className="flex min-h-full min-w-full">
          <img
            src={src}
            alt={alt}
            onClick={onToggleZoom}
            onLoad={handleLoad}
            onError={onError}
            className="m-auto block max-w-none shrink-0 cursor-zoom-out rounded-md shadow-sm ring-1 ring-border/50"
          />
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          onClick={onToggleZoom}
          onLoad={handleLoad}
          onError={onError}
          className="block max-h-full max-w-full cursor-zoom-in rounded-md object-contain shadow-sm ring-1 ring-border/50"
        />
      )}
    </div>
  );
}
