/**
 * The head of the sidebar's chats, one line over them: a field that finds chats, projects and folders by name as it is
 * typed in, and **View**, a menu in words with everything else that changes the list: its layout and order, whose chats it
 * holds (for someone in a team), what their agents do, and a filter written in the list's language; and the way to the page
 * where the user makes a layout of their own. View says how many of its filters are on. Beside it, `+` starts a chat or
 * makes a folder or a project. While several chats are chosen, what can be done with them takes the line's place (`chosen`).
 * While something narrows the list, a line under it says how many chats show, with Clear, and Mark all as seen where they are
 * the unseen.
 *
 * On a phone it is the title bar of the Chats tab: its name, Needs you, since nothing stands over the list there, View, which
 * opens as a sheet, and the field, folded into its icon. It has no `+`: New chat is a button of its own there, New project is on
 * the Projects tab, and New folder is in View.
 */
import { useEffect, useId, useState, type ReactNode, type RefObject } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { ChevronDown, CircleCheck, CircleStop, FilePen, FolderGit2, FolderPlus, LoaderCircle, MessageCircleQuestion, Plus, SlidersHorizontal, Watch } from "lucide-react";
import { DIALOG_BODY } from "@/components/ui/dialog";
import { Drawer, DrawerContent, DrawerDescription, DrawerTitle, DrawerTrigger } from "@/components/ui/drawer";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import type { HeadState, ListGrouping, ListOrder, ListStatus } from "./head-state";
import { FindField } from "./FindField";
import { FilterHelp, MarkAllSeen, type MarkAllSeenProps } from "./ListHead";
import { PhoneSidebarHead } from "@/app/components/SidebarTabs";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { openFolderDialog } from "@/app/folders/folder-dialogs";
import { focusTaken, MenuItem, RowMenu, useKeyboardFocusBack } from "./menu";
import { NEEDS_YOU_TITLE, needsYouLabel, NeedsYouCount, useNeedsYou } from "./NeedsYou";
import { TONE } from "./tones";
import { SESSION_TABLE_SEARCH_MAX_LENGTH } from "../../../shared/session-table";

const LAYOUTS: ReadonlyArray<Option<ListGrouping>> = [
  { value: "project", label: "Projects" },
  { value: "branch", label: "Branches" },
  { value: "inbox", label: "Inbox" },
  { value: "own", label: "My own" },
];
const ORDERS: ReadonlyArray<Option<ListOrder>> = [
  { value: "activity", label: "Latest activity" },
  { value: "created", label: "Created" },
  { value: "name", label: "Name" },
];
/** Each with the mark the rows show for it, so that View is also the list's legend. */
const STATUSES: ReadonlyArray<Option<ListStatus>> = [
  { value: "unseen", label: "Unseen", icon: <span aria-hidden="true" className="size-1.5 rounded-full bg-cyan-600 dark:bg-cyan-400" /> },
  { value: "asking", label: "Asking", icon: <MessageCircleQuestion className={TONE.ask} aria-hidden="true" /> },
  { value: "running", label: "Running", icon: <LoaderCircle className={TONE.live} aria-hidden="true" /> },
  { value: "waiting", label: "Waiting", icon: <Watch className={TONE.warn} aria-hidden="true" /> },
  { value: "stopped", label: "Stopped", icon: <CircleStop className={TONE.dim} aria-hidden="true" /> },
  { value: "done", label: "Done", icon: <CircleCheck className={TONE.ok} aria-hidden="true" /> },
  { value: "draft", label: "Draft", icon: <FilePen className={TONE.t3} aria-hidden="true" /> },
];

type Option<T extends string> = { value: T; label: string; icon?: ReactNode };

const HEAD_BUTTON =
  "inline-flex h-6 shrink-0 cursor-pointer items-center gap-1 rounded-md px-1.5 text-[11.5px] font-medium text-slate-600 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-9 max-md:px-2.5 max-md:text-[13px] dark:text-slate-300";

export function ChatsHead({
  phone,
  head,
  onChange,
  onClear,
  teams,
  filtersOn,
  error,
  find,
  shown,
  loading,
  unseen,
  chosen,
}: {
  phone: boolean;
  head: HeadState;
  /** Keeps its identity, so that a name being typed applies after its pause however often the list refreshes. */
  onChange: (change: Partial<HeadState>) => void;
  /** Shows every chat again: Needs you, the one folder and View's filters off. */
  onClear: () => void;
  /** The user's teams: with none there is no choice of whose chats to list. */
  teams: ReadonlyArray<{ slug: string; name: string }>;
  /** How many of View's filters are on. */
  filtersOn: number;
  /** What is wrong with the written filter. */
  error: string | null;
  find: ListFind;
  /** What shows while something narrows the list ("3 of 120 chats"); null while it holds every chat. */
  shown: string | null;
  /** The rows under it are still those from before the last choice, whose answer takes a while. */
  loading: boolean;
  /** What Mark all as seen would mark, while the list is of what is unseen or needs the user. */
  unseen: MarkAllSeenProps | null;
  /** The line for the chats chosen in the list (list-selection.tsx); null while there are none, as always on a phone. */
  chosen: ReactNode;
}) {
  const field = <FindChats phone={phone} applied={head.search} onFind={(search) => onChange({ search })} find={find} busy={loading} />;
  const view = <ViewMenu phone={phone} head={head} onChange={onChange} teams={teams} filtersOn={filtersOn} error={error} />;
  const says = loading ? "Loading…" : shown;
  const holds = (
    <>
      <span role="status" className="sr-only">
        {says}
      </span>
      {shown !== null ? (
        <div className="flex h-6 items-center gap-1 pl-0.5 max-md:h-9 max-md:gap-2 max-md:pl-2">
          <span aria-hidden="true" className="min-w-0 flex-1 truncate text-[11px] font-medium text-muted-foreground tabular-nums max-md:text-xs">
            {says}
          </span>
          {unseen ? <MarkAllSeen {...unseen} /> : null}
          {head.needsYou || head.folder !== null || filtersOn > 0 ? (
            <button type="button" aria-label="Clear filters" onClick={onClear} className={cn(HEAD_BUTTON, "text-[11px] max-md:h-8 max-md:text-xs")}>
              Clear
            </button>
          ) : null}
        </div>
      ) : null}
    </>
  );
  if (phone)
    return (
      <>
        <PhoneSidebarHead tab="list" find={field}>
          <PhoneNeedsYou on={head.needsYou} onToggle={() => onChange({ needsYou: !head.needsYou })} />
          {view}
        </PhoneSidebarHead>
        <div className="shrink-0 px-2">{holds}</div>
      </>
    );
  return (
    <div className="shrink-0 px-2 pt-1.5 pb-0.5">
      {chosen ?? (
        <div role="group" aria-label="Chats" className="flex h-7 min-w-0 items-center gap-0.5">
          {field}
          {view}
          <NewMenu />
        </div>
      )}
      {holds}
    </div>
  );
}

/** The field over the list, by its element, with the list's and its ID; and what the list does as something is typed in it
 * (`onTyped`) and on Enter (`onEnter`, with the name typed). */
export type ListFind = { field: RefObject<HTMLInputElement | null>; list: RefObject<HTMLElement | null>; listId: string; onTyped: () => void; onEnter: (name: string) => void };

/** How long typing rests before the list follows it. */
const FIND_PAUSE_MS = 200;

/** The field that finds chats, projects and folders by name. The list follows what is typed after a short pause, or at once on
 * Enter, which opens the first one found; on a phone it puts the keyboard away instead. */
function FindChats({ phone, applied, onFind, find: { field, list, listId, onTyped, onEnter }, busy }: { phone: boolean; applied: string; onFind: (name: string) => void; find: ListFind; busy: boolean }) {
  const [name, setName] = useState(applied);
  // The field follows a Clear made elsewhere.
  useEffect(() => setName(applied), [applied]);
  useEffect(() => {
    if (name === applied) return;
    const timer = window.setTimeout(() => onFind(name), FIND_PAUSE_MS);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [name, applied]);
  return (
    <FindField
      field={field}
      list={list}
      listId={listId}
      value={name}
      maxLength={SESSION_TABLE_SEARCH_MAX_LENGTH}
      onValue={(next) => {
        onTyped();
        setName(next);
        if (!next) onFind(next);
      }}
      onEnter={() => {
        if (!phone) return onEnter(name);
        onFind(name);
        field.current?.blur();
      }}
      enterKeyHint={phone ? "search" : "go"}
      placeholder="Find a chat or project"
      label="Find a chat or project by name"
      busy={busy}
      folds={phone}
      className="md:mr-0.5 md:h-7 md:rounded-md md:px-2"
    />
  );
}

/** Beside the tab's name (`PhoneSidebarHead`), whose bar has no room for the number on the narrowest phones: the Chats tab
 * says it too. */
function PhoneNeedsYou({ on, onToggle }: { on: boolean; onToggle: () => void }) {
  const { count } = useNeedsYou();
  return (
    <button
      type="button"
      aria-pressed={on}
      aria-label={needsYouLabel(count)}
      title={NEEDS_YOU_TITLE}
      onClick={onToggle}
      className={cn(
        "inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border pr-1.5 pl-3 text-[13px] font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 @max-[19.5rem]/head:pr-3",
        on ? "border-cyan-600/50 bg-cyan-600/10 dark:border-cyan-400/50 dark:bg-cyan-400/10" : "border-border hover:bg-muted",
      )}
    >
      Needs you
      <span className="@max-[19.5rem]/head:hidden">
        <NeedsYouCount count={count} />
      </span>
    </button>
  );
}

function NewMenu() {
  const navigate = useNavigate();
  const [open, setOpen] = useState(false);
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      label="New chat, folder or project"
      focusBack="keyboard"
      contentClassName="w-48"
      trigger={
        <button type="button" aria-label="New chat, folder or project" title="New chat, folder or project" className={cn(HEAD_BUTTON, "w-6 justify-center px-0 data-[state=open]:bg-muted")}>
          <Plus className="size-3.5" aria-hidden="true" />
        </button>
      }
    >
      <MenuItem icon={<Plus />} onSelect={() => void navigate({ to: APP_ROUTE_PATHS.newChat })}>
        New chat
      </MenuItem>
      <MenuItem icon={<FolderPlus />} onSelect={() => openFolderDialog({ kind: "new", parent: null })}>
        New folder…
      </MenuItem>
      <MenuItem icon={<FolderGit2 />} onSelect={() => void navigate({ to: APP_ROUTE_PATHS.newProject })}>
        New project
      </MenuItem>
    </RowMenu>
  );
}

function ViewMenu({ phone, head, onChange, teams, filtersOn, error }: { phone: boolean; head: HeadState; onChange: (change: Partial<HeadState>) => void; teams: ReadonlyArray<{ slug: string; name: string }>; filtersOn: number; error: string | null }) {
  const [open, setOpen] = useState(false);
  // The ring on the trigger is the keyboard's: a pointer's close doesn't give the trigger the focus back.
  const focusBack = useKeyboardFocusBack();
  const trigger = (
    <button type="button" aria-label={filtersOn ? `View, ${filtersOn} ${filtersOn === 1 ? "filter" : "filters"} on` : "View"} className={cn(HEAD_BUTTON, "data-[state=open]:bg-muted max-md:h-10 max-md:rounded-full")}>
      {/* On the line of the field's text beside it. */}
      <span className="list-caps">View</span>
      {/* One place for the arrow and, with filters on, their number (at most 9): the open popover hangs on this button, so
          a button that grew with the number moved it from under the pointer. */}
      <span aria-hidden="true" className={cn("flex size-4 items-center justify-center", filtersOn > 0 && "rounded-full bg-cyan-600/15 text-[10px] font-semibold text-cyan-700 tabular-nums dark:bg-cyan-400/15 dark:text-cyan-400")}>
        {filtersOn > 0 ? filtersOn : <ChevronDown className="size-3" />}
      </span>
    </button>
  );
  const body = <ViewBody phone={phone} head={head} onChange={onChange} teams={teams} error={error} onLeave={() => setOpen(false)} />;
  if (phone)
    return (
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        {/* It goes once it has slid down: by then New folder's dialog has the focus, and the keyboard that came with it. */}
        <DrawerContent onCloseAutoFocus={(event) => focusTaken() && event.preventDefault()}>
          <DrawerTitle className="sr-only">View</DrawerTitle>
          <DrawerDescription className="sr-only">How the chats are laid out and sorted, and which show</DrawerDescription>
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
      <PopoverTrigger asChild>{trigger}</PopoverTrigger>
      <PopoverContent
        align="start"
        aria-label="View"
        className="w-[22rem] max-w-[calc(100vw-1rem)] p-3"
        collisionPadding={8}
        {...focusBack.content}
        // The first group's own choice, as Tab reaches it: by itself the first of its choices would have the focus.
        onOpenAutoFocus={(event) => {
          const chosen = event.target instanceof HTMLElement ? event.target.querySelector<HTMLInputElement>("input:checked") : null;
          if (!chosen) return;
          event.preventDefault();
          chosen.focus({ preventScroll: true });
        }}
        onCloseAutoFocus={focusBack.onCloseAutoFocus}
      >
        {body}
      </PopoverContent>
    </Popover>
  );
}

/** What stands at View's end: what isn't a choice of what the list shows. */
const VIEW_ITEM =
  "-mx-1.5 flex h-8 w-[calc(100%+0.75rem)] cursor-pointer items-center gap-2 rounded-md px-1.5 text-left text-slate-600 transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 max-md:h-11 dark:text-slate-300 [&_svg]:size-3.5";

function ViewBody({ phone, head, onChange, teams, error, onLeave }: { phone: boolean; head: HeadState; onChange: (change: Partial<HeadState>) => void; teams: ReadonlyArray<{ slug: string; name: string }>; error: string | null; onLeave: () => void }) {
  const whose: Array<Option<string>> = [{ value: "all", label: "Everyone" }, { value: "mine", label: "Mine" }, ...teams.map((team) => ({ value: `team:${team.slug}`, label: team.name }))];
  return (
    <div className="flex flex-col gap-3 text-xs max-md:gap-4 max-md:text-sm">
      <ViewRow label="Layout" role="radiogroup">
        {(name) => <Choices type="radio" name={name} options={LAYOUTS} isOn={(value) => value === head.grouping} onPick={(grouping) => onChange({ grouping })} />}
      </ViewRow>
      <ViewRow label="Sort by" role="radiogroup">
        {(name) => <Choices type="radio" name={name} options={ORDERS} isOn={(value) => value === head.order} onPick={(order) => onChange({ order })} />}
      </ViewRow>
      <div aria-hidden="true" className="h-px bg-border" />
      {teams.length ? (
        <ViewRow label="Whose" role="radiogroup">
          {(name) => <Choices type="radio" name={name} options={whose} isOn={(value) => value === head.whose} onPick={(value) => onChange({ whose: value })} />}
        </ViewRow>
      ) : null}
      <ViewRow label="Status" role="group">
        {(name) => (
          <Choices
            type="checkbox"
            name={name}
            options={STATUSES}
            isOn={(value) => head.statuses.includes(value)}
            onPick={(value) => onChange({ statuses: head.statuses.includes(value) ? head.statuses.filter((other) => other !== value) : [...head.statuses, value] })}
          />
        )}
      </ViewRow>
      <WrittenFilter text={head.text} onText={(text) => onChange({ text })} error={error} />
      <div className="border-t border-border pt-2 max-md:pt-3">
        {/* On a wide window the + beside View makes one. */}
        {phone ? (
          <button
            type="button"
            onClick={() => {
              onLeave();
              openFolderDialog({ kind: "new", parent: null });
            }}
            className={VIEW_ITEM}
          >
            <FolderPlus aria-hidden="true" />
            New folder…
          </button>
        ) : null}
        <Link to={APP_ROUTE_PATHS.sidebar} onClick={onLeave} className={cn(VIEW_ITEM, "-mb-1.5")}>
          <SlidersHorizontal aria-hidden="true" />
          Customize sidebar
        </Link>
      </div>
    </div>
  );
}

const ROW_LABEL = "w-14 shrink-0 pt-1.5 whitespace-nowrap text-muted-foreground max-md:w-16 max-md:pt-2.5";

function ViewRow({ label, role, children }: { label: string; role: "radiogroup" | "group"; children: (name: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="flex items-start gap-2">
      <span id={id} className={ROW_LABEL}>
        {label}
      </span>
      <div role={role} aria-labelledby={id} className="flex min-w-0 flex-1 flex-wrap gap-1 max-md:gap-1.5">
        {children(id)}
      </div>
    </div>
  );
}

function Choices<T extends string>({ type, name, options, isOn, onPick }: { type: "radio" | "checkbox"; name: string; options: ReadonlyArray<Option<T>>; isOn: (value: T) => boolean; onPick: (value: T) => void }) {
  return options.map(({ value, label, icon }) => (
    <label
      key={value}
      className={cn(
        "relative inline-flex h-7 min-w-0 max-w-full cursor-pointer items-center gap-1.5 rounded-md border px-2 transition-colors max-md:h-10 max-md:px-2.5 [&_svg]:size-3.5 [&_svg]:shrink-0",
        "has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring/60",
        isOn(value) ? "border-cyan-600/50 bg-cyan-600/10 text-foreground dark:border-cyan-400/50 dark:bg-cyan-400/10" : "border-border text-slate-600 hover:bg-muted dark:text-slate-300",
      )}
    >
      <input type={type} name={name} value={value} checked={isOn(value)} onChange={() => onPick(value)} className="sr-only" />
      {icon}
      <span className="min-w-0 truncate">{label}</span>
    </label>
  ));
}

/** A filter written in the list's language, which applies after a pause, or on Enter. */
function WrittenFilter({ text: applied, onText, error }: { text: string; onText: (text: string) => void; error: string | null }) {
  const fieldId = useId();
  const errorId = useId();
  const [text, setText] = useState(applied);
  // The field follows a Clear made elsewhere.
  useEffect(() => setText(applied), [applied]);
  useEffect(() => {
    if (text === applied) return;
    const timer = window.setTimeout(() => onText(text), 400);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [text, applied]);
  return (
    <div className="flex items-start gap-2">
      <label htmlFor={fieldId} className={ROW_LABEL}>
        Filter
      </label>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-1">
          <input
            id={fieldId}
            type="text"
            value={text}
            onChange={(event) => setText(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") onText(text);
            }}
            placeholder="pr:open"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errorId : undefined}
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            className="h-7 w-full min-w-0 rounded-md border border-input bg-transparent px-2 text-base outline-none placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 aria-invalid:border-destructive max-md:h-10 max-md:px-3 md:text-xs dark:bg-input/30"
          />
          <FilterHelp />
        </div>
        {error ? (
          <p id={errorId} role="alert" className="mt-1 text-[11px] leading-tight text-destructive">
            {error}
          </p>
        ) : null}
      </div>
    </div>
  );
}
