import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { BellOff, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { acquireChatSessionClient, chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { MenuItem, MenuSeparator, useMenuSurface } from "@/app/sidebar/menu";
import type { ChatSession } from "../../../shared/chat-session";

/** Mute chat, as the chat's menu shows it at every width: nothing of the chat and its sub-agents reaches the user by email
 * or on their phones. */
type ChatMute = {
  /** The chat is still loading, or could not be read. */
  status: "loading" | "error" | "ready";
  muted: boolean;
  toggle: () => void;
  /** The last write's failure; the chat's own error banner says it too. */
  error: string | null;
};

/**
 * Mute chat read and changed through the chat's own client: its serialized optimistic writes, revision checks and
 * rollback. Nothing here connects or disconnects the transport owned by the open chat. An unopened chat has none that keeps
 * it current, so the chat is read again while its menu shows the switch.
 */
function useChatMute(sessionId: string): ChatMute {
  const query = api.getChatSession.useQuery({ ...chatSessionQueryOptions(sessionId), refetchInterval: 5_000 });
  const session = query.data?.status === 200 ? (query.data.payload as ChatSession) : null;
  const loaded = session !== null;
  // One client per chat for as long as it shows; the registry hands the open chat's own.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const client = useMemo(() => (session ? acquireChatSessionClient({ sessionId, session }) : null), [sessionId, loaded]);
  const [error, setError] = useState<string | null>(null);
  const muted = useSyncExternalStore(
    useCallback((listener: () => void) => client?.subscribe(listener) ?? (() => {}), [client]),
    () => client?.getState().muted ?? session?.muted ?? false,
    () => session?.muted ?? false,
  );
  useEffect(() => {
    if (client && session) client.syncSession(session);
  }, [client, session]);
  useEffect(() => client?.onError(setError), [client]);
  const toggle = useCallback(() => {
    if (!client) return;
    setError(null);
    client.setMuted(!client.getState().muted);
  }, [client]);
  return { status: client ? "ready" : query.isError ? "error" : "loading", muted, toggle, error };
}

/** Mounted only inside an open menu: sidebar rows don't load every transcript.
 * Nothing at all, not even its separator, where the installation tells nobody
 * anything, by email or on a phone. It renders as the menu around it does: a
 * dropdown's item, or a sheet's (src/app/sidebar/menu.tsx). */
export function ChatMuteMenuItem({ sessionId }: { sessionId: string }) {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const installation = settings.data?.payload.installation;
  if (installation && !installation.email && !installation.push) return null;
  return (
    <>
      <MenuSeparator />
      <ChatMuteSwitch sessionId={sessionId} />
    </>
  );
}

function ChatMuteSwitch({ sessionId }: { sessionId: string }) {
  const surface = useMenuSurface();
  const { status, muted, toggle, error } = useChatMute(sessionId);
  // Until it is known whether the chat is muted, the item stands there and can't be used.
  if (status !== "ready")
    return (
      <MenuItem disabled icon={status === "error" ? <BellOff /> : <Loader2 className="animate-spin" />}>
        Mute chat
      </MenuItem>
    );
  const body = (
    <>
      <BellOff />
      <span className="flex-1">Mute chat</span>
      {/* One item handles pointer and keyboard input; the switch is purely visual. */}
      <span
        aria-hidden="true"
        className={cn("inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent shadow-sm transition-colors", muted ? "bg-primary" : "bg-input")}
      >
        <span className={cn("block h-4 w-4 rounded-full bg-background shadow-lg transition-transform", muted ? "translate-x-4" : "translate-x-0")} />
      </span>
    </>
  );
  return (
    <>
      {surface === "sheet" ? (
        // A sheet's switch stays open as the dropdown's does: it toggles in place.
        <button
          type="button"
          role="menuitemcheckbox"
          aria-label="Mute chat"
          aria-checked={muted}
          onClick={toggle}
          className="flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-[15px] hover:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground"
        >
          {body}
        </button>
      ) : (
        <DropdownMenuItem
          role="menuitemcheckbox"
          aria-label="Mute chat"
          aria-checked={muted}
          onSelect={(event) => {
            event.preventDefault();
            toggle();
          }}
        >
          {body}
        </DropdownMenuItem>
      )}
      {error ? <p role="alert" className="px-2 py-1.5 text-xs text-destructive">{error}</p> : null}
    </>
  );
}
