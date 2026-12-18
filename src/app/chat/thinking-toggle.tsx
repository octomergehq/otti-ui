/**
 * Thinking Toggle
 *
 * Toggle button for enabling/disabling extended thinking mode.
 * Per-message setting, not persisted to user settings.
 */

import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { Brain } from "lucide-react";

interface ThinkingToggleProps {
  enabled: boolean;
  onToggle: (enabled: boolean) => void;
  disabled?: boolean;
}

export function ThinkingToggle({ enabled, onToggle, disabled }: ThinkingToggleProps) {
  return (
    <TooltipProvider>
      <Tooltip delayDuration={300}>
        <TooltipTrigger asChild>
          <button
            type="button"
            disabled={disabled}
            onClick={() => onToggle(!enabled)}
            className={cn(
              "inline-flex items-center gap-1 px-2 py-1 rounded-md transition-colors cursor-pointer",
              "text-xs font-medium",
              enabled
                ? "text-primary bg-primary/10 hover:bg-primary/15"
                : "text-muted-foreground/60 hover:text-muted-foreground hover:bg-muted/50",
              disabled && "opacity-50 cursor-not-allowed"
            )}
          >
            <Brain className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Thinking</span>
          </button>
        </TooltipTrigger>
        <TooltipContent side="top" className="max-w-[200px]">
          <p className="text-xs">
            {enabled ? "Extended thinking enabled - Claude will show reasoning" : "Enable extended thinking for complex tasks"}
          </p>
        </TooltipContent>
      </Tooltip>
    </TooltipProvider>
  );
}
