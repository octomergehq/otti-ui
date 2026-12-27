/**
 * A link into a chat's transcript (shared/transcript-link.ts): `?item=<id>` or `?call=<toolCallId>` in the chat's
 * address, as the session table's timeline opens what started a run, or a wait. The chat page reads it as it opens, or
 * when a link to the open chat is followed, and takes it out of the address, so that a reload or Back shows the chat
 * as it was left; the transcript then shows what it names (`ChatUI`'s `link`, as the rail's marks are shown).
 */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "@richie-router/react";
import { addressWith, replaceAddress } from "@/app/replace-address";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { readerSessionPath } from "../../../shared/public-sessions";
import { readTranscriptLink, transcriptLinkSearch, TRANSCRIPT_LINK_KINDS, type TranscriptLink } from "../../../shared/transcript-link";
import type { ChatAccess } from "./chat-access";

/** A link to show; `navigation` changes with every link followed, so the same one can be shown again. */
export type TranscriptLinkRequest = TranscriptLink & { navigation: number };

const NO_LINK = Object.fromEntries(TRANSCRIPT_LINK_KINDS.map((kind) => [kind, null]));

/** The link the chat's address names, once each time one is followed. */
export function useTranscriptLink(): TranscriptLinkRequest | null {
  const searchStr = useLocation().searchStr;
  const [request, setRequest] = useState<TranscriptLinkRequest | null>(null);
  const sequence = useRef(0);
  useEffect(() => {
    const link = readTranscriptLink(searchStr);
    if (!link) return;
    setRequest({ ...link, navigation: ++sequence.current });
    replaceAddress(addressWith(NO_LINK));
  }, [searchStr]);
  return request;
}

/** Shows an item of the chat on this page, as following its link does: brought into view with the rail's pulse, what
 * folds it opened, and loaded first where it isn't. The chat reads it from the address, so a dialog of the page's header
 * asks for it as its sidebar does. */
export function showTranscriptItem(itemId: string) {
  replaceAddress(addressWith({ ...NO_LINK, ...transcriptLinkSearch({ kind: "item", id: itemId }) }));
}

/**
 * The link of one item of a transcript, which a message's Copy reference copies: its chat's address as its reader
 * opens the chat (its owner's chat in a branch or in Chats, a team's page of a shared session, a published
 * conversation's page) with `?item=<id>`. Followed, it opens the chat at the item; otti's conversation commands that
 * take a node read the session and the node from it alone (`sessionLinkTarget`). Null when the chat has no address.
 */
export function transcriptItemHref(
  origin: string,
  access: ChatAccess,
  chat: { sessionId: string; projectId?: string; branchName?: string },
  itemId: string,
): string | null {
  const path = access.readOnly
    ? readerSessionPath(access.team, chat.sessionId)
    : chat.projectId && chat.branchName
      ? resolveRoutePath(APP_ROUTE_PATHS.branchChat, { projectId: chat.projectId, branchName: chat.branchName, sessionId: chat.sessionId })
      : resolveRoutePath(APP_ROUTE_PATHS.workspaceChat, { sessionId: chat.sessionId });
  return path ? `${origin}${path}?${new URLSearchParams(transcriptLinkSearch({ kind: "item", id: itemId }))}` : null;
}
