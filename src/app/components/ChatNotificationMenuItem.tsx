import { useCallback, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { Bell, Loader2 } from "lucide-react";
import { api } from "@/api/client";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { acquireChatSessionClient, chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { MenuItem, MenuSeparator, useMenuSurface } from "@/app/sidebar/menu";
import type { ChatSession } from "../../../shared/chat-session";

/** A chat's "Notify me on completion", as the chat's menu shows it, at every width. */
export type ChatNotificationSetting = {
  /** False where the installation sends no email: nothing shows it then. */
  available: boolean;
  /** The chat is still loading, or could not be read. */
  status: "loading" | "error" | "ready";
  checked: boolean;
  toggle: () => void;
  /** The last write's failure; the chat's own error banner says it too. */
  error: string | null;
};

/**
 * The completion-email setting of a chat, read and changed through the chat's own client: its serialized optimistic
 * writes, revision checks and rollback. Nothing here connects or disconnects the transport owned by the open chat.
 * `refetchInterval` reads the chat again while something shows the setting: an unopened chat's menu has no live
 * transport to keep it current; the open chat's has.
 */
export function useChatNotificationSetting(sessionId: string, { refetchInterval }: { refetchInterval?: number } = {}): ChatNotificationSetting {
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const available = settings.data?.payload.installation?.email !== false;
  const query = api.getChatSession.useQuery({ ...chatSessionQueryOptions(sessionId, { enabled: available }), refetchInterval });
  const session = query.data?.status === 200 ? (query.data.payload as ChatSession) : null;
  const loaded = session !== null;
  // One client per chat for as long as it shows; the registry hands the open chat's own.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const client = useMemo(() => (session ? acquireChatSessionClient({ sessionId, session }) : null), [sessionId, loaded]);
  const [error, setError] = useState<string | null>(null);
  const checked = useSyncExternalStore(
    useCallback((listener: () => void) => client?.subscribe(listener) ?? (() => {}), [client]),
    () => client?.getState().sendEmailNotification ?? session?.sendEmailNotification ?? false,
    () => session?.sendEmailNotification ?? false,
  );
  useEffect(() => {
    if (client && session) client.syncSession(session);
  }, [client, session]);
  useEffect(() => client?.onError(setError), [client]);
  const toggle = useCallback(() => {
    if (!client) return;
    setError(null);
    client.setSendEmailNotification(!client.getState().sendEmailNotification);
  }, [client]);
  return { available, status: client ? "ready" : query.isError ? "error" : "loading", checked, toggle, error };
}

/** Mounted only inside an open menu: sidebar rows don't load every transcript.
 * Nothing at all, not even its separator, when the installation sends no
 * email. It renders as the menu around it does: a dropdown's item, or a
 * sheet's (src/app/sidebar/menu.tsx). */
export function ChatNotificationMenuItem({ sessionId, className }: { sessionId: string; className?: string }) {
  // An unopened chat has no live transport; refresh its setting while its menu is open.
  const setting = useChatNotificationSetting(sessionId, { refetchInterval: 5_000 });
  if (!setting.available) return null;
  return (
    <>
      <MenuSeparator />
      <ChatNotificationMenuEntry setting={setting} className={className} />
    </>
  );
}

function ChatNotificationMenuEntry({ setting, className }: { setting: ChatNotificationSetting; className?: string }) {
  if (setting.status !== "ready") {
    return (
      <MenuItem className={className} disabled icon={setting.status === "error" ? <Bell /> : <Loader2 className="animate-spin" />}>
        {setting.status === "error" ? "Notifications unavailable" : "Loading notifications…"}
      </MenuItem>
    );
  }
  return <NotificationSwitch setting={setting} className={className} />;
}

function NotificationSwitch({ setting, className }: { setting: ChatNotificationSetting; className?: string }) {
  const surface = useMenuSurface();
  const { checked, toggle, error } = setting;
  const body = (
    <>
      <Bell />
      <span className="flex-1">Notify me on completion</span>
      {/* One item handles pointer and keyboard input; the switch is purely visual. */}
      <span
        aria-hidden="true"
        className={cn("inline-flex h-5 w-9 shrink-0 items-center rounded-full border-2 border-transparent shadow-sm transition-colors", checked ? "bg-primary" : "bg-input")}
      >
        <span className={cn("block h-4 w-4 rounded-full bg-background shadow-lg transition-transform", checked ? "translate-x-4" : "translate-x-0")} />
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
          aria-label="Notify me on completion"
          aria-checked={checked}
          onClick={toggle}
          className={cn("flex min-h-11 w-full cursor-pointer items-center gap-3 rounded-md px-3 py-2 text-left text-[15px] hover:bg-muted [&_svg]:size-4 [&_svg]:text-muted-foreground", className)}
        >
          {body}
        </button>
      ) : (
        <DropdownMenuItem
          className={className}
          role="menuitemcheckbox"
          aria-label="Notify me on completion"
          aria-checked={checked}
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
