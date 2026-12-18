/**
 * The copyable prompts that hand setup to an agent: the workspace's,
 * which the onboarding's top banner offers, and a new worker's, which tops
 * "Add a worker or remote" (AddWorker.tsx) wherever it shows: the worker
 * menus, Settings → Workers and the onboarding's Worker step.
 *
 * Uses dynamic `PRODUCT_NAME` and `appOrigin()` so every installation and
 * environment names itself: no hard-coded brand names or URLs.
 */
import { Sparkles } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { PRODUCT_NAME } from "@/app/product-name";
import { appOrigin } from "@/app/settings/machines/client-info";
import { cn } from "@/lib/utils";

/** The workspace-setup prompt pointing a coding harness at `/setup.md`. */
export function workspaceSetupPrompt(): string {
  return `Start my workspace on ${PRODUCT_NAME}: ${appOrigin()}/setup.md`;
}

/** The worker-setup prompt pointing a coding harness or chat agent at `/setup.md#add-a-worker`. */
export function workerSetupPrompt(): string {
  return `Add a new worker to my ${PRODUCT_NAME} workspace: ${appOrigin()}/setup.md#add-a-worker`;
}

/**
 * The prompt for adding a worker with an agent (an external coding harness
 * like Claude Code or Codex, or any chat in this app), with its copy button.
 */
export function WorkerAgentPromptCard({ className }: { className?: string }) {
  const url = `${appOrigin()}/setup.md#add-a-worker`;
  return (
    <div className={cn("min-w-0 space-y-2 rounded-lg border border-cyan-600/25 bg-cyan-500/[0.06] p-3 dark:border-cyan-400/25 dark:bg-cyan-400/[0.06]", className)}>
      <div className="flex min-w-0 items-start gap-2 text-xs leading-relaxed text-muted-foreground">
        <Sparkles aria-hidden className="mt-0.5 size-3.5 shrink-0 text-cyan-700 dark:text-cyan-400" />
        <p className="min-w-0">
          <strong className="font-semibold text-foreground">Set up with an agent:</strong> paste into a coding harness like Claude Code or Codex, or into any{" "}
          {PRODUCT_NAME} chat
        </p>
      </div>
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-md border bg-background py-1 pl-2.5 pr-1">
        <code className="min-w-[min(100%,12rem)] flex-1 font-mono text-xs leading-relaxed text-foreground [overflow-wrap:anywhere]">
          Add a new worker to my {PRODUCT_NAME} workspace: <span className="font-medium text-cyan-700 dark:text-cyan-400">{url}</span>
        </code>
        <CopyButton
          text={workerSetupPrompt()}
          size="sm"
          label="Copy"
          copiedLabel="Copied"
          title="Copy worker setup prompt"
          copiedTitle="Copied worker setup prompt"
          className="ml-auto h-7 shrink-0 px-2.5 text-xs"
        />
      </div>
    </div>
  );
}
