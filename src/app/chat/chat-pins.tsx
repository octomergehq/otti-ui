/**
 * The pinned messages of the transcript on screen (shared/chat-pins.ts): which messages it marks, and pinning and
 * unpinning one from its menu, for whoever works in the chat. The Pinned list is chat-sidebar/pinned-tab.tsx.
 */
import { createContext, useContext, useLayoutEffect, useMemo } from "react";
import { Pin } from "lucide-react";
import { cn } from "@/lib/utils";
import type { ChatPin } from "../../../shared/chat-pins";
import { useOptionalChatSidePanel } from "./chat-side-panel";

export type ChatPinsValue = {
  /** The pinned messages, by their items' IDs. */
  pinned: ReadonlySet<string>;
  /** Pins a message, or unpins it; absent where the reader can't. */
  setPinned?: (itemId: string, pinned: boolean) => void;
};

/** Provided around a transcript by what shows the chat. Its own context: a pin renders only what shows pins. */
export const ChatPinsContext = createContext<ChatPinsValue>({ pinned: new Set() });

export const useChatPins = () => useContext(ChatPinsContext);

/** A chat's pins as its transcript reads them: the same value until one changes, however often the chat is read again. */
export function useChatPinsValue(pins: readonly ChatPin[] | undefined, setPinned?: ChatPinsValue["setPinned"]): ChatPinsValue {
  const key = (pins ?? []).map((pin) => pin.itemId).join("\n");
  return useMemo(() => ({ pinned: new Set(key ? key.split("\n") : []), ...(setPinned ? { setPinned } : {}) }), [key, setPinned]);
}

/** The chat on the page tells its sidebar, its modal and its header's menu which messages are pinned, before it is
 * painted, and that it has gone when it goes (`reportPins`). */
export function useReportedPins(pins: readonly ChatPin[] | undefined) {
  const reportPins = useOptionalChatSidePanel()?.reportPins;
  const key = JSON.stringify(pins ?? []);
  useLayoutEffect(() => {
    reportPins?.(JSON.parse(key) as ChatPin[]);
  }, [key, reportPins]);
  useLayoutEffect(() => () => reportPins?.(null), [reportPins]);
}

/** Over a pinned message, on the side the message is on, beside its writer's name where it has one. Nothing over any other. */
export function PinnedMark({ itemId, className }: { itemId: string; className?: string }) {
  if (!useChatPins().pinned.has(itemId)) return null;
  return (
    <p className={cn("flex items-center gap-1 text-xs font-medium text-muted-foreground", className)}>
      <Pin aria-hidden="true" className="size-3 fill-current" />
      Pinned
    </p>
  );
}
