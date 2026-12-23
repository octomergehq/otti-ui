/**
 * The list's head: one row over the list, and no field, which would read as a search.
 * Unseen, Asking and Running, each the rows' own mark with how many sessions it matches (so the head is also the
 * list's legend), toggled any-of; Whose, for someone in a team; More, the other statuses, tags and a name, where a
 * filter can still be written; and how the list is grouped and sorted, in words where they fit and as an icon where
 * the row is narrow. On a phone the chips are 32 px and More and the menus open as sheets.
 *
 * It is built from parts (`HeadChip`, `WhoseMenu`, `MoreFilters`, `GroupingMenu`) so that the team page can make its
 * own head of them: Asking and Running, a member in Whose's place, More and its own groupings.
 */
import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { Check, CheckCheck, ChevronDown, CircleCheck, CircleHelp, CircleStop, FilePen, Layers, ListFilter, LoaderCircle, MessageCircleQuestion, UserRound, Users, Watch } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { DIALOG_BODY } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { cn } from "@/lib/utils";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { ChatTagDot, useChatTags } from "@/app/components/chat-tags";
import type { ListGrouping, ListOrder, MoreStatus } from "./head-state";
import { MenuCaption, MenuItem, MenuSeparator, RowMenu, useKeyboardFocusBack } from "./menu";
import { TONE } from "./tones";

/** A chip of the head: 24 px, 32 px on a phone; filled while on; a count that is quiet at zero. */
export function HeadChip({
  icon,
  count,
  pressed,
  onClick,
  label,
  title,
  className,
  asTrigger = false,
  ...rest
}: {
  icon: ReactNode;
  count?: number;
  pressed?: boolean;
  onClick?: () => void;
  /** The accessible name, with the word and the count: "Asking, 2 sessions". */
  label: string;
  title?: string;
  className?: string;
  /** A menu's or popover's trigger (Radix gives it its own state). */
  asTrigger?: boolean;
} & Record<`data-${string}`, string | undefined>) {
  return (
    <button
      type="button"
      aria-pressed={asTrigger ? undefined : pressed}
      aria-label={label}
      title={title ?? label}
      onClick={onClick}
      {...rest}
      className={cn(
        "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-full border px-1.5 text-[10.5px] font-medium text-slate-600 transition-colors max-md:h-8 max-md:px-2.5 max-md:text-xs dark:text-slate-300",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        pressed ? "border-cyan-600/50 bg-cyan-600/10 text-foreground dark:border-cyan-400/50 dark:bg-cyan-400/10" : "border-border hover:bg-muted",
        "[&_svg]:size-3 [&_svg]:shrink-0 max-md:[&_svg]:size-3.5",
        className,
      )}
    >
      {icon}
      {count !== undefined ? <b className={cn("list-caps tabular-nums", count ? "font-semibold text-foreground" : "font-medium text-muted-foreground")}>{count}</b> : null}
    </button>
  );
}

const sessions = (count: number) => `${count} ${count === 1 ? "session" : "sessions"}`;

/** Unseen, Asking and Running: the rows' own marks with their counts. `unseen` absent leaves it out (a team page). */
export function QuickChips({
  pressed,
  onToggle,
  counts,
  unseen = true,
}: {
  pressed: ReadonlySet<"unseen" | "asking" | "running">;
  onToggle: (quick: "unseen" | "asking" | "running") => void;
  counts: { unseen?: number; asking: number; running: number };
  unseen?: boolean;
}) {
  return (
    <>
      {unseen ? (
        <HeadChip
          data-part="unseen"
          icon={<span aria-hidden="true" className="size-1.5 rounded-full bg-cyan-600 dark:bg-cyan-400" />}
          count={counts.unseen ?? 0}
          pressed={pressed.has("unseen")}
          onClick={() => onToggle("unseen")}
          label={`Unseen, ${sessions(counts.unseen ?? 0)}`}
          title="Unseen: yours with a result you haven't seen, or a question you haven't opened"
        />
      ) : null}
      <HeadChip
        data-part="asking"
        icon={<MessageCircleQuestion className={TONE.ask} aria-hidden="true" />}
        count={counts.asking}
        pressed={pressed.has("asking")}
        onClick={() => onToggle("asking")}
        label={`Asking, ${sessions(counts.asking)}`}
        title="Asking: sessions that wait for an answer"
      />
      <HeadChip
        data-part="running"
        icon={<LoaderCircle className={TONE.live} aria-hidden="true" />}
        count={counts.running}
        pressed={pressed.has("running")}
        onClick={() => onToggle("running")}
        label={`Running, ${sessions(counts.running)}`}
        title="Running: sessions at work"
      />
    </>
  );
}

/** A team, by its initial in a small square (Whose, once a team is chosen). */
export function TeamInitial({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex size-3.5 shrink-0 items-center justify-center rounded-[4px] bg-muted text-[8px] font-bold text-slate-600 ring-1 ring-border dark:text-slate-300">
      {(name.trim()[0] ?? "?").toUpperCase()}
    </span>
  );
}

/**
 * Whose: Everyone (the default), Mine, or one of the user's teams, that team's other members' sessions shared
 * with it. Only for someone in a team.
 */
export function WhoseMenu({ value, onChange, teams }: { value: string; onChange: (whose: string) => void; teams: ReadonlyArray<{ slug: string; name: string }> }) {
  const [open, setOpen] = useState(false);
  const team = value.startsWith("team:") ? teams.find((candidate) => `team:${candidate.slug}` === value) : undefined;
  const chosen = value === "mine" ? "Mine" : team ? team.name : "Everyone";
  const radio = (whose: string, label: string, lead?: ReactNode) => (
    <MenuItem key={whose} icon={value === whose ? <Check /> : <span className="size-4 shrink-0" />} onSelect={() => onChange(whose)}>
      <span className="flex items-center gap-2">
        {lead}
        {label}
      </span>
    </MenuItem>
  );
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      align="start"
      label="Whose sessions"
      contentClassName="w-56"
      focusBack="keyboard"
      trigger={
        <HeadChip
          asTrigger
          data-part="whose"
          icon={value === "mine" ? <UserRound /> : team ? <TeamInitial name={team.name} /> : <Users className="text-muted-foreground" />}
          pressed={value !== "all"}
          label={`Whose sessions: ${chosen}`}
        />
      }
    >
      <MenuCaption>Whose sessions</MenuCaption>
      {radio("all", "Everyone")}
      {radio("mine", "Mine")}
      {teams.length ? <MenuSeparator /> : null}
      {teams.map((candidate) => radio(`team:${candidate.slug}`, candidate.name, <TeamInitial name={candidate.name} />))}
    </RowMenu>
  );
}

const MORE_STATUSES: Array<{ id: MoreStatus; label: string; icon: ReactNode }> = [
  { id: "waiting", label: "Waiting", icon: <Watch className={TONE.warn} /> },
  { id: "stopped", label: "Stopped", icon: <CircleStop className={TONE.dim} /> },
  { id: "done", label: "Done", icon: <CircleCheck className={TONE.ok} /> },
  { id: "draft", label: "Draft", icon: <FilePen className={TONE.t3} /> },
];

/** A toggle of More: a status or a tag. */
function FacetChip({ pressed, onClick, children }: { pressed: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-6 cursor-pointer items-center gap-1 rounded-full border px-2 text-[11px] text-slate-600 transition-colors max-md:h-8 max-md:text-xs dark:text-slate-300 [&_svg]:size-3",
        "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60",
        pressed ? "border-cyan-600/50 bg-cyan-600/10 text-foreground dark:border-cyan-400/50 dark:bg-cyan-400/10" : "border-border hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

export type MoreFiltersValue = { statuses: readonly MoreStatus[]; tags: readonly string[]; text: string };

const ALL_STATUSES: readonly MoreStatus[] = ["waiting", "stopped", "done", "draft"];

/**
 * More: the other statuses (Waiting, Stopped, Done, Draft), the user's tags, and a name to contain, where a
 * filter in the list's language (`#ui and not stopped`) can be written too. A popover; a sheet on a phone. Its chip
 * is filled, with a count, while any of its filters is on.
 *
 * A page that lists other people's sessions (the team page) offers what applies there: `statuses` it lists (no
 * Draft: drafts are their owners'), no tags (`tags={false}`: tags are their owners'), and its own help
 * (`examples`, `writeExample`).
 */
export function MoreFilters({
  value,
  onChange,
  count,
  error,
  statuses = ALL_STATUSES,
  tags: withTags = true,
  examples = EXAMPLES,
  writeExample = "#ui and not stopped",
}: {
  value: MoreFiltersValue;
  onChange: (value: Partial<MoreFiltersValue>) => void;
  /** How many of its filters are on. */
  count: number;
  /** What is wrong with the written filter. */
  error: string | null;
  /** The statuses it offers, in this order; none leaves the row out. */
  statuses?: readonly MoreStatus[];
  /** The user's tags; false where the sessions listed aren't the user's. */
  tags?: boolean;
  /** The help's examples: what to write, and what it finds. */
  examples?: ReadonlyArray<readonly [string, string]>;
  /** The filter shown under the field as one that can be written. */
  writeExample?: string;
}) {
  const phone = useSidebarLayout() === "phone";
  const [open, setOpen] = useState(false);
  // The ring on the trigger is the keyboard's: a pointer's close doesn't give the trigger the focus back.
  const focusBack = useKeyboardFocusBack();
  const tags = useChatTags(withTags);
  const shownStatuses = MORE_STATUSES.filter((status) => statuses.includes(status.id)).sort((left, right) => statuses.indexOf(left.id) - statuses.indexOf(right.id));
  const fieldId = useId();
  const errorId = useId();
  const [text, setText] = useState(value.text);
  // The field follows a Clear made elsewhere; typing applies after a pause.
  useEffect(() => setText(value.text), [value.text]);
  useEffect(() => {
    if (text === value.text) return;
    const timer = window.setTimeout(() => onChange({ text }), 400);
    return () => window.clearTimeout(timer);
  }, [text, value.text, onChange]);
  const toggle = <T,>(list: readonly T[], item: T) => (list.includes(item) ? list.filter((other) => other !== item) : [...list, item]);
  const body = (
    <div className="flex flex-col gap-2.5 text-[11px] text-slate-600 dark:text-slate-300">
      <div className="flex items-center text-xs text-foreground">
        <b className="font-semibold">More filters</b>
        <span className="flex-1" />
        {count ? (
          <button type="button" className="cursor-pointer text-[11px] text-muted-foreground hover:text-foreground" onClick={() => onChange({ statuses: [], tags: [], text: "" })}>
            Clear
          </button>
        ) : null}
      </div>
      {shownStatuses.length ? (
        <div className="flex items-start gap-2">
          <span className="w-12 shrink-0 pt-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Status</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Status">
            {shownStatuses.map((status) => (
              <FacetChip key={status.id} pressed={value.statuses.includes(status.id)} onClick={() => onChange({ statuses: toggle(value.statuses, status.id) })}>
                {status.icon}
                {status.label}
              </FacetChip>
            ))}
          </div>
        </div>
      ) : null}
      {withTags && tags.tags.length ? (
        <div className="flex items-start gap-2">
          <span className="w-12 shrink-0 pt-1 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">Tags</span>
          <div className="flex flex-wrap gap-1" role="group" aria-label="Tags">
            {tags.tags.map((tag) => (
              <FacetChip key={tag.id} pressed={value.tags.includes(tag.name)} onClick={() => onChange({ tags: toggle(value.tags, tag.name) })}>
                <ChatTagDot color={tag.color} />
                {tag.name}
              </FacetChip>
            ))}
          </div>
        </div>
      ) : null}
      <div className="flex items-start gap-2">
        <label htmlFor={fieldId} className="w-12 shrink-0 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
          Name
        </label>
        <div className="min-w-0 flex-1">
          <input
            id={fieldId}
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onChange({ text });
            }}
            placeholder="contains…"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-7 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive md:text-xs dark:bg-input/30"
          />
          {error ? (
            <p id={errorId} role="alert" className="mt-1 text-[11px] leading-tight text-destructive">
              {error}
            </p>
          ) : null}
        </div>
      </div>
      <div className="flex items-center justify-between gap-2 border-t border-border pt-2 text-[10.5px] text-muted-foreground">
        <span>
          Or write it: <code className="font-mono">{writeExample}</code>
        </span>
        <FilterHelp examples={examples} owner={withTags} />
      </div>
    </div>
  );
  const chip = (
    <HeadChip
      asTrigger
      data-part="more"
      icon={<ListFilter className={count ? "text-foreground" : "text-muted-foreground"} />}
      count={count || undefined}
      pressed={count > 0}
      label={count ? `More filters, ${count} on` : "More filters"}
    />
  );
  if (phone)
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{chip}</DrawerTrigger>
        <DrawerContent>
          <DrawerTitle className="sr-only">More filters</DrawerTitle>
          <DrawerDescription className="sr-only">{withTags ? "Statuses, tags and a name the list's sessions match" : "Statuses and a name the list's sessions match"}</DrawerDescription>
          <div className={cn(DIALOG_BODY, "px-4 pt-2 pb-[max(1rem,env(safe-area-inset-bottom))]")}>{body}</div>
        </DrawerContent>
      </Drawer>
    );
  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) focusBack.opened();
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>{chip}</PopoverTrigger>
      <PopoverContent align="start" className="w-72 max-w-[calc(100vw-1rem)] p-3" {...focusBack.content} onCloseAutoFocus={focusBack.onCloseAutoFocus}>
        {body}
      </PopoverContent>
    </Popover>
  );
}

const EXAMPLES: ReadonlyArray<readonly [string, string]> = [
  ["sidebar bug", "the name or a tag contains both words"],
  ['"fix the bug"', "the name or a tag contains the phrase"],
  ["#done", "tagged done"],
  ["not #done", "not tagged done (also -#done)"],
  ["unseen", "unseen; seen for the others"],
  ["draft", "you saved a draft"],
  ["asking", "an agent asked you something"],
  ["running", "an agent is working, starting or stopping"],
  ["waiting", "an agent waits for a timer, its sub-agents or the model provider"],
  ["stopped", "an agent stopped before finishing"],
  ["done", "the main agent finished its task"],
  ["asking or stopped", "either"],
  ["(#ios or #android) not #done", "grouped with parentheses"],
];

/** How to write a filter: with `owner`, of the user's own sessions (names, tags, unseen, drafts and statuses); else of
 * others' (names and statuses). */
function FilterHelp({ examples, owner }: { examples: ReadonlyArray<readonly [string, string]>; owner: boolean }) {
  return (
    <Popover>
      <PopoverTrigger className="cursor-pointer rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50" aria-label="How to write a filter" title="How to write a filter">
        <CircleHelp className="size-3.5" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 max-w-[calc(100vw-1rem)] space-y-2 p-3 text-xs">
        <p className="font-medium">{owner ? "Filter by name, tag, unseen, your drafts and what the agents do" : "Filter by name and what the agents do"}</p>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {examples.map(([example, meaning]) => (
            <div key={example} className="contents">
              <dt>
                <code className="font-mono text-[11px]">{example}</code>
              </dt>
              <dd className="text-muted-foreground">{meaning}</dd>
            </div>
          ))}
        </dl>
        {owner ? (
          <p className="text-muted-foreground">
            Words match anywhere in a session's name or its tags' names. To search for a keyword (unseen, seen, draft, asking, running, waiting, stopped, done, and,
            or, not), put it in quotes. not binds tightest, then and, then or. A teammate's session matches by its name and what its agents do.
          </p>
        ) : (
          <p className="text-muted-foreground">
            Words match anywhere in a session's name. To search for a keyword (asking, running, waiting, stopped, done, and, or, not), put it in quotes. not binds
            tightest, then and, then or.
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export const GROUPING_LABEL: Record<ListGrouping, string> = { project: "By project", none: "Not grouped", branch: "By branch", tag: "By tag", status: "By status" };

/**
 * How the list is grouped (Project, None, Branch, Tag, Status) and sorted (Latest activity, Created, Name): words where
 * they fit, an icon where the head is narrow. `groupings` lets a team page offer its own.
 */
export function GroupingMenu<G extends string>({
  grouping,
  onGrouping,
  order,
  onOrder,
  groupings,
}: {
  grouping: G;
  onGrouping: (grouping: G) => void;
  order: ListOrder;
  onOrder: (order: ListOrder) => void;
  groupings: ReadonlyArray<{ id: G; label: string; caption: string }>;
}) {
  const [open, setOpen] = useState(false);
  const caption = groupings.find((entry) => entry.id === grouping)?.caption ?? "";
  const orders: Array<{ id: ListOrder; label: string }> = [
    { id: "activity", label: "Latest activity" },
    { id: "created", label: "Created" },
    { id: "name", label: "Name" },
  ];
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      label="Group and sort the list"
      contentClassName="w-56"
      focusBack="keyboard"
      trigger={
        <button
          type="button"
          data-part="group"
          aria-label={`${caption}, sorted by ${orders.find((entry) => entry.id === order)?.label.toLowerCase()}. Group and sort`}
          title="Group and sort"
          className="relative ml-auto inline-flex h-6 shrink-0 cursor-pointer items-center gap-0.5 rounded-full pr-0.5 pl-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-8 max-md:text-xs dark:text-slate-300"
        >
          {/* The words, unseen, for HeadRow to measure whether they fit. */}
          <span data-grouping-words="" aria-hidden="true" className="invisible absolute whitespace-nowrap">
            {caption}
          </span>
          <span className="whitespace-nowrap group-data-[compact=true]/toolbar:hidden">{caption}</span>
          <Layers className="hidden size-3 group-data-[compact=true]/toolbar:block" aria-hidden="true" />
          <ChevronDown className="size-2.5" aria-hidden="true" />
        </button>
      }
    >
      <MenuCaption>Group by</MenuCaption>
      {groupings.map((entry) => (
        <MenuItem key={entry.id} icon={grouping === entry.id ? <Check /> : <span className="size-4 shrink-0" />} onSelect={() => onGrouping(entry.id)}>
          {entry.label}
        </MenuItem>
      ))}
      <MenuSeparator />
      <MenuCaption>Sort by</MenuCaption>
      {orders.map((entry) => (
        <MenuItem key={entry.id} icon={order === entry.id ? <Check /> : <span className="size-4 shrink-0" />} onSelect={() => onOrder(entry.id)}>
          {entry.label}
        </MenuItem>
      ))}
    </RowMenu>
  );
}

/**
 * The head's row: its parts side by side, the grouping at its end. Where the row is too narrow for the grouping's
 * words beside the other parts (at 240 px, or with long counts at 288 px), the grouping shows as an icon: the
 * row measures the room its other parts leave when it or one of them changes size, and when a part comes or goes
 * (Whose, once the user's teams are known), never on a render of its own. `below` is a line under the row, while the
 * list needs one (Mark all as seen while Unseen is on).
 */
export function HeadRow({ children, below }: { children: ReactNode; below?: ReactNode }) {
  const toolbar = useRef<HTMLDivElement>(null);
  const [compact, setCompact] = useState(false);
  useLayoutEffect(() => {
    const row = toolbar.current;
    if (!row) return;
    const measure = () => {
      const grouping = row.querySelector<HTMLElement>("[data-part=group]");
      const words = row.querySelector<HTMLElement>("[data-grouping-words]");
      if (!grouping || !words) return setCompact(false);
      const gap = parseFloat(getComputedStyle(row).columnGap) || 0;
      const others = [...row.children].filter((child) => child !== grouping) as HTMLElement[];
      const taken = others.reduce((sum, child) => sum + child.getBoundingClientRect().width + gap, 0);
      // The words, the chevron and the button's padding.
      const needed = words.getBoundingClientRect().width + 18;
      setCompact(row.clientWidth - taken < needed);
    };
    measure();
    const resizes = new ResizeObserver(measure);
    const observe = () => {
      resizes.disconnect();
      resizes.observe(row);
      for (const child of row.children) resizes.observe(child);
      // The grouping's words, unseen: another grouping's are longer or shorter while its button shows the icon.
      const words = row.querySelector("[data-grouping-words]");
      if (words) resizes.observe(words);
    };
    observe();
    // A part that comes or goes is observed (or no longer), and the room measured again.
    const parts = new MutationObserver(() => {
      observe();
      measure();
    });
    parts.observe(row, { childList: true });
    return () => {
      resizes.disconnect();
      parts.disconnect();
    };
  }, []);
  return (
    <div className="shrink-0 border-b border-border px-2 pt-2 pb-[7px]">
      <div ref={toolbar} data-compact={compact} className="group/toolbar flex min-w-0 items-center gap-1" role="toolbar" aria-label="Filter and group the list">
        {children}
      </div>
      {below}
    </div>
  );
}

/**
 * Mark all as seen, under the head while the Unseen filter is on and something is unseen: how many, and the
 * button, which sees every one of them, also those other filters leave out of the list (its title says so then). The
 * list and the session table show it the same way.
 */
export function MarkAllSeenLine({ count, narrowed, pending, onMarkAll, className }: { count: number; narrowed: boolean; pending: boolean; onMarkAll: () => void; className?: string }) {
  const what = `${count} unseen ${count === 1 ? "session" : "sessions"}`;
  return (
    <div className={cn("flex min-h-7 items-center gap-2 text-[11px] text-muted-foreground max-md:min-h-9 max-md:text-xs", className)}>
      <span className="flex min-w-0 flex-1 items-center gap-1.5 tabular-nums" role="status">
        <span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-cyan-600 dark:bg-cyan-400" />
        <span className="truncate">{what}</span>
      </span>
      <button
        type="button"
        onClick={onMarkAll}
        disabled={pending}
        title={narrowed ? `Mark all ${what} as seen, also those the other filters hide` : `Mark all ${what} as seen`}
        className="inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11px] font-medium text-slate-600 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 disabled:cursor-default disabled:opacity-50 max-md:h-8 max-md:px-2.5 max-md:text-xs dark:text-slate-300 [&_svg]:size-3.5"
      >
        <CheckCheck aria-hidden="true" />
        Mark all as seen
      </button>
    </div>
  );
}
