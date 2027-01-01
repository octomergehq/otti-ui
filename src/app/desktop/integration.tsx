/**
 * The web app's side of the desktop app: what it starts with, and what it does when the app asks
 * (the tray, a notification, the app menu or a deep link opens a chat, New Chat or Settings).
 */
import { useEffect, useRef } from "react";
import { useNavigate } from "@richie-router/react";
import { queryClient } from "@/api/client";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { selectTodo } from "@/app/todos/details";
import { toast } from "@/components/ui/toast";
import { frontendRelease } from "@/platform-lib/frontend-release";
import { AGENT_NOTIFICATION_LINK_PARAM } from "../../../shared/agent-notifications";
import { followSignIn } from "./after-sign-in";
import { desktop, REQUIRED_BRIDGE_VERSION, type DesktopEvent, type SignInState } from "./bridge";
import { onBackFromBrowser } from "./browser-only";
import { desktopSession } from "./session";
import { desktopState, onDesktopEvent, startDesktopState, useDesktopAccount, useDesktopSignIn } from "./state";

/** Before the first render, inside the desktop app only: marks the page for the app's window (its title bar), and
 * reads what the app knows. */
export function startDesktopIntegration(): void {
  if (!desktop) return;
  const root = document.documentElement;
  root.classList.add("otti-desktop");
  // The platform's class at once, so the macOS title bar's room is there from the first paint; the app confirms it.
  if (/Macintosh|Mac OS X/.test(navigator.userAgent)) root.classList.add("otti-desktop-darwin");
  void startDesktopState().then(() => {
    const info = desktopState().info;
    if (!info) return;
    root.classList.remove("otti-desktop-darwin", "otti-desktop-win32", "otti-desktop-linux");
    root.classList.add(`otti-desktop-${info.platform}`);
    // A fork's own UI is built from its own source: it never matches the server's revision, so it doesn't reload
    // itself to catch up with the server's web app.
    if (info.ui.kind === "local") frontendRelease()?.stop();
    if (info.bridgeVersion < REQUIRED_BRIDGE_VERSION)
      toast("Update the desktop app", { tone: "error", description: "This version of the app is older than this server's web app needs. Update it to use everything here." });
  });
}

/** The chat search's own shortcut (⌘⇧F, Ctrl+Shift+F), which the app menu's Find sends to the page. */
function openConversationSearch() {
  const apple = /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent);
  window.dispatchEvent(new KeyboardEvent("keydown", { key: "F", code: "KeyF", shiftKey: true, metaKey: apple, ctrlKey: !apple, bubbles: true, cancelable: true }));
}

/** The approved sign-in after which the account was last read again. */
let rereadFor: SignInState | null = null;

/** Follows the app's account and events while the web app runs inside it. Renders nothing. */
export function DesktopIntegration() {
  const navigate = useNavigate();
  const account = useDesktopAccount();
  const signIn = useDesktopSignIn();
  // The session's person: none while the sign-in can't show the chats either.
  const userId = desktopSession(account)?.user.id ?? null;
  const previousUser = useRef<string | null | undefined>(undefined);

  // The session follows the app's sign-in. Another person (or none) drops what the page read for the previous one; the
  // session's own query stays, so the pages that read it see the change at once.
  useEffect(() => {
    if (account === null) return;
    if (previousUser.current !== undefined && previousUser.current !== userId)
      queryClient.removeQueries({ predicate: (query) => !(query.queryKey[0] === "auth" && query.queryKey[1] === "session") });
    previousUser.current = userId;
    queryClient.setQueryData(["auth", "session"], desktopSession(account));
  }, [account, userId]);

  // A sign-in approved here may have added what the server refused the page's account for: read the account again,
  // once for each approval (the page shows the app's sign-in again, with this component, when it is still refused).
  useEffect(() => {
    if (signIn.state !== "approved" || rereadFor === signIn) return;
    rereadFor = signIn;
    if (queryClient.getQueryState(["getCurrentUser"])?.status === "error") void queryClient.resetQueries({ queryKey: ["getCurrentUser"], exact: true });
  }, [signIn]);

  // What the person did in the browser may have changed what the page shows, such as a connection made there.
  useEffect(() => onBackFromBrowser(() => void queryClient.invalidateQueries()), []);

  // What starts by itself once the person signed in.
  useEffect(() => followSignIn(signIn), [signIn]);

  useEffect(
    () =>
      onDesktopEvent((event: DesktopEvent) => {
        if (event.type === "navigate") {
          const to = event.to;
          // A to-do of the app's menu or of a notification: its chat shows it as when it is selected in Needs you.
          if (to.view === "session" && to.todoId) selectTodo(to.todoId);
          if (to.view === "session")
            void navigate({ to: APP_ROUTE_PATHS.workspaceChat, params: { sessionId: to.sessionId }, search: to.notificationId ? { [AGENT_NOTIFICATION_LINK_PARAM]: to.notificationId } : undefined });
          else if (to.view === "new-chat") void navigate({ to: APP_ROUTE_PATHS.newChat });
          else if (to.view === "settings") void navigate({ to: APP_ROUTE_PATHS.settingsThisComputer, ...(to.section === "about" ? { hash: "about" } : {}) });
          else void navigate({ to: APP_ROUTE_PATHS.home });
        } else if (event.type === "command") {
          if (event.command === "new-chat") void navigate({ to: APP_ROUTE_PATHS.newChat });
          else if (event.command === "settings") void navigate({ to: APP_ROUTE_PATHS.settingsThisComputer });
          else if (event.command === "find") openConversationSearch();
          else if (event.command === "reload-data") void queryClient.invalidateQueries();
        }
      }),
    [navigate],
  );
  return null;
}
