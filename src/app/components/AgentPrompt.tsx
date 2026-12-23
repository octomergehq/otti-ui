/**
 * The copyable prompts that hand setup to an agent, drawn as a composer: the
 * prompt is the message, the bar under it says where to paste it, and the
 * copy button sits where Send does. The workspace's prompt tops the
 * onboarding checklist; a new worker's tops "Add a worker or remote"
 * (AddWorker.tsx) wherever it shows: the worker menus, Settings → Workers and
 * the onboarding's Worker step.
 *
 * A click anywhere on the composer copies, unless it ends a selection of the
 * person's own. The bar then confirms, or, when the browser refuses the
 * clipboard, selects the prompt and says so, a while longer.
 *
 * Uses dynamic `PRODUCT_NAME` and `appOrigin()` so every installation and
 * environment names itself: no hard-coded brand names or URLs.
 */
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModelMakerMark } from "@/app/components/ModelMakerMark";
import { PRODUCT_NAME } from "@/app/product-name";
import { appOrigin } from "@/app/settings/machines/client-info";
import { cn } from "@/lib/utils";

/** A prompt for a coding agent: its sentence, then the address it points at. */
export type AgentPromptText = { lead: string; url: string };

/** The workspace-setup prompt pointing a coding harness at `/setup.md`. */
export function workspaceSetupPrompt(): AgentPromptText {
  return { lead: `Start my workspace on ${PRODUCT_NAME}:`, url: `${appOrigin()}/setup.md` };
}

/** The worker-setup prompt pointing a coding harness or chat agent at `/setup.md#add-a-worker`. */
export function workerSetupPrompt(): AgentPromptText {
  return { lead: `Add a new worker to my ${PRODUCT_NAME} workspace:`, url: `${appOrigin()}/setup.md#add-a-worker` };
}

/** A coding harness by name, with its maker's mark, inside a sentence. */
export function HarnessName({ maker, children }: { maker: "anthropic" | "openai"; children: ReactNode }) {
  return (
    <span className="whitespace-nowrap text-foreground">
      <ModelMakerMark maker={maker} className="mr-1 inline-block size-3.5 align-[-2px]" />
      {children}
    </span>
  );
}

/** Claude Code and Codex, as the composers name them. */
const HARNESSES = (
  <>
    <HarnessName maker="anthropic">Claude Code</HarnessName> or <HarnessName maker="openai">Codex</HarnessName>
  </>
);

/** Select an element's text, so that the person can copy it by hand. */
function selectContents(element: HTMLElement | null) {
  const selection = window.getSelection();
  if (!element || !selection) return;
  const range = document.createRange();
  range.selectNodeContents(element);
  selection.removeAllRanges();
  selection.addRange(range);
}

/**
 * The prompt as a message in a composer. `where` ends the bar's sentence,
 * after "Paste into" (or "Copied. Now paste it into"); `title` names the
 * copy button ("Copy worker setup prompt").
 */
export function AgentPromptComposer({ prompt, where, title, className }: { prompt: AgentPromptText; where: ReactNode; title: string; className?: string }) {
  const [state, setState] = useState<"idle" | "copied" | "failed">("idle");
  const resetRef = useRef<number | null>(null);
  const promptRef = useRef<HTMLSpanElement>(null);
  useEffect(
    () => () => {
      if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    },
    [],
  );

  const copy = async () => {
    let next: "copied" | "failed";
    try {
      await navigator.clipboard.writeText(`${prompt.lead} ${prompt.url}`);
      next = "copied";
    } catch {
      // Clipboard access needs a secure, focused document and may be denied: leave the prompt selected instead.
      next = "failed";
      selectContents(promptRef.current);
    }
    setState(next);
    if (resetRef.current !== null) window.clearTimeout(resetRef.current);
    resetRef.current = window.setTimeout(
      () => {
        setState("idle");
        resetRef.current = null;
      },
      next === "copied" ? 2000 : 6000,
    );
  };
  const copyFromBox = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target instanceof Element && event.target.closest("button")) return;
    if (String(window.getSelection() ?? "").trim()) return;
    void copy();
  };

  const label = state === "copied" ? title.replace(/^Copy\b/, "Copied") : title;
  return (
    <div
      onClick={copyFromBox}
      className={cn("min-w-0 cursor-pointer rounded-xl border border-border bg-background shadow-xs transition-colors hover:border-foreground/20", className)}
    >
      <p className="px-3.5 pt-2.5 text-sm leading-6 text-foreground">
        <span ref={promptRef}>
          {/* The address keeps to one line where it fits on one, rather than breaking at its hyphens, and breaks inside
              only where it doesn't. The caret is inside it, so it follows its last line. */}
          {prompt.lead}{" "}
          <span className="inline-block max-w-full align-top font-medium [overflow-wrap:anywhere]">
            {prompt.url}
            <span aria-hidden className="ml-0.5 inline-block h-[1.15em] w-[1.5px] translate-y-[0.2em] bg-cyan-600 dark:bg-cyan-400" />
          </span>
        </span>
      </p>
      <div className="flex min-w-0 items-center gap-2.5 pb-1.5 pl-3.5 pr-1.5 pt-1">
        <p aria-live="polite" className="min-w-0 text-xs font-medium leading-normal text-muted-foreground">
          {state === "failed" ? (
            <span className="text-amber-700 dark:text-amber-400">Couldn't copy it: the prompt is selected, press Ctrl+C or ⌘C.</span>
          ) : state === "copied" ? (
            <>
              <b className="font-semibold text-emerald-700 dark:text-emerald-400">Copied.</b> Now paste it into {where}
            </>
          ) : (
            <>Paste into {where}</>
          )}
        </p>
        <Button
          type="button"
          size="sm"
          title={label}
          aria-label={label}
          onClick={() => void copy()}
          className={cn(
            "ml-auto h-11 shrink-0 cursor-pointer rounded-md px-4 md:h-7 md:px-3",
            state === "copied" && "bg-emerald-600 text-white hover:bg-emerald-600 dark:bg-emerald-500 dark:hover:bg-emerald-500",
          )}
        >
          {state === "copied" ? <Check aria-hidden className="size-3.5" /> : <Copy aria-hidden className="size-3.5" />}
        </Button>
      </div>
    </div>
  );
}

/** The onboarding checklist's way out: one prompt that sets the whole workspace up. */
export function WorkspaceAgentPrompt({ className }: { className?: string }) {
  return <AgentPromptComposer className={className} prompt={workspaceSetupPrompt()} where={HARNESSES} title="Copy workspace setup prompt" />;
}

/**
 * "Set up with an agent" at the top of "Add a worker or remote": the new
 * worker's prompt for a coding harness like Claude Code or Codex, or any chat
 * in this app, then the line that leads to the commands below it.
 */
export function WorkerAgentPrompt() {
  return (
    <>
      <section aria-label="Set up with an agent" className="min-w-0 space-y-2">
        <h3 className="text-[13px] font-semibold leading-5 text-foreground">Set up with an agent</h3>
        <AgentPromptComposer
          prompt={workerSetupPrompt()}
          title="Copy worker setup prompt"
          where={
            <>
              <HarnessName maker="anthropic">Claude Code</HarnessName>, <HarnessName maker="openai">Codex</HarnessName> or any {PRODUCT_NAME} chat
            </>
          }
        />
      </section>
      <p className="flex min-w-0 items-center gap-3 text-xs text-muted-foreground">
        <span aria-hidden className="h-px flex-1 bg-border" />
        or run the commands yourself
        <span aria-hidden className="h-px flex-1 bg-border" />
      </p>
    </>
  );
}
