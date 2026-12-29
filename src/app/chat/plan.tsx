import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertTriangle, ListChecks, Loader2 } from "lucide-react";
import { Streamdown } from "@/components/ui/streamdown";

import { documentOverlayDialogClassName } from "./dialog-layouts";
import { planTaskPlainText } from "./plan-task-text";

export function SpecDocumentRenderer({ content }: { filename: string; content: string }) {
  return (
    <Streamdown mode="static" className="prose prose-sm dark:prose-invert max-w-none">
      {content}
    </Streamdown>
  );
}

/** A plan file's name for display: its title without its Markdown, else the last part of its path. */
export function planDisplayName(path: string, title?: string | null): string {
  return planTaskPlainText(title?.trim() ?? "") || path.split("/").at(-1) || "Plan";
}

/**
 * The plan the agent shows the user, as the workspace's synchronized
 * copy of its file: rendered Markdown, or why it can't be rendered.
 */
export function PlanViewerModal({
  open,
  onOpenChange,
  path,
  title,
  content,
  issues,
  isLoading = false,
  error,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  path: string;
  title?: string | null;
  content?: string;
  issues?: readonly string[];
  isLoading?: boolean;
  error?: string;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className={documentOverlayDialogClassName}>
        <DialogHeader className="border-b px-4 py-3 pr-14 md:px-6 md:py-4 md:pr-16">
          <DialogTitle className="flex min-w-0 items-center gap-2">
            <ListChecks className="h-4 w-4 shrink-0" />
            <span className="truncate">{planDisplayName(path, title)}</span>
          </DialogTitle>
          <DialogDescription className="truncate font-mono text-[11px]" title={path}>
            {path}
          </DialogDescription>
        </DialogHeader>
        <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3 md:px-6 md:py-4">
          {issues?.length ? (
            <div role="status" className="mb-3 rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-700 dark:text-amber-400">
              <p className="flex items-center gap-1.5 font-medium">
                <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                This file can't be shown as a plan
              </p>
              <ul className="mt-1 list-disc space-y-0.5 pl-5">
                {issues.map((issue) => (
                  <li key={issue}>{issue}</li>
                ))}
              </ul>
            </div>
          ) : null}
          {content ? (
            <Streamdown mode="static" className="prose prose-sm dark:prose-invert max-w-none">
              {content}
            </Streamdown>
          ) : isLoading ? (
            <div className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 className="h-4 w-4 animate-spin" />
              Loading plan…
            </div>
          ) : error ? (
            <p className="text-sm text-destructive italic">{error}</p>
          ) : (
            <p className="text-sm text-muted-foreground italic">The plan is not in the synchronized workspace yet.</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
