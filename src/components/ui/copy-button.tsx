import { useEffect, useRef, useState, type ComponentProps } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

interface CopyButtonProps extends Omit<ComponentProps<typeof Button>, "onClick" | "children"> {
  text: string;
  iconClassName?: string;
  copiedIconClassName?: string;
  copiedTitle?: string;
  resetAfterMs?: number;
  /** Text next to the icon. Without it the button shows only the icon. */
  label?: string;
  /** The label while the copy is confirmed; `copiedTitle` by default. */
  copiedLabel?: string;
}

const FAILED_TITLE = "Copy failed: the browser refused clipboard access";

export function CopyButton({
  text,
  title = "Copy",
  copiedTitle = "Copied",
  iconClassName,
  copiedIconClassName,
  resetAfterMs = 2000,
  label,
  copiedLabel = copiedTitle,
  disabled,
  ...buttonProps
}: CopyButtonProps) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const resetTimeoutRef = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (resetTimeoutRef.current !== null) {
        window.clearTimeout(resetTimeoutRef.current);
      }
    };
  }, []);

  const handleCopy = async () => {
    if (!text) {
      return;
    }

    let next: "copied" | "failed";
    try {
      await navigator.clipboard.writeText(text);
      next = "copied";
    } catch {
      // Clipboard access needs a secure, focused document and may be denied.
      next = "failed";
    }
    setState(next);

    if (resetTimeoutRef.current !== null) {
      window.clearTimeout(resetTimeoutRef.current);
    }

    resetTimeoutRef.current = window.setTimeout(() => {
      setState("idle");
      resetTimeoutRef.current = null;
    }, resetAfterMs);
  };

  const currentTitle = state === "copied" ? copiedTitle : state === "failed" ? FAILED_TITLE : title;
  return (
    <Button
      type="button"
      aria-label={currentTitle}
      title={currentTitle}
      disabled={disabled || !text}
      onClick={handleCopy}
      {...buttonProps}
    >
      {state === "copied" ? <Check className={cn("h-4 w-4 text-green-600", copiedIconClassName)} /> : <Copy className={cn("h-4 w-4", iconClassName)} />}
      {label ? (
        // Every label shares one grid cell, so the button keeps its width (and
        // its row its layout) while the label changes.
        <span className="grid justify-items-center">
          {([["idle", label], ["copied", copiedLabel], ["failed", "Copy failed"]] as const).map(([key, text]) => (
            <span key={key} className={cn("col-start-1 row-start-1", key !== state && "invisible")}>
              {text}
            </span>
          ))}
        </span>
      ) : null}
    </Button>
  );
}
