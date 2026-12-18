import { useEffect, useState } from "react";
import { AlertCircle, FileImage, Loader2 } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";

type ImagePreviewStatus = "loading" | "ready" | "error";

interface ImagePreviewProps {
  src: string;
  alt: string;
  size: number | null;
  className?: string;
  imageClassName?: string;
  onRetry?: () => void;
  onImageClick?: () => void;
}

export function ImagePreview({ src, alt, size, className, imageClassName, onRetry, onImageClick }: ImagePreviewProps) {
  const [status, setStatus] = useState<ImagePreviewStatus>("loading");

  useEffect(() => {
    setStatus("loading");
  }, [src]);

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
    <div className={cn("relative flex items-center justify-center", className)}>
      {status === "loading" && (
        <div className="absolute inset-0 flex items-center justify-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="h-4 w-4 animate-spin" />
          Loading image...
        </div>
      )}
      <img
        src={src}
        alt={alt}
        onClick={onImageClick}
        className={cn(imageClassName, status === "loading" && "invisible")}
        onLoad={() => setStatus("ready")}
        onError={() => setStatus("error")}
      />
    </div>
  );
}
