/**
 * Pinned: the chat's pinned messages, the newest first, each with who wrote it, when, and its first words as plain text.
 * A row leads to its message in the transcript (`onShow`), and is its link, so that it opens in a tab of its own too. A
 * message the chat has left behind, by going on from an earlier one, keeps its row, dimmed: the transcript shows it on
 * the branch it is on.
 *
 * It is the sidebar's tab on a large desktop and the modal's on a phone (`ChatSidebarTabs`), and below a large desktop a
 * dialog (`PinnedDialog`). The chat's menu leads to it where the page has no sidebar (`PinnedMenuItem`). Which messages
 * are pinned comes with the chat (`pins`); what their rows say is read when the list shows, from the owner's, the team's
 * or the public routes, as the reader reads the chat (`ChatAccessContext`).
 */
import { useEffect, useMemo } from "react";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { Bot, Pin, RefreshCw } from "lucide-react";
import { MenuItem } from "@/app/sidebar/menu";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import type { ChatPin, ChatPinnedMessage, ChatPinnedMessages } from "../../../../shared/chat-pins";
import { readJsonResponse } from "../../../../shared/http-response";
import { useChatAccess, type ChatAccess } from "../chat-access";
import { AGENT_LABEL, agentMessageText, messageWriter, sentMessageText } from "../message-preview";
import { formatConversationTimestamp } from "../utils";
import { ChatSidebarBody, ChatSidebarHead } from "./chat-sidebar-head";
import { SidebarTabDialog } from "./tab-dialog";

export type PinnedTabProps = {
  sessionId: string;
  pins: readonly ChatPin[];
  /** A message's address, for a row's link; null where the chat has none. */
  hrefOf: (itemId: string) => string | null;
  /** Shows the message in the transcript. */
  onShow: (itemId: string) => void;
};

/** How often a list that lacks a pinned message is read again, and at most how many times. */
const REREAD_MS = 400;
const REREADS = 8;

/** What the rows say, read again when a message is pinned or unpinned: a message itself never changes. A list read while
 * a pin was still on its way to the server lacks its message, and is read again until it has it. */
function usePinnedMessages(sessionId: string, access: ChatAccess, pins: readonly ChatPin[]) {
  const basePath = access.readOnly ? access.basePath : "/api/sessions";
  const ids = pins.map((pin) => pin.itemId).sort().join("\n");
  const lacksOne = (messages: readonly ChatPinnedMessage[] | undefined) => !!messages && pins.some((pin) => !messages.some((message) => message.itemId === pin.itemId));
  return useQuery({
    queryKey: ["chatPinnedMessages", basePath, sessionId, ids],
    queryFn: async ({ signal }) => {
      const response = await fetch(`${basePath}/${encodeURIComponent(sessionId)}/pins`, { signal, credentials: "same-origin" });
      if (!response.ok) throw new Error("The pinned messages could not be loaded.");
      return (await readJsonResponse<ChatPinnedMessages>(response)).messages;
    },
    placeholderData: keepPreviousData,
    staleTime: (query) => (lacksOne(query.state.data) ? 0 : Number.POSITIVE_INFINITY),
    refetchInterval: (query) => (lacksOne(query.state.data) && query.state.dataUpdateCount < REREADS ? REREAD_MS : false),
    retry: 1,
  });
}

function PinnedRow({ message, detached, href, sessionId, onShow }: { message: ChatPinnedMessage; detached: boolean; href: string | null; sessionId: string; onShow: (itemId: string) => void }) {
  const access = useChatAccess();
  const writer = message.role === "assistant" ? { name: AGENT_LABEL, agent: false } : messageWriter(message, access);
  const text = useMemo(() => (message.role === "assistant" ? agentMessageText(message.text) : sentMessageText(message.text, sessionId)), [message, sessionId]);
  const stamp = formatConversationTimestamp(message.time);
  return (
    <li>
      <a
        href={href ?? `#${message.itemId}`}
        title={detached ? "The chat went on from an earlier message, so this one is no longer part of it" : undefined}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey || event.button !== 0) return;
          event.preventDefault();
          onShow(message.itemId);
        }}
        className={cn(
          "block rounded-md px-2.5 py-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
          detached && "opacity-60 hover:opacity-100 focus-visible:opacity-100",
        )}
      >
        <span className="flex items-baseline justify-between gap-3 text-xs">
          <span className="min-w-0 truncate font-semibold text-foreground">
            {writer.agent ? <Bot aria-label="Agent" className="mr-1 inline size-3.5 align-[-3px]" /> : null}
            {writer.name}
          </span>
          {stamp ? <time dateTime={message.time} className="shrink-0 tabular-nums text-muted-foreground">{stamp}</time> : null}
        </span>
        <span className="mt-0.5 line-clamp-2 whitespace-pre-line text-[13px] leading-5 text-slate-600 [overflow-wrap:anywhere] dark:text-slate-300">{text}</span>
      </a>
    </li>
  );
}

/** A row's place until the rows are read. */
const RowPlaceholder = () => (
  <li aria-hidden="true" className="space-y-2 px-2.5 py-3">
    <div className="h-2.5 w-24 rounded bg-muted" />
    <div className="h-2.5 w-4/5 rounded bg-muted" />
  </li>
);

export function PinnedTab({ sessionId, pins, hrefOf, onShow }: PinnedTabProps) {
  const query = usePinnedMessages(sessionId, useChatAccess(), pins);
  // A message unpinned a moment ago leaves the list at once, before the list is read again.
  const known = new Map(pins.map((pin) => [pin.itemId, pin]));
  const messages = query.data?.filter((message) => known.has(message.itemId));
  return (
    <>
      <ChatSidebarHead title="Pinned messages" />
      <ChatSidebarBody>
        {query.isError && !messages ? (
          <div role="alert" className="flex flex-col items-start gap-2 px-3.5 py-4 text-sm text-muted-foreground">
            <p>{query.error.message}</p>
            <Button variant="outline" size="sm" disabled={query.isFetching} onClick={() => void query.refetch()}>
              <RefreshCw className={cn("size-3.5", query.isFetching && "animate-spin motion-reduce:animate-none")} aria-hidden="true" />
              Retry
            </Button>
          </div>
        ) : (
          <ul aria-label="Pinned messages" aria-busy={!messages} className="flex flex-col gap-0.5 p-1.5">
            {messages
              ? messages.map((message) => (
                  <PinnedRow key={message.itemId} message={message} detached={!!known.get(message.itemId)?.detached} href={hrefOf(message.itemId)} sessionId={sessionId} onShow={onShow} />
                ))
              : pins.map((pin) => <RowPlaceholder key={pin.itemId} />)}
          </ul>
        )}
      </ChatSidebarBody>
    </>
  );
}

/** Pinned messages… in the chat's menu, with how many there are: on a phone and wherever the page has no sidebar. */
export function PinnedMenuItem({ pins, onSelect }: { pins: readonly ChatPin[]; onSelect: () => void }) {
  return (
    <MenuItem icon={<Pin />} onSelect={onSelect}>
      <span className="flex items-center gap-2">
        Pinned messages…
        <span className="ml-auto text-xs tabular-nums text-muted-foreground">{pins.length}</span>
      </span>
    </MenuItem>
  );
}

/**
 * The Pinned tab where the chat's sidebar isn't: the same list in a dialog. Choosing a message closes it and shows the
 * message, and so it closes once nothing is pinned any more; then it gives the focus back (`returnFocus`) to the menu it
 * was opened from.
 */
export function PinnedDialog({ onClose, returnFocus, onShow, ...tab }: PinnedTabProps & { onClose: () => void; returnFocus?: () => void }) {
  const none = !tab.pins.length;
  useEffect(() => {
    if (none) onClose();
  }, [none, onClose]);
  return (
    <SidebarTabDialog
      contentSized
      onClose={onClose}
      onCloseAutoFocus={(event) => {
        event.preventDefault();
        returnFocus?.();
      }}
    >
      <PinnedTab
        {...tab}
        onShow={(itemId) => {
          onClose();
          onShow(itemId);
        }}
      />
    </SidebarTabDialog>
  );
}
