/**
 * Several chats at once in the sidebar's list, on a desktop: to put them in a folder, flag, snooze or archive them together.
 *
 * Shift and a click choose the rows from the one clicked last, or else the open chat's, to this one; a sub-agent's row
 * stands for its chat. ⌘ or Ctrl and a click add a chat or take one out while some are chosen; before, such a click opens
 * the chat in a tab, as a link's does. On the keyboard, Shift with Up or Down goes on from its row, and Space adds the
 * row's chat or takes it out. A click that opens a chat ends it, as do Escape and another filter or grouping. Only chats
 * that show are chosen: one whose group closes, or that is archived, isn't any more.
 *
 * What can be done with them is in the line over the list, in its head's place (`ChosenBar`), and in the menu of any of
 * them (`ChosenMenu`); dragging one of them takes all along (list-drag.ts), E archives them all, and F flags them or
 * takes their flags off.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Archive, BellRing, Clock, Flag, FlagOff, FolderInput, MoreHorizontal, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { scrollIntoScroller } from "@/lib/scroll";
import { useSessionArchive } from "@/app/archive/session-archive";
import { isApplePlatform } from "@/app/chat/chat-sidebar/shortcuts";
import { ChatsFolderChoices, ChatsFolderMenu } from "@/app/folders/MoveToFolder";
import { allFlagged, bringBack, flagOrUnflag, isDue, snoozeChats, useNeedsYouChats } from "@/app/needs-you/needs-you";
import { SnoozeMenu, SnoozeSub } from "@/app/needs-you/SnoozeMenu";
import { countChats } from "@/app/chat-counts";
import { cn } from "@/lib/utils";
import type { ListedChat } from "./list-drag";
import { useStableCallback } from "./list-stability";
import { MenuCaption, MenuItem, RowMenu } from "./menu";
import { HOVER_BUTTON } from "./row-parts";
import { useRows } from "./rows-context";
import { CHOSEN_FILL } from "./tones";

/** The chats chosen, in the list's order, and the way to choose none. */
export type Chosen = { chats: readonly ListedChat[]; clear: () => void };
/** The keys held in a click. */
export type ClickKeys = { shiftKey: boolean; metaKey: boolean; ctrlKey: boolean };

const NONE: ReadonlySet<string> = new Set();
const NO_CHATS: readonly ListedChat[] = [];

type SelectionInput = {
  /** The rows of the main chats shown, in order: a pinned chat has one under Pinned and one in its place. */
  rows: readonly ListedChat[];
  /** The key of the one a chat's or a sub-agent's row belongs to. */
  mainRow: (rowKey: string) => string | undefined;
  enabled: boolean;
  /** The open chat, and with the chats above it where it is a sub-agent. */
  openId: string | undefined;
  openPath: ReadonlySet<string>;
  /** What decides the list: another one is another list. */
  view: string;
};

/** `choose` says whether a click was one of choosing, which opens nothing. */
export function useListSelection({ rows, mainRow, enabled, openId, openPath, view }: SelectionInput) {
  const [state, setState] = useState<{ view: string; ids: ReadonlySet<string> }>({ view, ids: NONE });
  const wanted = enabled && state.view === view ? state.ids : NONE;
  const chosen = useMemo(() => (wanted.size ? [...new Map(rows.flatMap((row) => (wanted.has(row.id) ? [[row.id, row] as const] : []))).values()] : NO_CHATS), [rows, wanted]);
  const ids = useMemo(() => (chosen.length ? new Set(chosen.map((chat) => chat.id)) : NONE), [chosen]);
  const set = useCallback((next: ReadonlySet<string>) => setState({ view, ids: next }), [view]);
  const clear = useStableCallback(() => {
    if (state.ids.size) set(NONE);
  });
  // What no longer shows isn't chosen, also when it comes back.
  useEffect(() => {
    if (state.ids.size !== ids.size) set(ids);
  }, [state.ids, ids, set]);

  const at = (rowKey: string | null | undefined) => rows.findIndex((row) => row.key === rowKey);
  // The row the next range starts at. A chat opened elsewhere takes its place.
  const from = useRef<string | null>(null);
  const forget = useStableCallback(() => {
    const row = rows[at(from.current)];
    if (row && !openPath.has(row.id)) from.current = null;
  });
  useEffect(forget, [openId, forget]);
  /** Chooses the rows from that one to `to`: from the open chat's where there is none, the nearer of its two. */
  const chooseTo = (to: number) => {
    if (at(from.current) < 0) {
      const open = rows.flatMap((row, index) => (openPath.has(row.id) ? [index] : [])).sort((left, right) => Math.abs(left - to) - Math.abs(right - to));
      from.current = rows[open[0] ?? to]!.key;
    }
    const start = at(from.current);
    set(new Set(rows.slice(Math.min(start, to), Math.max(start, to) + 1).map((row) => row.id)));
  };
  const toggle = (row: ListedChat) => {
    const next = new Set(ids);
    if (!next.delete(row.id)) next.add(row.id);
    from.current = row.key;
    set(next);
  };

  const choose = useStableCallback((keys: ClickKeys, rowKey: string): boolean => {
    if (!enabled) return false;
    const index = at(mainRow(rowKey)), row = rows[index];
    if (keys.shiftKey) {
      if (row) chooseTo(index);
      return true;
    }
    if (isApplePlatform() ? keys.metaKey : keys.ctrlKey) {
      if (!ids.size || row?.key !== rowKey) return false;
      toggle(row);
      return true;
    }
    if (keys.metaKey || keys.ctrlKey) return false;
    from.current = row?.key ?? null;
    clear();
    return false;
  });

  const onKeyDown = useStableCallback((event: KeyboardEvent<HTMLElement>) => {
    const target = event.target as HTMLElement;
    if (!enabled || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || !target.matches("[data-list-row]")) return;
    const index = at(target.dataset.rowKey);
    if (event.key === " " && !event.shiftKey && index >= 0) {
      event.preventDefault();
      toggle(rows[index]!);
      return;
    }
    if (!event.shiftKey || (event.key !== "ArrowDown" && event.key !== "ArrowUp")) return;
    event.preventDefault();
    const elements = [...event.currentTarget.querySelectorAll<HTMLElement>("[data-list-row]")];
    const step = event.key === "ArrowDown" ? 1 : -1;
    let next = elements.indexOf(target) + step;
    while (elements[next] && at(elements[next]!.dataset.rowKey) < 0) next += step;
    const element = elements[next];
    if (!element) return;
    const to = at(element.dataset.rowKey);
    if (!ids.size) from.current = rows[index < 0 ? to : index]!.key;
    chooseTo(to);
    element.focus({ preventScroll: true });
    scrollIntoScroller(element, "nearest");
  });
  /** E on one of several: for all of them. */
  const sessionArchive = useSessionArchive();
  const archiveAll = () => {
    if (chosen.every((chat) => chat.own)) void sessionArchive.archive(chosen.map((chat) => chat.id));
  };
  /** And F. */
  const { chats: needs } = useNeedsYouChats();
  const flagAll = () => {
    if (chosen.every((chat) => chat.own)) void flagOrUnflag(chosen, needs);
  };
  const forAll = (act: () => void) => (id: string) => {
    if (chosen.length < 2 || !ids.has(id)) return false;
    act();
    return true;
  };
  const archive = useStableCallback(forAll(archiveAll));
  const flag = useStableCallback(forAll(flagAll));
  // Escape, E and F wherever the focus is, as a click with Shift leaves it where it was, such as on the link of the row clicked
  // before: but where a key is text, and on a row of the list itself, which answers E and F. What uses Escape itself says so.
  const onKey = useStableCallback((event: globalThis.KeyboardEvent) => {
    if (event.defaultPrevented || document.querySelector("[role=dialog],[role=alertdialog],[role=menu]")) return;
    const key = event.key.toLowerCase(), target = event.target instanceof Element ? event.target : null;
    const act = key === "escape" ? clear : event.altKey || event.ctrlKey || event.metaKey || target?.closest("input,textarea,select,[contenteditable]") || target?.matches("[data-list-row]") ? null : key === "e" ? archiveAll : key === "f" ? flagAll : null;
    if (!act) return;
    event.preventDefault();
    act();
  });
  const some = ids.size > 0;
  useEffect(() => {
    if (!some) return;
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [some, onKey]);

  return { chats: chosen, ids, choose, clear, archive, flag, onKeyDown };
}

/** What can be done with them besides moving. */
function useChosenActions({ chats }: Chosen) {
  const sessionArchive = useSessionArchive();
  const { chats: needs } = useNeedsYouChats();
  const due = chats.filter((chat) => isDue(needs.get(chat.id))), own = chats.every((chat) => chat.own);
  return {
    flagged: allFlagged(chats, needs),
    flag: () => void flagOrUnflag(chats, needs),
    /** Null where none of them needs the user now. */
    snooze: due.length ? (until: Date) => void snoozeChats(due, until) : null,
    /** Null but where all of them are snoozed. */
    back: chats.length && chats.every((chat) => needs.get(chat.id)?.snoozedUntil) ? () => void bringBack(chats) : null,
    // Archived, they leave the list, and with it the choice; those that ask first stay until they are.
    archive: () => void sessionArchive.archive(chats.map((chat) => chat.id)),
    /** Why they aren't archived or flagged together: a teammate's chat is archived for its reader alone, and is never flagged. */
    keeps: own ? null : "Archive a teammate's chat in its own menu.",
    others: own ? null : "You can flag only your own chats.",
  };
}

/** What stands over the list while chats are chosen: in its head's line and as high as it (`ChatsHead`), so that no row
 * moves or goes out of sight, and filled as the chosen rows are. */
export function ChosenBar({ chosen }: { chosen: Chosen }) {
  const { flagged, flag, snooze, archive, keeps, others } = useChosenActions(chosen);
  const { chats, clear } = chosen;
  const [snoozing, setSnoozing] = useState(false);
  return (
    <div role="region" aria-label="Selected chats" className={cn("@container/chosen flex h-7 min-w-0 items-center gap-0.5 rounded-md px-0.5", CHOSEN_FILL)}>
      <Button variant="ghost" size="icon-xs" aria-label="Deselect all" title="Deselect all" onClick={clear}>
        <X />
      </Button>
      <span role="status" className="min-w-0 flex-1 truncate text-xs font-medium tabular-nums">
        {chats.length}
        {/* The narrowest sidebar has room for the number. */}
        <span className="@max-[15.5rem]/chosen:sr-only"> selected</span>
      </span>
      <span title={others ?? (flagged ? "Unflag" : "Flag")} className="flex shrink-0">
        <Button variant="ghost" size="icon-xs" aria-label={flagged ? "Unflag" : "Flag"} disabled={!!others} onClick={flag}>
          {flagged ? <FlagOff /> : <Flag />}
        </Button>
      </span>
      {snooze ? (
        <SnoozeMenu
          open={snoozing}
          onOpenChange={setSnoozing}
          onSnooze={snooze}
          trigger={
            <Button variant="ghost" size="icon-xs" aria-label="Snooze" title="Snooze">
              <Clock />
            </Button>
          }
        />
      ) : null}
      <span title={keeps ?? "Archive"} className="flex shrink-0">
        <Button variant="ghost" size="icon-xs" aria-label="Archive" disabled={!!keeps} onClick={archive}>
          <Archive />
        </Button>
      </span>
      <ChatsFolderMenu
        chats={chats}
        onMoved={clear}
        side="bottom"
        trigger={
          <Button variant="ghost" size="xs" aria-label="Move to folder" title="Move to folder">
            <FolderInput />
            Move
          </Button>
        }
      />
    </div>
  );
}

/** The menu of a chosen chat's row while others are chosen with it: it is theirs too. */
export function ChosenMenu({ label, open, onOpenChange, onActiveChange }: { label: string; open: boolean; onOpenChange: (open: boolean) => void; onActiveChange: (active: boolean) => void }) {
  const { chosen } = useRows();
  // What it says stays while it closes, when nothing may be chosen any more.
  const held = useRef(chosen);
  if (chosen && chosen.chats.length > 1) held.current = chosen;
  const shown = held.current ?? { chats: NO_CHATS, clear: () => {} };
  const { flagged, flag, snooze, back, archive, keeps, others } = useChosenActions(shown);
  useEffect(() => {
    onActiveChange(open);
  }, [open, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  return (
    <RowMenu
      open={open}
      onOpenChange={onOpenChange}
      label={`Actions for ${countChats(shown.chats.length)}`}
      trigger={
        <button type="button" tabIndex={-1} aria-label={label} data-row-menu-button="" onClick={(event) => event.stopPropagation()} onKeyDown={(event) => event.stopPropagation()} className={HOVER_BUTTON}>
          <MoreHorizontal />
        </button>
      }
    >
      <MenuCaption>{countChats(shown.chats.length)}</MenuCaption>
      <ChatsFolderChoices chats={shown.chats} onMoved={shown.clear} />
      <MenuItem icon={flagged ? <FlagOff /> : <Flag />} shortcut="F" reason={others} onSelect={flag}>
        {flagged ? "Unflag" : "Flag"}
      </MenuItem>
      {snooze ? <SnoozeSub onSnooze={snooze} onDone={() => onOpenChange(false)} /> : null}
      {back ? (
        <MenuItem icon={<BellRing />} onSelect={back}>
          Bring back now
        </MenuItem>
      ) : null}
      <MenuItem icon={<Archive />} shortcut="E" reason={keeps} onSelect={archive}>
        Archive
      </MenuItem>
    </RowMenu>
  );
}
