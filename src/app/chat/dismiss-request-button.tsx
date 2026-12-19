/**
 * Dismiss for the agent's questions and environment requests. The button only
 * opens a menu of the two dismissals, each saying what it does under its
 * label, so nothing closes until the user picks one:
 * - "Dismiss quietly" closes the request without telling the agent: it isn't
 *   told, woken or started, and its model never reads the dismissal, so an
 *   outdated question goes away without costing a turn.
 * - "Dismiss and tell the agent" tells it: a waiting agent wakes, and one that
 *   ended its turn starts again, to go on without the answer.
 * Dismiss used to dismiss quietly itself, with the menu on a ▾ beside it: the
 * two read as one button that opens a menu, and on a phone a tap meant for the
 * menu dismissed the request.
 */
import { ChevronDown } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";

export type DismissMode = "quiet" | "tell";

export function DismissRequestButton({
  disabled,
  onDismiss,
  quietDescription,
  tellDescription,
  compact = false,
  className,
}: {
  disabled: boolean;
  onDismiss: (mode: DismissMode) => void;
  /** What "Dismiss quietly" does with what the form holds, under its label in the menu. */
  quietDescription: string;
  /** What "Dismiss and tell the agent" sends, under its label in the menu. */
  tellDescription: string;
  /** Beside the panel's other compact buttons (the foot of the agent's questions, questions-panel.tsx): the composer's
   * compact size (composer.tsx). */
  compact?: boolean;
  /** The button's own classes, after the size's: a larger target on a phone. */
  className?: string;
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size={compact ? "sm" : "default"}
          className={cn("cursor-pointer", compact && "h-7 gap-1 text-xs", className)}
          disabled={disabled}
        >
          Dismiss
          <ChevronDown className={cn("text-muted-foreground", compact ? "size-3.5" : "size-4")} aria-hidden="true" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-72">
        <DismissItem label="Dismiss quietly" description={quietDescription} onSelect={() => onDismiss("quiet")} />
        <DismissItem label="Dismiss and tell the agent" description={tellDescription} onSelect={() => onDismiss("tell")} />
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function DismissItem({ label, description, onSelect }: { label: string; description: string; onSelect: () => void }) {
  return (
    <DropdownMenuItem onSelect={onSelect} className="cursor-pointer">
      <div className="min-w-0 space-y-0.5">
        <p className="font-medium">{label}</p>
        <p className="text-xs text-muted-foreground">{description}</p>
      </div>
    </DropdownMenuItem>
  );
}
