/**
 * The session table's filter (shared/session-table.ts): its conditions as chips in one row, "A or C or D", each
 * opening its editor, the way they combine as a switch after them (`and` | `or`), and Filter, which adds one.
 *
 * A chip says its condition in words ("Status is Running or Asking", "Tag is not bug", "Active in the last 7 days").
 * Its editor chooses the condition's values, turns it around (is, is not) and removes it; it is a popover, a sheet on
 * a phone. Filter lists the fields; choosing one adds its chip and shows its editor in the same popover, and a chip
 * left without values when it closes goes away. The word between two chips switches the combination too.
 */
import { useId, useMemo, useState, type ReactNode } from "react";
import {
  Archive,
  ArrowLeft,
  Bot,
  CalendarPlus,
  Check,
  Circle,
  CircleCheck,
  CircleDot,
  CircleStop,
  Clock,
  FilePen,
  FolderGit2,
  GitBranch,
  ListFilter,
  ListTree,
  LoaderCircle,
  MessageCircleQuestion,
  Tag,
  Trash2,
  Watch,
  X,
  type LucideIcon,
} from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useProjects } from "@/app/branch/use-branch-data";
import { ChatTagDot, useChatTags } from "@/app/components/chat-tags";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { useKeyboardFocusBack } from "@/app/sidebar/menu";
import { projectLabels } from "@/app/sidebar/project-names";
import { TONE } from "@/app/sidebar/tones";
import { SESSION_TABLE_MAX_CONDITIONS, SESSION_TABLE_PERIODS, SESSION_TABLE_STATUSES, WORKSPACE_PROJECT, type SessionTableField, type SessionTableJoin, type SessionTablePeriod, type SessionTableStatus } from "../../../shared/session-table";
import { chipCondition, emptyChip, type ChipCondition } from "./table-state";
import type { SessionTableResponse } from "./table-data";

type Counts = SessionTableResponse["counts"];

export const FIELD: Record<SessionTableField, { label: string; icon: LucideIcon }> = {
  status: { label: "Status", icon: CircleDot },
  unseen: { label: "Unseen", icon: Circle },
  draft: { label: "Draft", icon: FilePen },
  archived: { label: "Archived", icon: Archive },
  tag: { label: "Tag", icon: Tag },
  project: { label: "Project", icon: FolderGit2 },
  branch: { label: "Branch", icon: GitBranch },
  parent: { label: "Sub-agent of", icon: Bot },
  family: { label: "Session and sub-agents", icon: ListTree },
  active: { label: "Last active", icon: Clock },
  created: { label: "Created", icon: CalendarPlus },
};

export const STATUS: Record<SessionTableStatus, { label: string; icon: ReactNode; hint: string }> = {
  asking: { label: "Asking", icon: <MessageCircleQuestion className={TONE.ask} />, hint: "waits for your answer" },
  running: { label: "Running", icon: <LoaderCircle className={TONE.live} />, hint: "at work, starting or stopping" },
  waiting: { label: "Waiting", icon: <Watch className={TONE.warn} />, hint: "for a timer, its sub-agents or the model" },
  stopped: { label: "Stopped", icon: <CircleStop className={TONE.dim} />, hint: "stopped before finishing" },
  done: { label: "Done", icon: <CircleCheck className={TONE.ok} />, hint: "finished its task" },
  idle: { label: "Idle", icon: <Circle className={TONE.dim} />, hint: "none of these, such as a chat that never ran" },
};

const PERIOD: Record<SessionTablePeriod, string> = { "1h": "the last hour", "1d": "the last 24 hours", "7d": "the last 7 days", "30d": "the last 30 days", "90d": "the last 90 days" };

/** What the editors read: the scope's counts, project names, the names of the sessions chips name. */
export type FilterContext = { counts: Counts | undefined; names: Readonly<Record<string, string>>; projectLabel: (projectId: string | null) => string };

const listWords = (values: readonly string[], joiner: string) =>
  values.length <= 2 ? values.join(` ${joiner} `) : `${values.slice(0, -1).join(", ")} ${joiner} ${values.at(-1)}`;

/** A chip's condition in words: a lead ("Status is") and what it names ("Running or Asking"). */
export function chipWords(chip: ChipCondition, context: Pick<FilterContext, "names" | "projectLabel">): { lead: string; values: string } {
  const not = !!chip.not;
  switch (chip.field) {
    case "status":
      return { lead: not ? "Status is not" : "Status is", values: listWords(chip.values.map((status) => STATUS[status].label), "or") };
    case "unseen":
      return { lead: "", values: not ? "Seen" : "Unseen" };
    case "draft":
      return { lead: "", values: not ? "No draft of yours" : "Has your draft" };
    case "archived":
      return { lead: "", values: not ? "Not archived" : "Archived" };
    case "tag":
      return { lead: not ? "Tag is not" : "Tag is", values: listWords(chip.values, "or") };
    case "project":
      return { lead: not ? "Project is not" : "Project is", values: listWords(chip.values.map((id) => (id === WORKSPACE_PROJECT ? "Chats" : context.projectLabel(id))), "or") };
    case "branch":
      return { lead: not ? "Branch doesn't contain" : "Branch contains", values: listWords(chip.values.map((value) => `“${value}”`), "or") };
    case "parent":
      return { lead: not ? "Not a sub-agent of" : "Sub-agent of", values: listWords(chip.values.map((id) => context.names[id] ?? "a session"), "or") };
    case "family":
      return {
        lead: not ? "Except" : "",
        values: `${listWords(chip.values.map((id) => context.names[id] ?? "a session"), "or")} and ${chip.values.length === 1 ? "its" : "their"} sub-agents`,
      };
    case "active":
      return { lead: not ? "Not active in" : "Active in", values: chip.within ? PERIOD[chip.within] : "" };
    case "created":
      return { lead: not ? "Created before" : "Created in", values: chip.within ? PERIOD[chip.within] : "" };
  }
}

/** A popover on a wide screen, a sheet on a phone. */
function FilterPopover({ open, onOpenChange, trigger, title, children }: { open: boolean; onOpenChange: (open: boolean) => void; trigger: ReactNode; title: string; children: ReactNode }) {
  const phone = useSidebarLayout() === "phone";
  // The ring on the trigger is the keyboard's: a pointer's close doesn't give the trigger the focus back.
  const focusBack = useKeyboardFocusBack();
  if (phone)
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent>
          <DrawerTitle className="sr-only">{title}</DrawerTitle>
          <DrawerDescription className="sr-only">{title}</DrawerDescription>
          <div className="max-h-[70dvh] overflow-y-auto px-2 pt-1 pb-[max(1rem,env(safe-area-inset-bottom))]">{children}</div>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) focusBack.opened();
        onOpenChange(next);
      }}
    >
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent align="start" collisionPadding={8} className="w-72 max-w-[calc(100vw-1rem)] p-0" aria-label={title} {...focusBack.content} onCloseAutoFocus={focusBack.onCloseAutoFocus}>
        {children}
      </PopoverContent>
    </Popover>
  );
}

const OPTION = "flex w-full cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs text-foreground hover:bg-muted focus-visible:bg-muted focus-visible:outline-none max-md:min-h-10 max-md:text-sm [&_svg]:size-3.5 [&_svg]:shrink-0";

/** One of several choices, any of which may be on. */
function CheckOption({ checked, onToggle, icon, label, hint, count }: { checked: boolean; onToggle: () => void; icon?: ReactNode; label: ReactNode; hint?: string; count?: number }) {
  return (
    <button type="button" role="checkbox" aria-checked={checked} onClick={onToggle} title={hint} className={OPTION}>
      <span aria-hidden="true" className={cn("flex size-3.5 shrink-0 items-center justify-center rounded-[3px] border", checked ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground/50")}>
        {checked ? <Check className="!size-3" /> : null}
      </span>
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {count !== undefined ? <span className={cn("tabular-nums", count ? "text-slate-600 dark:text-slate-300" : "text-muted-foreground")}>{count}</span> : null}
    </button>
  );
}

/** One of several choices, one of which is on. */
function RadioOption({ checked, onSelect, label }: { checked: boolean; onSelect: () => void; label: ReactNode }) {
  return (
    <button type="button" role="radio" aria-checked={checked} onClick={onSelect} className={OPTION}>
      <span aria-hidden="true" className={cn("flex size-3.5 shrink-0 items-center justify-center rounded-full border", checked ? "border-primary" : "border-muted-foreground/50")}>
        {checked ? <span className="size-1.5 rounded-full bg-primary" /> : null}
      </span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
    </button>
  );
}

/** Two words for a condition and its opposite (is, is not), one of which is on. */
function NotToggle({ not, onChange, words }: { not: boolean; onChange: (not: boolean) => void; words: readonly [string, string] }) {
  return (
    <div role="radiogroup" aria-label="Match" className="inline-flex h-6 shrink-0 overflow-hidden rounded-md border border-border text-[11px] max-md:h-8 max-md:text-xs">
      {words.map((word, index) => {
        const on = (index === 1) === not;
        return (
          <button
            key={word}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(index === 1)}
            className={cn(
              "cursor-pointer px-2 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [&+button]:border-l [&+button]:border-border",
              on ? "bg-muted font-medium text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {word}
          </button>
        );
      })}
    </div>
  );
}

const NOT_WORDS: Record<SessionTableField, readonly [string, string]> = {
  status: ["is", "is not"],
  unseen: ["Unseen", "Seen"],
  draft: ["Has your draft", "No draft"],
  archived: ["Archived", "Live"],
  tag: ["is", "is not"],
  project: ["is", "is not"],
  branch: ["contains", "doesn't contain"],
  parent: ["is", "is not"],
  family: ["is", "is not"],
  active: ["in", "not in"],
  created: ["in", "before"],
};

/** A field filter for long lists (tags, projects): what is typed narrows the choices. */
function useNarrowing<T>(items: readonly T[], text: (item: T) => string) {
  const [query, setQuery] = useState("");
  const shown = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return needle ? items.filter((item) => text(item).toLowerCase().includes(needle)) : items;
  }, [items, query, text]);
  const field =
    items.length > 7 ? (
      <input
        type="search"
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Find…"
        aria-label="Find a choice"
        autoComplete="off"
        spellCheck={false}
        className="mb-1 h-7 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-xs dark:bg-input/30"
      />
    ) : null;
  return { shown, field };
}

const toggled = <T,>(list: readonly T[], item: T) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);

function TagChoices({ values, onChange }: { values: readonly string[]; onChange: (values: string[]) => void }) {
  const tags = useChatTags();
  const { shown, field } = useNarrowing(tags.tags, (tag) => tag.name);
  if (!tags.tags.length) return <p className="px-2 py-1.5 text-xs text-muted-foreground">No tags yet. Tag sessions from their menu, or select them and choose Tags….</p>;
  return (
    <>
      {field}
      {shown.map((tag) => (
        <CheckOption key={tag.id} checked={values.includes(tag.name)} onToggle={() => onChange(toggled(values, tag.name))} icon={<ChatTagDot color={tag.color} />} label={tag.name} count={tag.chatCount} />
      ))}
    </>
  );
}

function ProjectChoices({ values, onChange, label }: { values: readonly string[]; onChange: (values: string[]) => void; label: (projectId: string | null) => string }) {
  const projects = useProjects();
  const choices = useMemo(
    () => [
      ...projects
        .filter((project) => project.archive?.status !== "archived")
        .map((project) => ({ id: project.id, name: label(project.id) }))
        .sort((left, right) => left.name.localeCompare(right.name, undefined, { numeric: true, sensitivity: "base" })),
      { id: WORKSPACE_PROJECT, name: "Chats" },
    ],
    [projects, label],
  );
  const { shown, field } = useNarrowing(choices, (choice) => choice.name);
  return (
    <>
      {field}
      {shown.map((choice) => (
        <CheckOption
          key={choice.id}
          checked={values.includes(choice.id)}
          onToggle={() => onChange(toggled(values, choice.id))}
          icon={<FolderGit2 className="text-muted-foreground" />}
          label={choice.id === WORKSPACE_PROJECT ? <span className="text-muted-foreground">Chats</span> : choice.name}
        />
      ))}
    </>
  );
}

function TextChoices({ values, onChange, placeholder }: { values: readonly string[]; onChange: (values: string[]) => void; placeholder: string }) {
  const [text, setText] = useState("");
  const add = () => {
    const value = text.trim();
    if (value && !values.includes(value)) onChange([...values, value]);
    setText("");
  };
  return (
    <div className="space-y-1.5 px-2 py-1">
      <form
        className="flex gap-1.5"
        onSubmit={(event) => {
          event.preventDefault();
          add();
        }}
      >
        <input
          type="text"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={placeholder}
          aria-label={placeholder}
          maxLength={200}
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          // The editor opens to type at once.
          autoFocus
          className="h-7 min-w-0 flex-1 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 md:text-xs dark:bg-input/30"
        />
        <button type="submit" disabled={!text.trim()} className="h-7 shrink-0 cursor-pointer rounded-md border border-border px-2 text-xs hover:bg-muted disabled:cursor-default disabled:opacity-50">
          Add
        </button>
      </form>
      {values.length ? (
        <ul className="flex flex-wrap gap-1">
          {values.map((value) => (
            <li key={value} className="inline-flex h-6 max-w-full items-center gap-1 rounded-md bg-muted pr-0.5 pl-1.5 font-mono text-[11px]">
              <span className="min-w-0 truncate">{value}</span>
              <button type="button" aria-label={`Remove ${value}`} onClick={() => onChange(values.filter((other) => other !== value))} className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground">
                <X className="size-3" />
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

/** A chip's editor: its field, is or is not, its values, Remove. Changes apply as they are made. */
export function ChipEditor({ chip, onChange, onRemove, context, onBack }: { chip: ChipCondition; onChange: (chip: ChipCondition) => void; onRemove: () => void; context: FilterContext; onBack?: () => void }) {
  const field = FIELD[chip.field];
  const headingId = useId();
  const body = (() => {
    switch (chip.field) {
      case "status":
        return SESSION_TABLE_STATUSES.map((status) => (
          <CheckOption
            key={status}
            checked={chip.values.includes(status)}
            onToggle={() => onChange({ ...chip, values: toggled(chip.values, status) })}
            icon={STATUS[status].icon}
            label={STATUS[status].label}
            hint={`${STATUS[status].label}: ${STATUS[status].hint}`}
            count={context.counts?.[status]}
          />
        ));
      case "unseen":
        return <p className="px-2 py-1.5 text-xs text-muted-foreground">Unseen: your main sessions with a result or a question you haven't seen. A sub-agent is never unseen.</p>;
      case "draft":
        return <p className="px-2 py-1.5 text-xs text-muted-foreground">Sessions where you saved a draft of your next message.</p>;
      case "archived":
        return (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            Sessions archived for you, with their sub-agents: your own you archived, and teammates' you or your teams archived. Without this filter the table leaves them out.
          </p>
        );
      case "tag":
        return <TagChoices values={chip.values} onChange={(values) => onChange({ ...chip, values })} />;
      case "project":
        return <ProjectChoices values={chip.values} onChange={(values) => onChange({ ...chip, values })} label={context.projectLabel} />;
      case "branch":
        return <TextChoices values={chip.values} onChange={(values) => onChange({ ...chip, values })} placeholder="Branch name contains…" />;
      case "parent":
      case "family":
        return chip.values.length ? (
          chip.values.map((id) => (
            <div key={id} className="flex items-center gap-2 rounded-md px-2 py-1.5 text-xs">
              {chip.field === "family" ? <ListTree className={cn("size-3.5 shrink-0", TONE.dim)} /> : <Bot className={cn("size-3.5 shrink-0", TONE.dim)} />}
              <span className="min-w-0 flex-1 truncate">
                {context.names[id] ?? "A session"}
                {chip.field === "family" ? <span className="text-muted-foreground"> and its sub-agents</span> : null}
              </span>
              <button type="button" aria-label={`Remove ${context.names[id] ?? "the session"}`} onClick={() => onChange({ ...chip, values: chip.values.filter((other) => other !== id) })} className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
                <X className="size-3" />
              </button>
            </div>
          ))
        ) : (
          <p className="px-2 py-1.5 text-xs text-muted-foreground">
            {chip.field === "family"
              ? "Choose Open in All sessions in a chat's sub-agents menu to list it with its sub-agents."
              : "Select a session's sub-agents count in the table to list its sub-agents."}
          </p>
        );
      case "active":
      case "created":
        return (
          <div role="radiogroup" aria-label={field.label}>
            {SESSION_TABLE_PERIODS.map((period) => (
              <RadioOption key={period} checked={chip.within === period} onSelect={() => onChange({ ...chip, within: period })} label={PERIOD[period].replace(/^the l/, "L")} />
            ))}
          </div>
        );
    }
  })();
  return (
    <div role="group" aria-labelledby={headingId} className="flex flex-col">
      <div className="flex items-center gap-1.5 border-b border-border px-2 py-1.5">
        {onBack ? (
          <button type="button" aria-label="Back to the fields" onClick={onBack} className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
            <ArrowLeft className="size-3.5" />
          </button>
        ) : null}
        <field.icon className="size-3.5 shrink-0 text-muted-foreground" aria-hidden="true" />
        <span id={headingId} className="min-w-0 flex-1 truncate text-xs font-semibold">
          {field.label}
        </span>
        <NotToggle not={!!chip.not} onChange={(not) => onChange({ ...chip, not })} words={NOT_WORDS[chip.field]} />
        <button type="button" aria-label="Remove this filter" title="Remove this filter" onClick={onRemove} className="cursor-pointer rounded p-1 text-muted-foreground hover:bg-muted hover:text-destructive">
          <Trash2 className="size-3.5" />
        </button>
      </div>
      <div className="max-h-72 overflow-y-auto p-1">{body}</div>
    </div>
  );
}

/** A chip: its condition in words, which opens its editor, and its ×. A chip still without values is dashed. */
function FilterChip({
  chip,
  open,
  onOpenChange,
  onChange,
  onRemove,
  context,
}: {
  chip: ChipCondition;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onChange: (chip: ChipCondition) => void;
  onRemove: () => void;
  context: FilterContext;
}) {
  const complete = !!chipCondition(chip);
  const words = chipWords(chip, context);
  const Icon = FIELD[chip.field].icon;
  const text = complete ? [words.lead, words.values].filter(Boolean).join(" ") : `${FIELD[chip.field].label}: choose…`;
  return (
    <span
      className={cn(
        "inline-flex h-6 min-w-0 max-w-full items-stretch overflow-hidden rounded-md border text-[11px] max-md:h-8 max-md:text-xs",
        complete ? "border-cyan-600/40 bg-cyan-600/[0.06] dark:border-cyan-400/40 dark:bg-cyan-400/[0.06]" : "border-dashed border-muted-foreground/60",
      )}
    >
      <FilterPopover
        open={open}
        onOpenChange={onOpenChange}
        title={`Edit the filter: ${text}`}
        trigger={
          <button
            type="button"
            title={`${text}. Edit`}
            className="flex min-w-0 cursor-pointer items-center gap-1 pr-1 pl-1.5 text-slate-600 hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 dark:text-slate-300"
          >
            <Icon className="size-3 shrink-0 text-muted-foreground" aria-hidden="true" />
            {complete ? (
              <span className="min-w-0 truncate">
                {words.lead ? <span className="text-muted-foreground">{words.lead} </span> : null}
                <span className="font-medium text-foreground">{words.values}</span>
              </span>
            ) : (
              <span className="min-w-0 truncate text-muted-foreground">{text}</span>
            )}
          </button>
        }
      >
        <ChipEditor chip={chip} onChange={onChange} onRemove={onRemove} context={context} />
      </FilterPopover>
      <button type="button" aria-label={`Remove the filter ${text}`} title="Remove" onClick={onRemove} className="flex cursor-pointer items-center border-l border-inherit px-1 text-muted-foreground hover:bg-muted hover:text-foreground">
        <X className="size-3" />
      </button>
    </span>
  );
}

/** The fields Filter offers, in this order. A project's page has no Project: it shows that project alone. */
const ADDABLE: readonly SessionTableField[] = ["status", "unseen", "draft", "archived", "tag", "project", "branch", "active", "created"];

/**
 * Filter: the fields, then the chosen field's editor in the same popover. A field without values (Unseen, Draft)
 * adds its chip at once; another adds its chip and shows its editor.
 */
export function AddFilter({
  project,
  onAdd,
  onChange,
  onRemove,
  chips,
  context,
  compact = false,
}: {
  /** A project's page: Project isn't offered. */
  project: boolean;
  onAdd: (chip: ChipCondition) => void;
  onChange: (chip: ChipCondition) => void;
  onRemove: (id: string) => void;
  chips: readonly ChipCondition[];
  context: FilterContext;
  /** Its icon alone (a phone's toolbar). */
  compact?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const chip = adding ? chips.find((candidate) => candidate.id === adding) : undefined;
  const close = (next: boolean) => {
    setOpen(next);
    if (next) return;
    // A chip left without values goes away.
    if (chip && !chipCondition(chip)) onRemove(chip.id);
    setAdding(null);
  };
  const fields = ADDABLE.filter((field) => !(project && field === "project"));
  // The server reads at most this many conditions.
  const full = chips.length >= SESSION_TABLE_MAX_CONDITIONS;
  return (
    <FilterPopover
      open={open}
      onOpenChange={close}
      title="Add a filter"
      trigger={
        <button
          type="button"
          aria-label="Add a filter"
          disabled={full}
          title={full ? `At most ${SESSION_TABLE_MAX_CONDITIONS} filters` : compact ? "Filter" : undefined}
          className={cn(
            "inline-flex h-7 shrink-0 cursor-pointer items-center gap-1 rounded-md border border-border text-xs text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default disabled:opacity-50 max-md:h-8 dark:text-slate-300",
            compact ? "w-9 justify-center [&_svg]:size-4" : "px-2",
          )}
        >
          <ListFilter className="size-3.5" aria-hidden="true" />
          {compact ? null : "Filter"}
        </button>
      }
    >
      {chip ? (
        <ChipEditor
          chip={chip}
          onChange={onChange}
          onRemove={() => {
            onRemove(chip.id);
            setAdding(null);
          }}
          onBack={() => {
            if (!chipCondition(chip)) onRemove(chip.id);
            setAdding(null);
          }}
          context={context}
        />
      ) : (
        <div role="menu" aria-label="Filter by" className="p-1">
          <p className="px-2 pt-1 pb-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Filter by</p>
          {fields.map((field) => {
            const Icon = FIELD[field].icon;
            return (
              <button
                key={field}
                type="button"
                role="menuitem"
                className={OPTION}
                onClick={() => {
                  const created = emptyChip(field);
                  onAdd(created);
                  if (field === "unseen" || field === "draft" || field === "archived") close(false);
                  else setAdding(created.id);
                }}
              >
                <Icon className="text-muted-foreground" aria-hidden="true" />
                {FIELD[field].label}
              </button>
            );
          })}
        </div>
      )}
    </FilterPopover>
  );
}

/** The word between two chips: how they combine, which switches it. */
function JoinWord({ join, onSwitch }: { join: SessionTableJoin; onSwitch: () => void }) {
  return (
    <button
      type="button"
      onClick={onSwitch}
      title={join === "and" ? "All of these must match. Switch to any" : "Any of these may match. Switch to all"}
      aria-label={join === "and" ? "and: switch to or" : "or: switch to and"}
      className="h-6 shrink-0 cursor-pointer rounded px-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground hover:bg-muted hover:text-foreground max-md:h-8"
    >
      {join}
    </button>
  );
}

/** And | Or: how the chips combine, after them. */
function JoinSwitch({ join, onChange }: { join: SessionTableJoin; onChange: (join: SessionTableJoin) => void }) {
  return (
    <div role="radiogroup" aria-label="Combine the filters" className="inline-flex h-6 shrink-0 overflow-hidden rounded-md border border-border max-md:h-8">
      {(["and", "or"] as const).map((value) => (
        <button
          key={value}
          type="button"
          role="radio"
          aria-checked={join === value}
          title={value === "and" ? "Match all of the filters" : "Match any of the filters"}
          onClick={() => onChange(value)}
          className={cn(
            "cursor-pointer px-2 text-[10px] font-semibold uppercase tracking-[0.07em] transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/60 [&+button]:border-l [&+button]:border-border",
            join === value ? "bg-cyan-600/10 text-foreground dark:bg-cyan-400/10" : "text-muted-foreground hover:text-foreground",
          )}
        >
          {value}
        </button>
      ))}
    </div>
  );
}

/**
 * The chips' row: "A or C or D", then the switch (with two chips or more) and Clear. Nothing without chips. `editing`
 * is the chip whose editor shows.
 */
export function FilterChips({
  join,
  chips,
  editing,
  onEditing,
  onJoin,
  onChange,
  onRemove,
  onClear,
  context,
}: {
  join: SessionTableJoin;
  chips: readonly ChipCondition[];
  editing: string | null;
  onEditing: (id: string | null) => void;
  onJoin: (join: SessionTableJoin) => void;
  onChange: (chip: ChipCondition) => void;
  onRemove: (id: string) => void;
  onClear: () => void;
  context: FilterContext;
}) {
  if (!chips.length) return null;
  const other = join === "and" ? "or" : "and";
  return (
    <div className="flex min-w-0 flex-wrap items-center gap-1" role="group" aria-label="Filters">
      {chips.map((chip, index) => (
        <span key={chip.id} className="contents">
          {index > 0 ? <JoinWord join={join} onSwitch={() => onJoin(other)} /> : null}
          <FilterChip
            chip={chip}
            open={editing === chip.id}
            onOpenChange={(open) => {
              onEditing(open ? chip.id : null);
              // A chip left without values goes away.
              if (!open && !chipCondition(chip)) onRemove(chip.id);
            }}
            onChange={onChange}
            onRemove={() => onRemove(chip.id)}
            context={context}
          />
        </span>
      ))}
      {chips.length > 1 ? <JoinSwitch join={join} onChange={onJoin} /> : null}
      <button type="button" onClick={onClear} className="ml-1 h-6 shrink-0 cursor-pointer rounded px-1.5 text-[11px] text-muted-foreground hover:bg-muted hover:text-foreground max-md:h-8">
        Clear
      </button>
    </div>
  );
}

