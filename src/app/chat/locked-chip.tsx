/**
 * A choice a message can't change here, drawn as the composer draws its model and worker chips (model-selector.tsx,
 * worker-selector.tsx), with a lock where those have their chevron. A click says why (`note`). It shows the model and
 * worker a teammate's prompt access runs on, which the owner chose (shared-session-composer.tsx), and the worker a
 * queued message sent with otti keeps (message-editor.tsx).
 */
import type { ReactNode } from "react";
import { Lock } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** The class of the composer's model and worker chips, which these copy. */
const CHIP_CLASS =
  "inline-flex min-w-0 shrink cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground data-[state=open]:bg-muted/60 data-[state=open]:text-foreground";

export function LockedChip({ label, className, note, children }: { label: string; className?: string; note: ReactNode; children: ReactNode }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button type="button" aria-label={label} className={className ? `${CHIP_CLASS} ${className}` : CHIP_CLASS}>
          {children}
          <Lock aria-hidden className="h-3 w-3 shrink-0 opacity-50 @max-[400px]/composer:hidden" />
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" side="top" sideOffset={6} className="w-72 max-w-[calc(100vw-2rem)] p-3 text-xs leading-relaxed text-muted-foreground">
        {note}
      </PopoverContent>
    </Popover>
  );
}
