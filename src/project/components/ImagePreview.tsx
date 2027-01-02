import { useState } from "react";
import { AlertCircle, FileImage, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { ImageViewerStage } from "@/app/chat/image-viewer-stage";
import type { ImageMemory } from "@/app/chat/image-zoom";

interface ImagePreviewProps {
  src: string;
  alt: string;
  size: number | null;
  /** Keeps where the reader is in the image, for when it is shown again. */
  memory?: ImageMemory;
  className?: string;
  onRetry?: () => void;
}

/** An image file on a stage of its own, which zooms it, or why it doesn't show. */
export function ImagePreview({ src, alt, size, memory, className, onRetry }: ImagePreviewProps) {
  const [settled, setSettled] = useState<{ src: string; status: "ready" | "error" } | null>(null);
  const status = settled?.src === src ? settled.status : "loading";

  if (size === 0) {
    return (
      <div className={cn("flex items-center justify-center px-6 text-center text-sm text-muted-foreground", className)}>
        <div className="flex max-w-sm flex-col items-center gap-2">
          <FileImage className="h-6 w-6 text-muted-foreground" />
          <div>
            <p className="font-medium text-foreground">Empty image file</p>
            <p className="mt-1 text-xs text-muted-foreground">There is no image data to render.</p>
          </div>
        </div>
      </div>
    );
  }

  if (status === "error") {
    return (
      <div role="alert" className={cn("flex items-center justify-center px-6 text-center text-sm text-destructive", className)}>
        <div className="flex max-w-sm flex-col items-center gap-2">
          <AlertCircle className="h-6 w-6" />
          <div>
            <p className="font-medium">Image preview failed</p>
            <p className="mt-1 text-xs text-destructive/80">The image could not be loaded or decoded by the browser.</p>
            {onRetry && <Button type="button" variant="outline" size="sm" className="mt-3" onClick={onRetry}>Retry preview</Button>}
          </div>
        </div>
      </div>
    );
  }

  return (
    <ImageViewerStage src={src} alt={alt} memory={memory} className={className} onLoad={() => setSettled({ src, status: "ready" })} onError={() => setSettled({ src, status: "error" })}>
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading image...
        </div>
      )}
    </ImageViewerStage>
  );
}
