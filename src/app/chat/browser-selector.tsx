/**
 * The composer's browser menu: the browser this chat uses, with its stats
 * and what an agent is doing in it now; the account's other browsers, with
 * Use (this chat only); and Connect a browser. Its icon shows the browser's
 * state: connected, not responding, reconnecting, update required,
 * disconnected or none, as of a read the menu makes every few seconds, also
 * while the page is hidden, and again whenever it shows (browser-row.tsx
 * `browserPolling`).
 *
 * An existing chat reads its browser from `GET /sessions/:id/browser` and
 * switches it with `POST` there. New Chat has no chat yet: Use picks the
 * browser the chat is created with (`newChat`), the account's default until
 * then. Elsewhere (a launch link's composer) the menu shows the default and
 * offers no Use. The other browsers are read only while the menu is open.
 *
 * Each browser row ends in an actions slot outside anything that selects, as
 * the worker menu's rows do: Use, and the browser's settings.
 *
 * The chat browser's counts (open tabs, live sessions, port forwards) link to
 * their sections of Settings → Browser, which then shows this browser's
 * sessions and tabs (`?browser=` when it isn't the default; BrowserPage.tsx).
 *
 * Like the model picker, the menu stays in view in the composer
 * (popover-room.ts): the other browsers give way first when the room on its
 * side is short.
 *
 * The menu's state, its content and its dialogs are `useBrowserMenu`'s:
 * `BrowserSelector` shows them in a menu of its own, and the composer's
 * worker-and-browser chip, which in a narrow composer opens one menu for both,
 * as a section of that menu (worker-browser-selector.tsx).
 */
import { useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { AppWindow, ArrowRightLeft, Chromium, Layers, Loader2, MousePointerClick, PanelsTopLeft } from "lucide-react";
import { OTTI_COMMANDS } from "@ricsam/r5d-api/command-names";
import { api, queryClient, type client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Button } from "@/components/ui/button";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { CopyCommand } from "@/app/settings/settings-ui";
import { shortVersion } from "@/app/settings/machines/client-info";
import { MachineMenuEmpty, MachineMenuFooter, type MachineMenuLayout } from "@/app/components/connect-machine/MachineMenu";
import { lastSeenText } from "../../../shared/external-freshness";
import {
  BROWSER_DOT,
  BrowserRow,
  browserDisplayNames,
  browserName,
  browserPolling,
  browserQueryNow,
  browserRowState,
  chromeText,
  compareBrowserRows,
  platformText,
  sharedHostLabel,
  type BrowserRowState,
} from "./browser-row";
import { ConnectBrowserDialog } from "./connect-browser-dialog";
import { BrowserSettingsDialog } from "./browser-settings-dialog";
import { MachineSettingsButton } from "./worker-row";
import { usePopoverRoom } from "./popover-room";
import { inDesktop } from "@/app/desktop/bridge";
import { THIS_COMPUTER_NOTE, ThisComputerEmptyStart, ThisComputerMenuSection, useThisComputer } from "@/app/desktop/menus/this-computer";

export type BrowserView = Awaited<ReturnType<typeof client.getUserBrowser>>["payload"];

/** The query key of a chat's browser view. */
export const chatBrowserQueryKey = (sessionId: string) => ["getChatSessionBrowser", sessionId] as const;

/** What an agent's browser action in flight does, said to the person. */
const ACTIONS: Array<[RegExp, string]> = [
  [/^(mouse_click|drag)$/, "clicking in a tab"],
  [/^(move_mouse|hover)$/, "pointing in a tab"],
  [/^(keyboard|keyboard_type|form_input|edit_text|select_text|fill_secret)$/, "typing in a tab"],
  [/^(navigate|history)$/, "loading a page"],
  [/^(read_page|inspect|wait_for|events|diagnostics|capabilities|webmcp_list)$/, "reading a page"],
  [/^scroll$/, "scrolling a page"],
  [/^screenshot$/, "taking a screenshot"],
  [/^open_tab$/, "opening a tab"],
  [/^close_tab$/, "closing a tab"],
  [/^upload_/, "uploading files"],
  [/^get_download$/, "copying a download"],
  [/^export_page$/, "exporting a page"],
  [/^run_js$/, "running a script in a tab"],
  [/^profile$/, "profiling a tab"],
];
function actionText(action: string): string {
  return ACTIONS.find(([pattern]) => pattern.test(action))?.[1] ?? "working in the browser";
}
/** "2 s", "3 min": how long the action has run. */
function durationText(ageMs: number): string {
  const seconds = Math.max(0, Math.floor(ageMs / 1000));
  return seconds < 60 ? `${seconds} s` : `${Math.floor(seconds / 60)} min`;
}

/** One of the browser's counts, a link to its section of Settings → Browser (`section`, the section's id), showing
 * the sessions and tabs of `browserId` (null: the default's). `onNavigate` runs as the link is followed, to close the menu. */
function Tile({
  icon,
  value,
  small,
  label,
  section,
  browserId,
  onNavigate,
}: {
  icon: ReactNode;
  value: ReactNode;
  small?: ReactNode;
  label: string;
  section: "open-tabs" | "browser-sessions" | "port-forwards";
  browserId: string | null;
  onNavigate: () => void;
}) {
  return (
    <Link
      to={APP_ROUTE_PATHS.settingsBrowser}
      search={browserId ? { browser: browserId } : undefined}
      hash={section}
      onClick={onNavigate}
      title={`${label} in Settings → Browser`}
      className="min-w-0 rounded-[7px] border border-border px-2 py-1.5 outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring/50"
    >
      <div className="flex items-center gap-1.5 text-[13.5px] font-semibold leading-[18px] tabular-nums [&_svg]:size-[13px] [&_svg]:text-muted-foreground">
        {icon}
        {value}
        {small !== undefined ? <small className="text-[11px] font-medium text-muted-foreground">/ {small}</small> : null}
      </div>
      <div className="truncate text-[10.5px] text-muted-foreground">{label}</div>
    </Link>
  );
}

/** The browser this chat uses: its host name (`label` under it where another browser shares the host), where it runs, and why it can't be used now if it can't. `actions` at the end; `labelNote` after the name ("· this computer"). */
function CurrentBrowser({
  view,
  name,
  label,
  state,
  now,
  badge,
  actions,
  labelNote,
}: {
  view: BrowserView;
  name: string;
  label: string | null;
  state: BrowserRowState;
  now: number;
  badge: string;
  actions?: ReactNode;
  labelNote?: ReactNode;
}) {
  const seen = lastSeenText(view.heartbeatAt, now);
  const details = [platformText(view.hostInfo), chromeText(view), view.runningVersion ? shortVersion(view.runningVersion) : null].filter(Boolean).join(" · ");
  return (
    <div className="group/row relative flex items-start gap-[11px] px-2 pb-2.5 pt-2">
      <div className="relative grid size-[34px] shrink-0 place-items-center rounded-[9px] bg-muted text-foreground">
        <Chromium aria-hidden className="size-[18px]" />
        <span aria-hidden className={cn("absolute -bottom-0.5 -right-0.5 size-[9px] rounded-full ring-2 ring-popover", BROWSER_DOT[state])} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold leading-[17px]">
          <span className="truncate" title={view.label && view.label !== name ? `${name} (${view.label})` : name}>
            {name}
          </span>
          {labelNote ? <span className="shrink-0 text-[11px] font-normal text-muted-foreground">{labelNote}</span> : null}
          <span className="shrink-0 rounded-full bg-sky-500/15 px-1.5 text-[10.5px] font-semibold leading-[15px] text-sky-700 dark:text-sky-300">{badge}</span>
        </div>
        <div className="mt-px text-[11px] leading-[15px] text-muted-foreground">
          {/* Where another browser shares its host, its label tells it apart, before the line can truncate. */}
          {label ? <span className="font-mono">{label} · </span> : null}
          {state === "offline"
            ? `Disconnected${seen ? ` · ${seen}` : ""}`
            : state === "reconnecting"
              ? `Reconnecting${seen ? ` · ${seen}` : ""}`
              : state === "starting"
                ? "Connected · starting its Chrome…"
                : details}
          {state === "update" ? (
            <span className="text-destructive"> · update required</span>
          ) : state !== "offline" && state !== "reconnecting" && view.updateAvailable ? (
            <span className="text-amber-700 dark:text-amber-400"> · update available</span>
          ) : null}
        </div>
        {state === "stale" ? <div className="text-[11px] leading-[15px] text-amber-700 dark:text-amber-400">Not responding · {seen ?? "last seen unknown"}</div> : null}
        {view.selection === "default" && view.default && badge !== "Default" ? <div className="text-[11px] leading-[15px] text-muted-foreground">Your default browser</div> : null}
      </div>
      {actions ? <div className="flex shrink-0 items-center gap-1">{actions}</div> : null}
    </div>
  );
}

/** Where the browser menu reads its browser and what Use picks: a chat's, New Chat's choice, or the default. */
export interface BrowserMenuOptions {
  /** The chat whose browser this is; null in New Chat and other composers without a chat. */
  sessionId: string | null;
  /** New Chat's choice: the browser the chat is created with, null for the account's default. */
  newChat?: { browserId: string | null; onChange: (browserId: string | null) => void } | null;
}

/** The browser's chip, as its state shows: `state` its dot (none without a browser). */
export interface BrowserChip {
  state: BrowserRowState | "none";
  /** The browser's host name; null without a browser. */
  name: string | null;
  /** "connected", "disconnected", "no browser connected"…: what the chip's accessible name and title say of it. */
  statusText: string;
  ariaLabel: string;
  title: string;
}

/** The browser menu: what its chip shows, its content (`layout`, `MachineMenuLayout`; `readOnly`
 * offers no Use, for a menu that is open for something else while the browser can't change), its accessible name,
 * and its dialogs (render them once, beside the menu). */
export interface BrowserMenu {
  chip: BrowserChip;
  content: (layout: MachineMenuLayout, options?: { readOnly?: boolean }) => ReactNode;
  label: string;
  dialogs: ReactNode;
}

/**
 * The browser menu's state and parts, for the chip that opens it: `open` is whether its menu shows (it then reads
 * the browsers more often, and the account's other browsers at all), `close` hides it (a browser used, a dialog or
 * Settings opened).
 */
export function useBrowserMenu({ sessionId, newChat }: BrowserMenuOptions, open: boolean, close: () => void): BrowserMenu {
  const [connectOpen, setConnectOpen] = useState(false);
  // Inside Otti Desktop: this computer's browser, marked in the menu, and its Start (src/app/desktop/menus).
  const thisComputer = useThisComputer("browser");
  // The browser whose settings are open (its cog in this menu).
  const [settingsFor, setSettingsFor] = useState<string | null>(null);
  const chatQuery = api.getChatSessionBrowser.useQuery({
    queryKey: [...chatBrowserQueryKey(sessionId ?? "")],
    queryData: { params: { sessionId: sessionId ?? "" } },
    enabled: !!sessionId,
    ...browserPolling(open ? 3_000 : 10_000),
  });
  // Without a chat: the account's default, or the browser New Chat chose.
  const newChatBrowserId = newChat?.browserId ?? null;
  const defaultQuery = api.getUserBrowser.useQuery({
    queryKey: ["getUserBrowser", newChatBrowserId],
    queryData: { query: newChatBrowserId ? { browserId: newChatBrowserId } : {} },
    enabled: !sessionId,
    ...browserPolling(open ? 3_000 : 10_000),
  });
  const query = sessionId ? chatQuery : defaultQuery;
  const view = query.data?.status === 200 ? query.data.payload : null;
  // The account's other browsers, read while the menu is open.
  const browsersQuery = api.getUserBrowsers.useQuery({ queryKey: ["getUserBrowsers"], queryData: {}, enabled: open, ...browserPolling(5_000) });
  const browsers = browsersQuery.data?.status === 200 ? browsersQuery.data.payload.browsers : [];
  const setBrowser = api.setChatSessionBrowser.useMutation();
  const [pendingId, setPendingId] = useState<string | null>(null);
  // Use picks this chat's browser, or the new chat's; a composer without either only shows the default.
  const canUse = !!sessionId || !!newChat;

  // Each read is judged as of when it was made, ageing at most 10 s past it unless a later read failed: a
  // hidden page's paused poll, or the cached list a reopened menu shows, would otherwise age
  // a running browser into "disconnected" until it is read again.
  const now = browserQueryNow(view?.serverTime, query);
  const listNow = browserQueryNow(browsersQuery.data?.status === 200 ? browsersQuery.data.payload.serverTime : undefined, browsersQuery);
  const state: BrowserRowState | "none" = !view?.id ? "none" : browserRowState(view, now);
  // Host names, with the label where two browsers share a host.
  const nameOf = browserDisplayNames([...browsers, view]);
  // Rows show the host as the name, and this label under it where two browsers share a host.
  const labelOf = sharedHostLabel([...browsers, view]);
  const name = view?.id ? nameOf(view) : null;
  const statusText =
    state === "none"
      ? "no browser connected"
      : state === "stale"
        ? `not responding, ${lastSeenText(view?.heartbeatAt, now) ?? "last seen unknown"}`
        : state === "reconnecting"
          ? `reconnecting, ${lastSeenText(view?.heartbeatAt, now) ?? "last seen unknown"}`
          : state === "update"
            ? "update required"
            : state === "offline"
              ? "disconnected"
              : state === "starting"
                ? "starting its Chrome"
                : "connected";

  /** Use a browser: this chat's from now on, or New Chat's for the chat it creates. */
  const use = async (browserId: string, label: string, isDefault: boolean) => {
    if (newChat) {
      // The default needs no choice: the new chat follows it, as it did before any.
      newChat.onChange(isDefault ? null : browserId);
      close();
      return;
    }
    if (!sessionId) return;
    setPendingId(browserId);
    try {
      const response = await setBrowser.mutateAsync({ params: { sessionId }, body: { browserId } });
      queryClient.setQueryData([...chatBrowserQueryKey(sessionId)], { status: 200, payload: response.payload });
      toast(`This chat now uses ${label}`, { description: "Actions already started stay on the browser they started on." });
      close();
    } catch (error) {
      toast.error(`Could not switch this chat to ${label}`, apiErrorMessage(error, "Reload the page to check the chat's browser before retrying."));
    } finally {
      setPendingId(null);
      void queryClient.invalidateQueries({ queryKey: [...chatBrowserQueryKey(sessionId)] });
    }
  };

  const connect = () => {
    close();
    setConnectOpen(true);
  };
  /** A browser's settings: its cog never switches the chat's browser. */
  const openSettings = (browserId: string) => {
    close();
    setSettingsFor(browserId);
  };

  const others = browsers.filter((browser) => browser.id !== view?.id).sort(compareBrowserRows(listNow));
  const inFlight = view?.actionProgress?.oldestInFlight && view.actionProgress.oldestInFlight.id !== "catalog" ? view.actionProgress.oldestInFlight : null;
  const forwards = view?.id ? view.portForwards.filter((forward) => forward.browserId === view.id).length : 0;
  const badge = !canUse ? "Default" : newChat ? "New chat" : "This chat";
  // Settings → Browser shows the default's sessions and tabs unless the address names another browser.
  const tileBrowserId = view?.id && !view.default ? view.id : null;
  const isThisComputer = (browser: { label: string | null } | null | undefined) => thisComputer.label !== null && browser?.label === thisComputer.label;

  const content = (layout: MachineMenuLayout, { readOnly = false }: { readOnly?: boolean } = {}) => {
    const section = layout === "section";
    const footer = (
      <MachineMenuFooter
        actionLabel="Connect a browser"
        onAction={connect}
        settingsLabel="Browser settings"
        settingsTo={APP_ROUTE_PATHS.settingsBrowser}
        onNavigate={close}
        inSection={section}
      />
    );
    return !view ? (
      <div className="flex items-center gap-2 px-2.5 py-3 text-xs text-muted-foreground">
        <Loader2 aria-hidden className="size-3.5 animate-spin" />
        Loading the browser…
      </div>
    ) : !view.id ? (
      <>
        <MachineMenuEmpty
          icon={Chromium}
          title="No browser connected"
          description="Agents can use a Chrome profile on your computer. Sign in to sites there once, and they browse as you."
          actionLabel="Connect a browser"
          onAction={connect}
          actionVariant={thisComputer.offersStart ? "outline" : "default"}
          compact={section}
        >
          {inDesktop ? <ThisComputerEmptyStart kind="browser" /> : null}
        </MachineMenuEmpty>
        {/* A compact empty state leaves the action to the footer. */}
        {section ? footer : null}
      </>
    ) : (
      <>
        <CurrentBrowser
          view={view}
          name={browserName(view)}
          label={labelOf(view)}
          state={state as BrowserRowState}
          now={now}
          badge={badge}
          actions={<MachineSettingsButton label={name ?? "this browser"} onClick={() => openSettings(view.id!)} />}
          labelNote={isThisComputer(view) ? THIS_COMPUTER_NOTE : undefined}
        />
        {state === "reconnecting" ? (
          <p className="px-2 pb-2 text-xs leading-normal text-muted-foreground">
            It was connected moments ago and usually comes back by itself, as after an update. Until it&apos;s back, agents&apos; browser actions in this
            chat fail.
          </p>
        ) : state === "offline" ? (
          <div className="px-2 pb-2">
            {view.switchesToFrontDoor ? (
              <>
                {/* An install from before otti-browser: its start installs otti-browser first. */}
                <div className="text-[11.5px] text-muted-foreground">Install {OTTI_COMMANDS.browser} on that computer, then start it:</div>
                <CopyCommand
                  command={view.identity?.launch?.installer === "npm" ? view.npmInstallCommand : view.installCommand}
                  label="install command"
                  className="mt-1.5"
                />
              </>
            ) : (
              <div className="text-[11.5px] text-muted-foreground">Start it again on that computer:</div>
            )}
            <CopyCommand command={view.startCommand} label="start command" className="mt-1.5" />
            <p className="mt-1.5 text-xs leading-normal text-muted-foreground">Until it&apos;s back, agents&apos; browser actions in this chat fail.</p>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-3 gap-1.5 px-2 pb-2">
              <Tile icon={<PanelsTopLeft aria-hidden />} value={view.tabCount} label="Open tabs" section="open-tabs" browserId={tileBrowserId} onNavigate={close} />
              <Tile
                icon={<Layers aria-hidden />}
                value={view.sessionCounts.running}
                small={view.sessionCounts.total}
                label="Live sessions"
                section="browser-sessions"
                browserId={tileBrowserId}
                onNavigate={close}
              />
              <Tile icon={<ArrowRightLeft aria-hidden />} value={forwards} label="Port forwards" section="port-forwards" browserId={tileBrowserId} onNavigate={close} />
            </div>
            {inFlight ? (
              <div role="status" className="mx-2 mb-2 flex items-center gap-2 rounded-[7px] bg-emerald-500/10 px-2 py-1.5 text-[11.5px] leading-[15px] text-emerald-700 dark:text-emerald-400">
                <MousePointerClick aria-hidden className="size-[13px] shrink-0" />
                <span className="min-w-0 truncate">An agent is {actionText(inFlight.action)}</span>
                <span className="ml-auto shrink-0 tabular-nums opacity-85">{durationText(inFlight.ageMs)}</span>
              </div>
            ) : null}
          </>
        )}
        {others.length ? (
          <>
            <div className="-mx-1 my-1 h-px shrink-0 bg-border" />
            <div className="flex items-baseline gap-1.5 px-2.5 pb-[3px] pt-2 text-[10px] font-semibold uppercase tracking-[0.07em] text-muted-foreground">
              {/* The heading stays on one line; on a phone's narrow menu its note wraps beside it. */}
              <span className="shrink-0 whitespace-nowrap">Other browsers</span>
              <span className="min-w-0 text-[10.5px] font-normal normal-case tracking-normal opacity-85">
                · {!canUse ? "new chats use the default" : newChat ? "for this new chat" : "switching applies to this chat"}
              </span>
            </div>
            <div className={section ? undefined : "max-h-56 min-h-8 overflow-y-auto"}>
              {others.map((browser) => {
                const rowState = browserRowState(browser, listNow);
                const otherName = nameOf(browser);
                // A disconnected browser can't be used until it is back; one the server refuses new work can't either.
                const usable = canUse && !readOnly && (rowState === "ready" || rowState === "stale");
                return (
                  <BrowserRow
                    key={browser.id}
                    browser={browser}
                    label={labelOf(browser)}
                    now={listNow}
                    labelNote={isThisComputer(browser) ? THIS_COMPUTER_NOTE : undefined}
                    actions={
                      <>
                        {usable ? (
                          <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="h-6 shrink-0 px-2.5 text-[11.5px]"
                            disabled={pendingId !== null}
                            aria-label={`Use ${otherName} in this chat`}
                            onClick={() => void use(browser.id, otherName, browser.default)}
                          >
                            {pendingId === browser.id ? <Loader2 aria-hidden className="size-3 animate-spin" /> : null}
                            Use
                          </Button>
                        ) : null}
                        <MachineSettingsButton label={otherName} onClick={() => openSettings(browser.id)} />
                      </>
                    }
                  />
                );
              })}
            </div>
          </>
        ) : null}
        {inDesktop ? <ThisComputerMenuSection kind="browser" listed={isThisComputer(view) || others.some(isThisComputer)} /> : null}
        {footer}
      </>
    );
  };

  const dialogs = (
    <>
      <ConnectBrowserDialog
        open={connectOpen}
        onOpenChange={setConnectOpen}
        currentBrowserId={view?.id ?? null}
        useLabel={newChat ? "Use for the new chat" : "Use in this chat"}
        onUse={canUse ? (browser) => use(browser.id, nameOf(browser), browser.default) : undefined}
      />
      <BrowserSettingsDialog
        browserId={settingsFor}
        onOpenChange={(next) => {
          if (!next) setSettingsFor(null);
        }}
        chat={canUse ? { browserId: view?.id ?? null, badge } : null}
      />
    </>
  );

  return {
    chip: { state, name, statusText, ariaLabel: `Browser: ${name ? `${name}, ` : ""}${statusText}`, title: name ? `${name}: ${statusText}` : "No browser connected" },
    content,
    label: canUse ? "This chat's browser" : "Browser",
    dialogs,
  };
}

/** The browser's icon with its state's dot (none without a browser), as its chip shows it. */
export function BrowserChipIcon({ state, className }: { state: BrowserChip["state"]; className?: string }) {
  return (
    <span aria-hidden className={cn("relative inline-flex size-6 shrink-0 items-center justify-center", className)}>
      <AppWindow className="size-3.5" />
      {state !== "none" ? <span className={cn("absolute right-0.5 top-0.5 size-1.5 rounded-full ring-1 ring-background", BROWSER_DOT[state])} /> : null}
    </span>
  );
}

/**
 * The browser's chip and its menu: `open` and `onOpenChange` are the menu's, `menu` is `useBrowserMenu`'s for it. The
 * caller renders `menu.dialogs` once, beside it.
 */
export function BrowserMenuPopover({
  menu,
  open,
  onOpenChange,
  disabled = false,
  className,
}: {
  menu: BrowserMenu;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  disabled?: boolean;
  className?: string;
}) {
  const room = usePopoverRoom(open);
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild ref={room.anchorRef}>
        <button
          type="button"
          disabled={disabled}
          aria-label={menu.chip.ariaLabel}
          title={menu.chip.title}
          className={cn(
            "relative inline-flex size-6 shrink-0 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted/50 hover:text-foreground disabled:cursor-not-allowed disabled:opacity-50 data-[state=open]:bg-muted/60 data-[state=open]:text-foreground",
            className,
          )}
        >
          <BrowserChipIcon state={menu.chip.state} />
        </button>
      </PopoverTrigger>
      {/* Never taller than the room on its side (popover-room.ts): the other browsers give way, and below one of them the whole menu scrolls. */}
      <PopoverContent
        align="start"
        side="top"
        collisionPadding={room.collisionPadding}
        aria-label={menu.label}
        className="flex max-h-[var(--radix-popover-content-available-height)] w-[324px] max-w-[calc(100vw-1rem)] flex-col overflow-y-auto p-1"
      >
        {menu.content("menu")}
      </PopoverContent>
    </Popover>
  );
}

export function BrowserSelector({ sessionId, newChat, disabled = false }: BrowserMenuOptions & { disabled?: boolean }) {
  const [open, setOpen] = useState(false);
  const menu = useBrowserMenu({ sessionId, newChat }, open, () => setOpen(false));
  return (
    <>
      <BrowserMenuPopover menu={menu} open={open} onOpenChange={setOpen} disabled={disabled} />
      {menu.dialogs}
    </>
  );
}
