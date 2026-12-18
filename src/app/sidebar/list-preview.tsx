/**
 * Latest's preview, through the list: Preview in a row's menu reads through the user's own conversations the
 * list shows, in its order (grouped, filtered and paged as the list is), one at a time, in a dialog. It keeps that
 * sequence while it is open; each chat shows what the list last held of it, also once the list no longer holds it
 * (a seen chat under the Unseen filter), and "n new" takes in what the list shows now.
 */
import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { navigateToChatSession } from "@/app/chat/session-navigation";
import { LatestPreview } from "@/app/components/latest-preview";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import type { SessionTarget } from "../../../shared/session-target";
import type { OwnListSession } from "./list-data";

/** What opened the preview: a row's menu button, its row, and where that row is in the list. */
type PreviewOpener = { button: HTMLElement | null; row: HTMLElement | null; rowKey: string | null; tree: HTMLElement | null };

type PreviewSequence = {
  ids: string[];
  rows: ReadonlyMap<string, OwnListSession>;
  index: number;
  opener: PreviewOpener;
};

function openerOf(button: HTMLElement | null): PreviewOpener {
  const row = button?.closest<HTMLElement>("[data-list-row]") ?? null;
  return { button, row, rowKey: row?.dataset.rowKey ?? null, tree: row?.closest<HTMLElement>('[role="tree"]') ?? null };
}

/**
 * Where the focus goes back when the preview closes: the row it was opened from, as a row's menu gives it back
 * to its row (RowMenu). On desktop the menu's button is out of the tab order and hides again once the menu is closed,
 * so it can't take the focus; on a phone, where it always shows, it does. A row the list no longer has (its chat left
 * a filtered list) hands it on to the row of the same key, if the list shows that again, else to the list's tab stop.
 * A list the preview emptied (its last match was the chat previewed under a filter) has no row: the focus goes to
 * what the empty list offers, Clear filters, else to the filter that is on.
 */
function returnTarget(opener: PreviewOpener, phone: boolean): HTMLElement | null {
  if (phone && opener.button?.isConnected) return opener.button;
  // The row's menu has left since (a row mounts it only while it shows): its plain button is in its place.
  const button = phone && opener.row?.isConnected ? opener.row.querySelector<HTMLElement>("[data-row-menu-button]") : null;
  if (button) return button;
  if (opener.row?.isConnected) return opener.row;
  if (!opener.tree?.isConnected) return null;
  const rows = [...opener.tree.querySelectorAll<HTMLElement>("[data-list-row]")];
  const row = rows.find((candidate) => opener.rowKey !== null && candidate.dataset.rowKey === opener.rowKey) ?? rows.find((candidate) => candidate.tabIndex === 0);
  if (row) return row;
  const surface = opener.tree.closest<HTMLElement>("[data-list-surface]");
  return surface?.querySelector<HTMLElement>("button") ?? surface?.parentElement?.querySelector<HTMLElement>('[aria-pressed="true"]') ?? null;
}

export function useListPreview({
  shown,
  sessions,
  ready,
  activeSessionId,
  onNavigate,
}: {
  /** The conversations the list shows, in its order. */
  shown: readonly OwnListSession[];
  /** Every session the list holds, sub-agents included. */
  sessions: readonly OwnListSession[];
  /** Not while the list still shows a previous filter's rows. */
  ready: boolean;
  activeSessionId?: string;
  onNavigate: () => void;
}): { open: (sessionId: string | null, opener: HTMLElement | null) => void; disabled: boolean; element: ReactNode } {
  const navigate = useNavigate();
  const phone = useSidebarLayout() === "phone";
  const [preview, setPreview] = useState<PreviewSequence | null>(null);
  const previewable = shown.length > 0 && ready;
  const rowById = useMemo(() => new Map(sessions.map((row) => [row.id, row])), [sessions]);
  const open = useCallback(
    (sessionId: string | null, opener: HTMLElement | null) => {
      if (!previewable) return;
      const ids = shown.map((chat) => chat.id);
      setPreview({ ids, rows: rowById, index: sessionId ? Math.max(0, ids.indexOf(sessionId)) : 0, opener: openerOf(opener) });
    },
    [previewable, shown, rowById],
  );
  // Keep what the list holds of the sequence's chats, also once it no longer does.
  const previewOpen = preview !== null;
  useEffect(() => {
    if (!previewOpen) return;
    setPreview((current) => {
      if (!current || [...rowById].every(([id, row]) => current.rows.get(id) === row)) return current;
      return { ...current, rows: new Map([...current.rows, ...rowById]) };
    });
  }, [previewOpen, rowById]);
  const chats = useMemo(() => (preview ? preview.ids.flatMap((id) => rowById.get(id) ?? preview.rows.get(id) ?? []) : []), [preview, rowById]);
  const added = useMemo(() => {
    if (!preview) return 0;
    const ids = new Set(preview.ids);
    return shown.filter((chat) => !ids.has(chat.id)).length;
  }, [preview, shown]);
  // Take in the chats the list shows now; the chat on screen stays where the list has it, or where it was.
  const update = () =>
    setPreview((current) => {
      if (!current) return current;
      const currentId = current.ids[current.index];
      const ids = shown.map((chat) => chat.id);
      let index = currentId ? ids.indexOf(currentId) : 0;
      if (index < 0 && currentId) {
        index = Math.min(current.index, ids.length);
        ids.splice(index, 0, currentId);
      }
      return { ...current, ids, index: Math.max(0, index), rows: new Map([...current.rows, ...rowById]) };
    });
  // A chat deleted from the preview leaves it: the next one shows, or the previous at the end; the last one closes it.
  const remove = (chatId: string) =>
    setPreview((current) => {
      if (!current) return current;
      const position = current.ids.indexOf(chatId);
      if (position < 0) return current;
      const ids = current.ids.filter((id) => id !== chatId);
      if (!ids.length) return null;
      const index = position < current.index || current.index >= ids.length ? Math.max(0, current.index - 1) : current.index;
      return { ...current, ids, index };
    });
  const openChat = (target: SessionTarget, sessionId: string) => {
    setPreview(null);
    onNavigate();
    navigateToChatSession(navigate, target, sessionId);
  };
  const family = useMemo(() => [...new Map([...(preview?.rows ?? []), ...rowById]).values()], [preview?.rows, rowById]);
  const close = useCallback(() => setPreview(null), []);
  const element =
    preview && chats.length ? (
      <LatestPreview
        chats={chats}
        index={preview.index}
        onIndexChange={(index) => setPreview((current) => (current ? { ...current, index } : current))}
        added={added}
        onUpdate={update}
        activeSessionId={activeSessionId}
        family={family}
        returnFocusTo={() => returnTarget(preview.opener, phone)}
        onOpenChat={openChat}
        onClose={close}
        onDeleted={remove}
      />
    ) : null;
  return { open, disabled: !previewable, element };
}
