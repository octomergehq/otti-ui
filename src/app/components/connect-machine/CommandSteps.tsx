/**
 * The numbered steps of a connect dialog or panel (ConnectDialog.tsx): each
 * step a
 * circle joined to the next by a line, its title and what to run, each
 * command with a copy button. A step is `upcoming`, `active` (the next thing
 * to do) or `done`: a done step shows a green check and folds its command
 * away behind "Show command". Once everything is done, DoneSteps sums the
 * steps up in one line each.
 *
 * Commands wrap between words: a word never breaks unless it is longer than
 * a whole line, and only long ones (pinned package specs, a pairing token)
 * fill the line they start on. They are coloured by kind (command, options,
 * addresses, the values to fill in); the copy
 * button copies the command as given.
 */
import { useState, type ReactNode } from "react";
import { Check, ChevronDown, LoaderCircle } from "lucide-react";
import { CopyButton } from "@/components/ui/copy-button";
import { cn } from "@/lib/utils";

export type CommandStepState = "upcoming" | "active" | "done";

/** The steps, in order: CommandStep children. */
export function CommandSteps({ label, className, children }: { label: string; className?: string; children: ReactNode }) {
  return (
    <ol aria-label={label} className={cn("flex min-w-0 flex-col", className)}>
      {children}
    </ol>
  );
}

function StepMarker({ number, state }: { number: number; state: CommandStepState }) {
  if (state === "done")
    return (
      <span aria-hidden className="relative z-[1] grid size-6 place-items-center rounded-full border border-emerald-500 bg-emerald-500 text-white">
        <Check className="size-[13px]" strokeWidth={3} />
      </span>
    );
  return (
    <span
      aria-hidden
      className={cn(
        "relative z-[1] grid size-6 place-items-center rounded-full border bg-background text-xs font-semibold text-muted-foreground",
        state === "active" && "border-foreground text-foreground ring-[3px] ring-foreground/[0.08]",
      )}
    >
      {number}
    </span>
  );
}

/**
 * One step. `aside`: something at the end of its title row, whose look
 * `titleClassName` can change. A done step folds
 * its `children` away behind a toggle (`showLabel`, "Show command" by
 * default) unless `keepOpen`; the step keeps whether it is unfolded, unless
 * the caller does (`expanded` with `onExpandedChange`).
 */
export function CommandStep({
  number,
  state,
  title,
  aside,
  showLabel = "Show command",
  keepOpen = false,
  expanded: shown,
  onExpandedChange,
  className,
  titleClassName,
  children,
}: {
  number: number;
  state: CommandStepState;
  title: ReactNode;
  aside?: ReactNode;
  showLabel?: string;
  keepOpen?: boolean;
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  className?: string;
  titleClassName?: string;
  children?: ReactNode;
}) {
  const [own, setOwn] = useState(false);
  const expanded = shown ?? own;
  const folds = state === "done" && !keepOpen && !!children;
  return (
    <li
      className={cn(
        "relative grid min-w-0 grid-cols-[24px_minmax(0,1fr)] gap-x-3 pb-4 last:pb-0",
        // The line to the next step.
        "before:absolute before:bottom-1.5 before:left-[11.5px] before:top-[30px] before:w-px before:bg-border last:before:hidden",
        className,
      )}
    >
      <StepMarker number={number} state={state} />
      <div className="min-w-0">
        <div className={cn("flex min-h-6 min-w-0 items-center gap-2 text-sm font-medium leading-6", titleClassName, state === "done" && "text-muted-foreground")}>
          <span className="min-w-0">
            {title}
            <span className="sr-only">{state === "done" ? " (done)" : state === "active" ? " (next)" : ""}</span>
          </span>
          {folds ? (
            <button
              type="button"
              aria-expanded={expanded}
              onClick={() => (onExpandedChange ? onExpandedChange(!expanded) : setOwn(!expanded))}
              className="ml-auto inline-flex shrink-0 items-center gap-1 rounded-md px-1 text-xs font-medium text-muted-foreground hover:text-foreground"
            >
              {expanded ? "Hide" : showLabel}
              <ChevronDown aria-hidden className={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
            </button>
          ) : aside ? (
            <span className="ml-auto inline-flex shrink-0 items-center gap-1 text-xs font-medium text-muted-foreground">{aside}</span>
          ) : null}
        </div>
        {folds && !expanded ? null : children}
      </div>
    </li>
  );
}

/** A note under a step's command, such as what the command does. */
export function StepNote({ className, children }: { className?: string; children: ReactNode }) {
  return <p className={cn("mt-1.5 text-xs leading-normal text-muted-foreground", className)}>{children}</p>;
}

/** What a step waits for, with a slow spinner: "Waiting for you to run it…". */
export function StepWaiting({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="mt-2 flex min-w-0 items-center gap-[7px] text-xs text-muted-foreground">
      <LoaderCircle aria-hidden className="size-3.5 shrink-0 motion-safe:animate-[spin_2.5s_linear_infinite]" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}

/** Everything done, one line per step: **Installed** otti and otti-worker v0.0.196. */
export function DoneSteps({ label, items }: { label: string; items: ReadonlyArray<{ key: string; title: ReactNode; detail?: ReactNode }> }) {
  return (
    <ul aria-label={label} className="flex min-w-0 flex-col gap-1.5">
      {items.map((item) => (
        <li key={item.key} className="flex min-w-0 items-start gap-3">
          <span aria-hidden className="grid size-6 shrink-0 place-items-center rounded-full bg-emerald-500 text-white">
            <Check className="size-[13px]" strokeWidth={3} />
          </span>
          <p className="min-w-0 text-[12.5px] leading-6 text-muted-foreground [overflow-wrap:anywhere]">
            <b className="font-medium text-foreground">{item.title}</b>
            {item.detail ? <> {item.detail}</> : null}
          </p>
        </li>
      ))}
    </ul>
  );
}

type CommandTokenKind = "command" | "option" | "address" | "value";
/** Words longer than this fill the line they start on and break anywhere; shorter ones move to the next line whole. */
const LONG_WORD = 32;

/** A command's words by kind: the command itself (its words before the first
 * option), options, http(s) addresses, and values (packages, labels, tokens). */
export function commandTokens(command: string): Array<{ text: string; kind: CommandTokenKind }> {
  let leading = true;
  return command
    .split(/\s+/)
    .filter(Boolean)
    .map((text) => {
      if (text.startsWith("-")) {
        leading = false;
        return { text, kind: "option" as const };
      }
      if (leading) return { text, kind: "command" as const };
      return { text, kind: /^https?:\/\//.test(text) ? ("address" as const) : ("value" as const) };
    });
}

const TOKEN_CLASS: Record<CommandTokenKind, string> = {
  command: "font-semibold text-foreground",
  option: "text-muted-foreground",
  address: "text-emerald-700 dark:text-emerald-300",
  value: "text-sky-700 dark:text-sky-300",
};

/**
 * A command to run, with its copy button. `label` names it for the button
 * ("Copy install command"). Without a command yet (it is being made),
 * `placeholder` says why, with a spinner while `loading`.
 */
export function CommandBlock({
  command,
  label,
  placeholder,
  loading = false,
  className,
}: {
  command: string | null;
  label: string;
  placeholder?: ReactNode;
  loading?: boolean;
  className?: string;
}) {
  return (
    <div className={cn("mt-1.5 flex min-w-0 items-start gap-1 rounded-md border bg-muted/45 py-[3px] pl-3 pr-[3px]", className)}>
      {command ? (
        <>
          <code aria-label={command} className="min-w-0 flex-1 py-1 font-mono text-xs leading-5 [overflow-wrap:anywhere]">
            {commandTokens(command).map((token, index) => (
              <span key={index}>
                {index ? " " : null}
                <span
                  className={cn(
                    TOKEN_CLASS[token.kind],
                    // Short words never break inside (an inline block wraps only when it alone is wider than the line);
                    // long ones fill the line they start on.
                    token.text.length > LONG_WORD ? "break-all" : "inline-block max-w-full align-top",
                  )}
                >
                  {token.text}
                </span>
              </span>
            ))}
          </code>
          <CopyButton
            text={command}
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 text-muted-foreground hover:text-foreground md:size-[30px]"
            iconClassName="size-3.5"
            copiedIconClassName="size-3.5 text-emerald-600 dark:text-emerald-400"
            title={`Copy ${label}`}
            copiedTitle={`Copied ${label}`}
          />
        </>
      ) : (
        <p className="flex min-h-[30px] min-w-0 flex-1 items-center gap-2 py-1 text-xs text-muted-foreground">
          {loading ? <LoaderCircle aria-hidden className="size-3.5 shrink-0 animate-spin" /> : null}
          <span className="min-w-0">{placeholder}</span>
        </p>
      )}
    </div>
  );
}
