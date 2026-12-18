/**
 * A plan's tasks as a list that stays readable at any size (the sidebar's Plan tab and the composer's plan banner). A
 * task is a line or two: one when done, two while open, its whole text (Markdown) a click away, in place. A long plan
 * (more than `LONG_PLAN_TASKS`) folds each run of done tasks into one line that unfolds in place, so what is left
 * leads without changing the plan's order, and it gets a filter over the tasks' IDs and text that shows each match
 * where it is in the task's text.
 */
import { TONE } from "@/app/sidebar/tones";
import { Streamdown } from "@/components/ui/streamdown";
import { cn } from "@/lib/utils";
import { CheckCheck, ChevronDown, Circle, CircleCheck, LoaderCircle, Search, X } from "lucide-react";
import { Fragment, memo, useCallback, useId, useMemo, useRef, useState, type MouseEvent, type ReactNode } from "react";
import type { Plan, PlanTask } from "../../../shared/plan-parser";
import { filterWords, highlightPattern, parseInline, planTaskPlainText, sliceInline, snippetStart, taskMatches, type InlineNode } from "./plan-task-text";

/** A plan of more tasks than this folds its runs of done tasks and gets a filter: three plans in four have at most 12. */
export const LONG_PLAN_TASKS = 12;
/** The fewest done tasks in a row that fold into one line; fewer stay as they are. */
const MIN_FOLDED_RUN = 3;
/** The characters a clamped row renders: more than its two lines hold in the widest sidebar (about 1,800 px on a 2,560 px
 * screen); a longer text ends in an ellipsis there too. */
const ROW_CHARACTERS = 640;
/** The task IDs a folded run names before "and N more". */
const RUN_PREVIEW_IDS = 3;

export const isLongPlan = (plan: Plan) => plan.tasks.length > LONG_PLAN_TASKS;

/** A plan's tasks with the filter a long plan has. */
export type PlanTasks = ReturnType<typeof usePlanTasks>;

export function usePlanTasks(plan: Plan) {
  const long = isLongPlan(plan);
  const [filter, setFilter] = useState("");
  const words = useMemo(() => (long ? filterWords(filter) : []), [filter, long]);
  const filtering = words.length > 0;
  // Read only while filtering: a long plan's text is large (a release log's is a quarter of a megabyte).
  const plain = useMemo(() => (filtering ? new Map(plan.tasks.map((task) => [task.id, planTaskPlainText(task.description)])) : null), [plan, filtering]);
  const matches = useMemo(() => (plain ? plan.tasks.filter((task) => taskMatches(words, task.id, plain.get(task.id) ?? "")) : null), [plan, plain, words]);
  return { plan, long, filter, setFilter, words, plain, matches };
}

/** A long plan's filter: the tasks whose ID or text holds every word, and how many there are. Escape clears it. */
export function PlanTaskFilter({ tasks, className }: { tasks: PlanTasks; className?: string }) {
  const input = useRef<HTMLInputElement>(null);
  const { filter, setFilter, matches, plan } = tasks;
  return (
    <div
      className={cn(
        "flex h-7 min-w-0 items-center gap-1.5 rounded-md border border-input bg-transparent pr-1 pl-2 text-xs transition-[color,box-shadow] focus-within:border-ring focus-within:ring-[3px] focus-within:ring-ring/50 dark:bg-input/30",
        className,
      )}
    >
      <Search aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
      <input
        ref={input}
        type="text"
        value={filter}
        onChange={(event) => setFilter(event.target.value)}
        onKeyDown={(event) => {
          if (event.key !== "Escape" || !filter) return;
          event.preventDefault();
          event.stopPropagation();
          setFilter("");
        }}
        placeholder={`Filter ${plan.tasks.length} tasks`}
        aria-label="Filter the tasks"
        spellCheck={false}
        autoComplete="off"
        className="h-full min-w-0 flex-1 bg-transparent outline-none placeholder:text-muted-foreground"
      />
      {matches ? (
        <>
          <span role="status" className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
            {matches.length} of {plan.tasks.length}
          </span>
          <button
            type="button"
            aria-label="Clear the filter"
            title="Clear the filter (Esc)"
            onClick={() => {
              setFilter("");
              input.current?.focus();
            }}
            className="grid size-5 shrink-0 cursor-pointer place-items-center rounded-[5px] text-muted-foreground hover:bg-muted hover:text-foreground"
          >
            <X aria-hidden="true" className="size-3.5" />
          </button>
        </>
      ) : null}
    </div>
  );
}

type Entry = { kind: "task"; task: PlanTask } | { kind: "run"; key: string; tasks: PlanTask[] };

/** The plan's tasks in order; a long plan's runs of done tasks as one entry each. */
function planEntries(plan: Plan, fold: boolean): Entry[] {
  if (!fold) return plan.tasks.map((task) => ({ kind: "task", task }));
  const entries: Entry[] = [];
  let run: PlanTask[] = [];
  const close = () => {
    if (run.length >= MIN_FOLDED_RUN) entries.push({ kind: "run", key: run[0]!.id, tasks: run });
    else entries.push(...run.map((task) => ({ kind: "task" as const, task })));
    run = [];
  };
  for (const task of plan.tasks) {
    if (task.checked) {
      run.push(task);
      continue;
    }
    close();
    entries.push({ kind: "task", task });
  }
  close();
  return entries;
}

const toggled = (set: ReadonlySet<string>, key: string) => {
  const next = new Set(set);
  if (!next.delete(key)) next.add(key);
  return next;
};

/**
 * The tasks: every one of a short plan; a long plan's open tasks with its runs of done tasks folded between them; while
 * a filter is set, the tasks that match, each with its ID and from where its first match is. The current task (the
 * first not done) is live work while the agent works, else next. It pads itself (`px-2`): the line that joins its tasks
 * runs through their icons.
 */
export function PlanTaskList({ tasks, agentRunning, className }: { tasks: PlanTasks; agentRunning: boolean; className?: string }) {
  const { plan, long, words, plain, matches } = tasks;
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => new Set());
  const [unfolded, setUnfolded] = useState<ReadonlySet<string>>(() => new Set());
  const toggleTask = useCallback((id: string) => setExpanded((current) => toggled(current, id)), []);
  const entries = useMemo(() => planEntries(plan, long), [plan, long]);
  const highlight = useMemo(() => highlightPattern(words), [words]);

  if (matches) {
    if (!matches.length)
      return (
        <p role="status" className={cn("px-4 py-3 text-xs text-muted-foreground", className)}>
          No task matches “{tasks.filter.trim()}”.
        </p>
      );
    return (
      <ol aria-label="Tasks that match the filter" className={cn("flex flex-col gap-px px-2", className)}>
        {matches.map((task) => (
          <TaskRow
            key={task.id}
            task={task}
            current={task === plan.current}
            agentRunning={agentRunning}
            expanded={expanded.has(task.id)}
            onToggle={toggleTask}
            lines={2}
            highlight={highlight}
            from={snippetStart(plain?.get(task.id) ?? "", words)}
          />
        ))}
      </ol>
    );
  }

  // A long plan's done tasks keep one line, so that a run unfolds compactly; any other task two.
  const row = (task: PlanTask) => (
    <TaskRow
      key={task.id}
      task={task}
      current={task === plan.current}
      agentRunning={agentRunning}
      expanded={expanded.has(task.id)}
      onToggle={toggleTask}
      lines={long && task.checked ? 1 : 2}
    />
  );
  return (
    <ol
      aria-label="Tasks"
      className={cn(
        // The line that joins the tasks, from the first icon to the last; each icon masks it.
        "relative flex flex-col gap-px px-2 before:absolute before:top-3.5 before:bottom-4 before:left-[22.5px] before:border-l before:border-border",
        className,
      )}
    >
      {entries.map((entry) => {
        if (entry.kind === "task") return row(entry.task);
        const open = unfolded.has(entry.key);
        return (
          <FoldedRun key={`run:${entry.key}`} tasks={entry.tasks} open={open} onToggle={() => setUnfolded((current) => toggled(current, entry.key))}>
            {open ? entry.tasks.map(row) : null}
          </FoldedRun>
        );
      })}
    </ol>
  );
}

/** The background of a hovered row, opaque: a sticky header covers the rows that scroll under it. */
const HOVERED_OPAQUE = "hover:bg-[color-mix(in_srgb,var(--muted)_60%,var(--background))]";

/**
 * A run of done tasks folded into one line: how many, and the first of their IDs. A click unfolds them in place, under
 * the line, which then stays at the top while they scroll, so that it folds them again from anywhere in the run.
 */
function FoldedRun({ tasks, open, onToggle, children }: { tasks: PlanTask[]; open: boolean; onToggle: () => void; children: ReactNode }) {
  const preview = tasks.slice(0, RUN_PREVIEW_IDS).map((task) => task.id);
  const more = tasks.length - preview.length;
  return (
    <li className="group/run-item relative">
      <button
        type="button"
        aria-expanded={open}
        onClick={onToggle}
        title={open ? `Fold these ${tasks.length} done tasks` : `Show ${tasks.length} done tasks`}
        className={cn(
          "group/run grid w-full cursor-pointer grid-cols-[16px_minmax(0,1fr)_auto] items-center gap-2 rounded-[7px] py-[5px] pr-2 pl-[7px] text-left text-xs leading-[17px] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset",
          open
            ? // Sticky, it draws its own piece of the line that joins the tasks (the list's runs behind it).
              cn(
                "sticky top-0 z-[2] bg-background before:absolute before:inset-y-0 before:left-[14.5px] before:border-l before:border-border group-first/run-item:before:top-3.5",
                HOVERED_OPAQUE,
              )
            : "hover:bg-muted/60",
        )}
      >
        <IconMask tint="group-hover/run:bg-muted/60">
          <CheckCheck className="relative size-3.5 text-green-500" />
        </IconMask>
        <span className="flex min-w-0 items-baseline gap-2">
          <span className="shrink-0 font-medium text-muted-foreground tabular-nums group-hover/run:text-foreground">{tasks.length} done</span>
          <span className="min-w-0 truncate text-[11px] text-muted-foreground/80">
            {preview.map((id, index) => (
              <Fragment key={id}>
                {index ? ", " : null}
                <span className="font-mono text-[10.5px]">{id}</span>
              </Fragment>
            ))}
            {more > 0 ? ` and ${more} more` : null}
          </span>
        </span>
        <ChevronDown aria-hidden="true" className={cn("size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover/run:text-foreground", !open && "-rotate-90")} />
      </button>
      {open ? (
        <ol aria-label={`${tasks.length} done tasks`} className="mt-px flex flex-col gap-px">
          {children}
        </ol>
      ) : null}
    </li>
  );
}

/** Masks the line that joins the tasks behind an icon, in its row's own colour (`tint`, over the page's background). */
function IconMask({ tint, children }: { tint?: string; children: ReactNode }) {
  return (
    <span aria-hidden="true" className="relative z-[1] grid h-[17px] w-4 place-items-center overflow-hidden rounded-full bg-background">
      {tint ? <span className={cn("absolute inset-0", tint)} /> : null}
      {children}
    </span>
  );
}

const TaskRow = memo(function TaskRow({
  task,
  current,
  agentRunning,
  expanded,
  onToggle,
  lines,
  highlight = null,
  from = 0,
}: {
  task: PlanTask;
  current: boolean;
  agentRunning: boolean;
  expanded: boolean;
  onToggle: (id: string) => void;
  /** The lines its text keeps while it is closed. */
  lines: 1 | 2;
  /** The filter's words, marked in its ID and its text; a filter's match also shows its ID and isn't struck through. */
  highlight?: RegExp | null;
  /** Where its text starts while it is closed: at a filter's first match. */
  from?: number;
}) {
  const id = useId();
  const rowRef = useRef<HTMLLIElement>(null);
  const live = current && agentRunning;
  const nodes = useMemo(() => (expanded ? null : sliceInline(parseInline(task.description), from, ROW_CHARACTERS)), [expanded, task.description, from]);
  const tint = current ? "bg-primary/[0.07] dark:bg-primary/[0.14]" : expanded ? "bg-muted/45" : "group-hover/task:bg-muted/60";
  const collapse = () => {
    onToggle(task.id);
    // A long task's end may be far below its start: keep its row in view as it closes.
    requestAnimationFrame(() => rowRef.current?.scrollIntoView({ block: "nearest" }));
  };
  // A click on a closed row opens it; not one that ends a selection of its text.
  const openOnClick = (event: MouseEvent) => {
    if (expanded || (event.target as Element).closest("a, button")) return;
    const selection = window.getSelection();
    if (selection && !selection.isCollapsed && rowRef.current?.contains(selection.anchorNode)) return;
    onToggle(task.id);
  };
  return (
    <li
      ref={rowRef}
      aria-current={current ? "step" : undefined}
      className={cn(
        "group/task relative rounded-[7px] text-[12.5px] leading-[17px]",
        current ? "bg-primary/[0.07] font-medium text-foreground dark:bg-primary/[0.14]" : expanded ? "bg-muted/45" : "hover:bg-muted/60",
        task.checked && !current ? "text-muted-foreground" : !current && TONE.t2,
        !expanded && "cursor-pointer",
      )}
      onClick={openOnClick}
    >
      <div className="grid grid-cols-[16px_minmax(0,1fr)_auto] items-start gap-2 py-[5px] pr-1 pl-[7px]">
        <IconMask tint={tint}>
          {task.checked ? (
            <CircleCheck className="relative size-3.5 text-green-500" />
          ) : live ? (
            <LoaderCircle className={cn("relative size-3.5 animate-spin", TONE.live)} />
          ) : (
            <Circle className={cn("relative size-3.5", current ? "text-primary" : "text-muted-foreground/50")} />
          )}
        </IconMask>
        <div id={`${id}-text`} className="min-w-0 [overflow-wrap:anywhere]">
          {task.checked ? <span className="sr-only">Done: </span> : null}
          {nodes ? (
            <span className={cn(lines === 1 ? "line-clamp-1" : "line-clamp-2", task.checked && !highlight && "line-through decoration-muted-foreground/55")}>
              {highlight ? <span className="mr-1.5 font-mono text-[11px] font-normal text-muted-foreground">{marked(task.id, highlight)}</span> : null}
              <Inline nodes={nodes} highlight={highlight} />
            </span>
          ) : (
            <TaskMarkdown task={task} onCollapse={collapse} />
          )}
        </div>
        <span className="flex items-center gap-0.5">
          {current ? (
            <span className={cn("px-1 pt-px text-[10.5px] font-medium whitespace-nowrap", live ? TONE.liveText : "text-muted-foreground")}>{live ? "now" : "next"}</span>
          ) : null}
          <button
            type="button"
            aria-expanded={expanded}
            aria-controls={`${id}-text`}
            aria-label={expanded ? "Show less of the task" : "Show the whole task"}
            title={expanded ? "Show less" : "Show the whole task"}
            onClick={(event) => {
              event.stopPropagation();
              if (expanded) collapse();
              else onToggle(task.id);
            }}
            className={cn(
              "grid size-[17px] shrink-0 cursor-pointer place-items-center rounded-[4px] text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:opacity-100 focus-visible:ring-2 focus-visible:ring-ring",
              expanded ? "opacity-100" : "opacity-0 group-hover/task:opacity-100",
            )}
          >
            <ChevronDown aria-hidden="true" className={cn("size-3.5 transition-transform", expanded && "rotate-180")} />
          </button>
        </span>
      </div>
    </li>
  );
});

/** An open task: its whole text as Markdown (its links work), then its ID, its line in the file and Show less. */
function TaskMarkdown({ task, onCollapse }: { task: PlanTask; onCollapse: () => void }) {
  return (
    <div className={cn("cursor-auto font-normal select-text", task.checked ? TONE.t2 : "text-foreground")}>
      <Streamdown
        mode="static"
        className="text-[12.5px] leading-[18px] [&_[data-streamdown=inline-code]]:rounded-[4px] [&_[data-streamdown=inline-code]]:px-1 [&_[data-streamdown=inline-code]]:py-px [&_[data-streamdown=inline-code]]:text-[11.5px] [&_p]:my-0 [&_p+p]:mt-2"
      >
        {task.description}
      </Streamdown>
      <p className="mt-1.5 mb-0.5 flex min-w-0 flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">
        <span className="font-mono select-all">{task.id}</span>
        <span aria-hidden="true">·</span>
        <span>line {task.line}</span>
        <span aria-hidden="true">·</span>
        <button type="button" onClick={onCollapse} className="cursor-pointer font-medium text-muted-foreground underline-offset-2 hover:text-foreground hover:underline">
          Show less
        </button>
      </p>
    </div>
  );
}

function Inline({ nodes, highlight }: { nodes: readonly InlineNode[]; highlight: RegExp | null }): ReactNode {
  return nodes.map((node, index) => {
    switch (node.kind) {
      case "text":
        return <Fragment key={index}>{marked(node.text, highlight)}</Fragment>;
      case "code":
        return (
          <code key={index} className="rounded-[4px] bg-muted px-1 py-px font-mono text-[0.9em]">
            {marked(node.text, highlight)}
          </code>
        );
      case "strong":
        return (
          <strong key={index} className="font-semibold">
            <Inline nodes={node.children} highlight={highlight} />
          </strong>
        );
      case "em":
        return (
          <em key={index}>
            <Inline nodes={node.children} highlight={highlight} />
          </em>
        );
      case "del":
        return (
          <del key={index}>
            <Inline nodes={node.children} highlight={highlight} />
          </del>
        );
    }
  });
}

/** The text with the filter's words marked. */
function marked(text: string, pattern: RegExp | null): ReactNode {
  if (!pattern) return text;
  // Split with a capturing pattern: every odd part is a match.
  return text.split(pattern).map((part, index) =>
    index % 2 ? (
      <mark key={index} className="rounded-[3px] bg-amber-200/80 text-inherit dark:bg-amber-400/25">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
