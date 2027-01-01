/**
 * Needs you: the user's to-do list, in the place of their chats while its button is on. It is a tree, as theirs is: a chat stands
 * in it once, and under it what they have to do in it, in its agent's words, also what an agent asks there. A to-do's circle
 * ticks it off, its arrow replies to its agent, its clock snoozes it, and the rest of it is its link to the chat; on a phone a swipe
 * uncovers what its circle and its clock do (todo-swipe.tsx). The chat with the newest is first, unless an agent ordered them; the
 * snoozed ones stand under them all, closed, the next to come back first. A chat's arrow folds its to-dos away, and then says how
 * many there are. The field over it finds a to-do by its words, its chat's name or its project's.
 */
import { useId, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "@richie-router/react";
import { ChevronRight, TextAlignStart } from "lucide-react";
import { api } from "@/api/client";
import { useChatAttention } from "@/app/components/chat-attention";
import { SessionStatusIcon } from "@/app/components/SessionExecutionIndicator";
import { PhoneSidebarHead } from "@/app/components/SidebarTabs";
import { FindField, upToField, useFindKey } from "@/app/sidebar/FindField";
import { PhoneNeedsYou } from "@/app/sidebar/NeedsYou";
import { projectIcons, type Icon } from "@/app/sidebar/project-icons";
import { projectLabels } from "@/app/sidebar/project-names";
import { NoProjectTile, ProjectTile } from "@/app/sidebar/ProjectTile";
import { rowAge, rowAgeWords, useMinuteClock } from "@/app/sidebar/row-age";
import { ROW_HEIGHT, UnseenMark } from "@/app/sidebar/row-parts";
import { SELECTED_ROW } from "@/app/sidebar/tones";
import { openCloseKeys } from "@/app/sidebar/tree-keyboard";
import { InlineMarkdown } from "@/components/ui/inline-markdown";
import { cn } from "@/lib/utils";
import { markdownPlainLines, markdownPlainText } from "../../../shared/markdown-text";
import { sessionStatusIndicator } from "../../../shared/session-execution";
import { sessionTableSearchWords } from "../../../shared/session-table";
import { placeOf, type TodoEntry } from "../../../shared/user-todos";
import { selectTodo } from "./details";
import { useFoldedChats } from "./folded";
import { useKeyboardStays } from "./keyboard";
import { SnoozeButton } from "./SnoozeMenu";
import { backShort, backWords } from "./times";
import { dropDoubleClick, ENTRY_BUTTON, TodoCircle, TodoMenuButton } from "./TodoParts";
import { useTodoReply } from "./TodoReply";
import { TodoSwipe } from "./todo-swipe";
import { byPlace, sessionDestination, useTodos } from "./todos";

const NO_NAME = "New Chat";
const WORKING = sessionStatusIndicator({ status: "running" });

/** Its columns are the ones of the list of chats (row-parts.tsx), which it takes the place of: a chat's row is a project's, and what
 * is under it stands where a project's chats do. `--inset`: from a row's edge to its first column, as in that list on a phone
 * (list.css). On a computer that list's rows have none; here the row of the open chat is framed, and its icon would touch the
 * frame, so the rows reach that much further out. */
const LIST = "[--inset:4px] max-md:[--inset:8px]";
const ROW = "group/row relative flex rounded-md hover:bg-muted md:-mx-1";

/** The entries of each chat, the chats in the order of their first. */
function byChat(entries: readonly TodoEntry[]): TodoEntry[][] {
  const chats = new Map<string, TodoEntry[]>();
  for (const entry of entries) {
    const chat = chats.get(entry.chatId);
    if (chat) chat.push(entry);
    else chats.set(entry.chatId, [entry]);
  }
  return [...chats.values()];
}

export function NeedsYouList({ phone, finds, activeSessionId, onClose }: { phone: boolean; /** It shows, and `/` is its field's. */ finds: boolean; activeSessionId?: string; /** Shows the chats again. */ onClose: () => void }) {
  const { entries, count } = useTodos();
  const attention = useChatAttention();
  const now = useMinuteClock(true);
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const projects = useMemo(() => projectsQuery.data?.payload ?? [], [projectsQuery.data]);
  const label = useMemo(() => projectLabels(projects), [projects]);
  const icons = useMemo(() => projectIcons(projects), [projects]);
  const [search, setSearch] = useState("");
  const [showsSnoozed, setShowsSnoozed] = useState(false);
  const [folded, toggleFolded] = useFoldedChats();
  const field = useRef<HTMLInputElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const listId = useId();
  useFindKey(field, finds);

  const words = sessionTableSearchWords(search);
  const found = words.length
    ? entries.filter((entry) => {
        const text = `${markdownPlainText(entry.text)} ${entry.details ?? ""} ${entry.name ?? NO_NAME} ${entry.projectId === null ? "" : label(entry.projectId)}`.toLowerCase();
        return words.every((word) => text.includes(word));
      })
    : entries;
  const due = byChat(found.filter((entry) => !entry.snoozedUntil)), snoozed = found.filter((entry) => entry.snoozedUntil);
  // A chat stands where the last it had here put it: it stays there while its to-dos are ticked off one after the other.
  const places = useRef(new Map<string, string>()).current;
  for (const entry of entries) if (!entry.snoozedUntil && placeOf(entry) > (places.get(entry.chatId) ?? "")) places.set(entry.chatId, placeOf(entry));
  due.sort((left, right) => places.get(right[0]!.chatId)!.localeCompare(places.get(left[0]!.chatId)!));
  // What is looked for shows wherever it is.
  const opened = showsSnoozed || (words.length > 0 && snoozed.length > 0);

  const onFocus = useKeyboardStays(list, entries, field);
  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    if (upToField(event, field, list) || (event.key !== "ArrowDown" && event.key !== "ArrowUp") || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
    const rows = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-list-row]")];
    const at = rows.findIndex((row) => row.closest("[data-row]")?.contains(event.target as Node));
    const next = at < 0 ? undefined : rows[at + (event.key === "ArrowDown" ? 1 : -1)];
    if (!next) return;
    event.preventDefault();
    next.focus();
  };
  const chat = (entries: TodoEntry[]) => {
    const { chatId, projectId, snoozedUntil } = entries[0]!;
    // A chat folds apart among the snoozed ones.
    const foldKey = snoozedUntil ? `snoozed ${chatId}` : chatId;
    return (
      <Chat
        key={chatId}
        // What is looked for shows: nothing folds it away meanwhile.
        folds={words.length ? null : { folded: folded.includes(foldKey), toggle: () => toggleFolded(foldKey) }}
        entries={entries}
        icon={projectId === null ? null : (icons.get(projectId) ?? null)}
        project={projectId === null ? null : label(projectId)}
        unseen={attention.isUnseen(chatId)}
        active={activeSessionId !== undefined && (activeSessionId === chatId || entries.some(({ opens }) => opens.sessionId === activeSessionId))}
        now={now}
      />
    );
  };
  const find = (
    <FindField
      field={field}
      list={list}
      listId={listId}
      value={search}
      onValue={setSearch}
      onEnter={() => (phone ? field.current?.blur() : list.current?.querySelector<HTMLElement>("[data-list-row]")?.click())}
      enterKeyHint={phone ? "search" : "go"}
      placeholder="Find something to do"
      label="Find something to do"
      folds={phone}
      className="md:h-7 md:rounded-md md:px-2"
    />
  );
  return (
    <section aria-label="Needs you" className="flex min-h-0 flex-1 flex-col">
      {phone ? (
        <PhoneSidebarHead tab="list" find={find}>
          <PhoneNeedsYou on onToggle={onClose} />
        </PhoneSidebarHead>
      ) : (
        <div className="flex shrink-0 px-2 pt-1.5 pb-0.5">{find}</div>
      )}
      <div ref={list} id={listId} onClickCapture={dropDoubleClick} onKeyDown={onKeyDown} onFocus={onFocus} className={cn(LIST, "min-h-0 flex-1 overflow-y-auto overscroll-contain px-2 pt-1 pb-3 max-md:overflow-x-hidden max-md:pb-20")}>
        {due.length ? (
          <ul aria-label="To do" className="space-y-2 touch:space-y-3">
            {due.map(chat)}
          </ul>
        ) : count === null ? null : (
          <p className="px-2 py-3 text-xs text-muted-foreground">{words.length ? (snoozed.length ? "Only something snoozed matches." : `Nothing matches “${search.trim()}”.`) : "Nothing to do."}</p>
        )}
        {snoozed.length ? (
          <div className="mt-2">
            <button
              type="button"
              aria-expanded={opened}
              onClick={() => setShowsSnoozed(!opened)}
              className={cn("flex w-full cursor-pointer items-center gap-1 rounded-md pr-1.5 max-md:pl-2 text-[11px] font-medium text-muted-foreground hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/60 focus-visible:ring-inset", ROW_HEIGHT.heading)}
            >
              <span className="pl-0.5">Snoozed</span>
              <ChevronRight aria-hidden="true" className={cn("size-3 transition-transform motion-reduce:transition-none", opened && "rotate-90")} />
              <span className="flex-1 text-right font-normal tabular-nums">{snoozed.length}</span>
            </button>
            {opened ? (
              <ul aria-label="Snoozed" className="space-y-2 touch:space-y-3">
                {byChat(snoozed).map(chat)}
              </ul>
            ) : null}
          </div>
        ) : null}
      </div>
      {phone ? <TodoSwipe list={list} entries={entries} /> : null}
    </section>
  );
}

/** A chat and what there is to do in it: its project's tile, with the dot of an unread one, its name, whether its agent works, how old
 * the newest is (folded, how many there are), and its arrow. */
function Chat({ entries, folds, icon, project, unseen, active, now }: { entries: TodoEntry[]; folds: { folded: boolean; toggle: () => void } | null; icon: Icon | null; project: string | null; unseen: boolean; active: boolean; now: Date }) {
  const { chatId, projectId, branchName, working, name: named, snoozedUntil } = entries[0]!;
  const at = entries.reduce((latest, entry) => (entry.at > latest ? entry.at : latest), "");
  const name = named?.trim() || NO_NAME;
  const open = !folds?.folded;
  const fold = `${open ? "Hide" : "Show"} the to-dos of ${name}`;
  return (
    <li>
      <div data-row="chat" className={cn(ROW, "min-w-0 items-center gap-2 pl-(--inset)", folds ? "pr-2 touch:pr-0" : "pr-1.5 md:pr-2.5", ROW_HEIGHT.project, active && SELECTED_ROW)}>
        <span className="relative flex size-4 shrink-0 items-center justify-center">
          {/* On the tile's very corner: its letters stay whole. */}
          {unseen ? (
            <span className="absolute -top-0.5 -left-0.5">
              <UnseenMark onIcon />
            </span>
          ) : null}
          {icon ? <ProjectTile icon={icon} size={14} /> : projectId === null ? <NoProjectTile /> : null}
        </span>
        <Link
          {...sessionDestination({ sessionId: chatId, projectId, branchName })}
          aria-current={active ? "page" : undefined}
          data-list-row=""
          onKeyDown={(event) => folds && openCloseKeys(event, open, folds.toggle)}
          title={project === null ? name : `${name}, in ${project}`}
          className={cn("list-caps min-w-0 flex-1 truncate text-[12.5px] font-medium outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring/60 focus-visible:after:ring-inset max-md:text-sm", snoozedUntil && "text-muted-foreground")}
        >
          {name}
          {unseen ? <span className="sr-only">, unseen</span> : null}
        </Link>
        {working ? <SessionStatusIcon indicator={WORKING} palette="list" className="size-3" /> : null}
        {!open ? (
          <span className="list-caps shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
            {entries.length}
            <span className="sr-only">{entries.length === 1 ? " to-do" : " to-dos"}</span>
          </span>
        ) : snoozedUntil ? null : (
          <span className="list-caps shrink-0 text-[10.5px] text-muted-foreground tabular-nums">
            <span aria-hidden="true">{rowAge(at, now)}</span>
            <span className="sr-only">{rowAgeWords(at, now, "added")}</span>
          </span>
        )}
        {folds ? (
          <button type="button" aria-expanded={open} aria-label={fold} title={fold} onClick={folds.toggle} className={cn(ENTRY_BUTTON, "-ml-1.5")}>
            <ChevronRight aria-hidden="true" className={cn("transition-transform motion-reduce:transition-none", open && "rotate-90")} />
          </button>
        ) : null}
      </div>
      {open ? (
        <ul>
          {/* In the order of the chat itself; snoozed ones as they come back. */}
          {(snoozedUntil ? entries : [...entries].sort(byPlace)).map((entry) => (
            <Entry key={entry.id} entry={entry} now={now} />
          ))}
        </ul>
      ) : null}
    </li>
  );
}

/** One thing to do, a column in from its chat, its circle under the chat's name. */
function Entry({ entry, now }: { entry: TodoEntry; now: Date }) {
  const link = useRef<HTMLAnchorElement>(null), words = useRef<HTMLSpanElement>(null), buttons = useRef<HTMLSpanElement>(null);
  const until = entry.snoozedUntil;
  const reply = useTodoReply(entry, "mt-0.5 mb-1.5 ml-[calc(var(--inset)+22px)] touch:mr-1.5 touch:ml-[calc(var(--inset)+20px)]");
  // The tooltip has the words where the row cuts them, or its buttons cover their end, and the details.
  const showWhole = () => {
    if (!link.current || !words.current || !buttons.current) return;
    const text = document.createRange();
    text.selectNodeContents(words.current);
    const end = [...text.getClientRects()].at(-1), cover = buttons.current.getBoundingClientRect();
    const cut = words.current.scrollHeight > words.current.clientHeight + 1 || (end && end.right > cover.left && end.bottom > cover.top);
    link.current.title = [cut ? markdownPlainText(entry.text) : null, entry.details ? markdownPlainLines(entry.details) : null].filter(Boolean).join("\n\n");
  };
  return (
    <li data-row="todo">
      <div data-row-key={entry.id} className={cn(ROW, "items-start gap-1.5 py-[5px] pr-2.5 pl-[calc(var(--inset)+22px)] text-xs leading-[18px] has-[:focus-visible]:bg-muted has-[[data-state=open]]:bg-muted touch:gap-0 touch:py-2.5 touch:pr-0 touch:pl-[calc(var(--inset)+14px)] touch:text-sm touch:leading-5 max-md:touch-pan-y max-md:touch-pinch-zoom")}>
        <TodoCircle entry={entry} className="-my-px touch:-my-2 touch:-mr-0.5" />
        <div className="flex min-w-0 flex-1 gap-2 touch:flex-col touch:gap-0">
          <Link
            ref={link}
            {...sessionDestination(entry.opens)}
            data-list-row=""
            onPointerEnter={showWhole}
            onClick={() => selectTodo(entry.id)}
            className={cn("min-w-0 flex-1 outline-none after:absolute after:inset-0 after:rounded-md focus-visible:after:ring-2 focus-visible:after:ring-ring/60 focus-visible:after:ring-inset", until && "text-muted-foreground")}
          >
            <span ref={words} className="line-clamp-4 [overflow-wrap:anywhere]">
              <InlineMarkdown text={entry.text} mark={entry.details ? <TextAlignStart aria-label="with details" className="ml-0.5 inline-block size-3 align-[-0.1em] text-muted-foreground" /> : undefined} />
            </span>
          </Link>
          {until ? (
            <span className="shrink-0 text-[10.5px] text-muted-foreground tabular-nums mouse:group-hover/row:invisible mouse:group-has-[:focus-visible]/row:invisible mouse:group-has-[[data-state=open]]/row:invisible touch:text-xs">
              <span aria-hidden="true">{backShort(until, now)}</span>
              <span className="sr-only">{`Snoozed ${backWords(until, now)}`}</span>
            </span>
          ) : null}
        </div>
        {/* With a mouse they show while the row is pointed at, over the end of its last line: the words have its whole width, and
            nothing moves. */}
        <span
          ref={buttons}
          className={cn(
            "z-10 flex shrink-0 touch:-my-2",
            "mouse:pointer-events-none mouse:absolute mouse:right-2 mouse:bottom-0.5 mouse:bg-muted mouse:opacity-0 mouse:before:absolute mouse:before:inset-y-0 mouse:before:right-full mouse:before:w-4 mouse:before:bg-linear-to-l mouse:before:from-muted",
            "mouse:group-hover/row:pointer-events-auto mouse:group-hover/row:opacity-100 mouse:group-has-[:focus-visible]/row:pointer-events-auto mouse:group-has-[:focus-visible]/row:opacity-100 mouse:group-has-[[data-state=open]]/row:pointer-events-auto mouse:group-has-[[data-state=open]]/row:opacity-100",
          )}
        >
          {reply.button}
          <SnoozeButton entry={entry} row={link} className={ENTRY_BUTTON} />
          <TodoMenuButton entry={entry} row={link} />
        </span>
      </div>
      {reply.field}
    </li>
  );
}
