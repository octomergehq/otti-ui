/**
 * Remote takeover: `/browser/tabs/<tabId>/takeover`
 * shows a tab of the user's r5d-browser as a live picture, and the user
 * clicks, scrolls and types in it from any device, a phone included. A chat's
 * tab link opens it in a window of its own; Done ends the takeover and closes
 * that window, so the user is back in the chat.
 *
 * The tab streams only while this page shows it: hidden (another app or tab
 * in front) or paused, nothing is captured, and closing the page ends it.
 *
 * A window that the tab opens, such as a sign-in's pop-up, shows here as soon
 * as it opens, and the tab again once it closed (takeover-windows.tsx). What
 * the person does goes to the window whose picture they saw.
 *
 * On a phone the tab is laid out at the phone's screen size while it is taken
 * over (Fit, on by default for small screens) and given its own size back
 * after; taps click, one finger scrolls, touch and hold presses the mouse
 * button so the finger drags, and two fingers zoom the picture. Pointer mode
 * makes one finger move the page's pointer instead of scrolling, for what the
 * page shows on hover. Typing goes through a hidden text field, which is what
 * makes the phone's keyboard appear: the keyboard button opens it, and so does
 * a tap on a field.
 */
import { useCallback, useEffect, useRef, useState, type FormEvent } from "react";
import {
  AppWindowMac,
  ArrowLeft,
  ArrowRight,
  Check,
  ClipboardPaste,
  Ellipsis,
  Keyboard,
  KeyRound,
  Loader2,
  LockKeyhole,
  Monitor,
  MousePointer2,
  Pause,
  Play,
  RotateCw,
  Smartphone,
  X,
  ZoomOut,
} from "lucide-react";
import { api } from "@/api/client";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { TAKEOVER_MAX_TEXT, type TakeoverEnd } from "@ricsam/r5d-api/takeover-protocol";
import {
  takeoverStreamPath,
  type ServerToViewerTakeoverFrame,
  type TakeoverConfiguration,
  type TakeoverHttpAuth,
  type TakeoverInput,
  type TakeoverTabState,
  type ViewerToServerTakeoverFrame,
} from "@ricsam/r5d-api/browser-takeover-protocol";
import { MAX_HTTP_AUTH_CREDENTIAL_CHARS } from "@ricsam/r5d-api/browser-http-auth-input";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { coarsePointer, firstTime, hasTouch, smallScreen, useDarkPage, usePageHidden, useVisualViewport } from "@/app/takeover/device";
import { DoneButton, Overlay, OwnBrowserSession, PausedOverlay, StageNote, StatusDot, ToolbarButton, TouchCueMark, TouchStatus, TypingField, useWaysOut, Working } from "@/app/takeover/parts";
import { GAVE_UP, TakeoverConnection, type TakeoverStatus } from "@/app/takeover/takeover-connection";
import { useTakeoverStage } from "@/app/takeover/use-stage";
import { keepShown, recallShown, siteOf, StageProgress, titleOf, UNTITLED_WINDOW, WindowsMenu } from "./takeover-windows";
import { browserComputer } from "../../../shared/browser-tab-link";

type Connection = TakeoverConnection<TakeoverConfiguration, ServerToViewerTakeoverFrame, ViewerToServerTakeoverFrame>;
type TabInfo = Pick<Extract<ServerToViewerTakeoverFrame, { type: "attached" }>, "browser" | "title" | "url">;

const FIT_STORAGE_KEY = "r5d.browserTakeover.fit";
/** Set once a touch screen was told how to drag, and how pointer mode works: nothing on the page shows either. */
const TOUCH_TIP_STORAGE_KEY = "r5d.browserTakeover.touchTip";
const POINTER_TIP_STORAGE_KEY = "r5d.browserTakeover.pointerTip";
/** A takeover that cannot connect this long gives up. */
const RETRY_BUDGET_MS = 3 * 60_000;
/** Why it couldn't, by what the server said last, and what to do about it. */
function gaveUp(last: TakeoverEnd | null): string {
  switch (last?.code) {
    // The browser answers the server, which knows its tabs: only the connection that carries the picture is missing.
    case "browser_not_connected_here":
      return "Your browser is connected, but its picture doesn't get through. Restart it on its computer. If that doesn't help, a proxy or firewall there may block the picture.";
    // The server names the browser that isn't there, and says what to do.
    case "personal_browser_disconnected":
      return last.message;
    default:
      return "Couldn't reach your browser for a few minutes. Check that it is running on its computer, and that this device is online.";
  }
}
/** A window that has just opened reaches the account's list of tabs, by which it is brought to the front, within seconds. */
const LISTED_WITHIN = { tries: 5, everyMs: 2_000 };

/** A tab link opened in takeover mode. */
export function BrowserTakeoverPage({ tabId }: { tabId: string }) {
  // The viewer names the tab's page once it knows it.
  useDocumentTitle("Take over a tab");
  useDarkPage();
  return (
    <OwnBrowserSession
      signIn="Sign in as the browser's owner to take over this tab."
      desktop="Taking over a tab is done in your browser: it needs your browser session, which the desktop app doesn't use."
    >
      <TakeoverViewer tabId={tabId} />
    </OwnBrowserSession>
  );
}

function TakeoverViewer({ tabId }: { tabId: string }) {
  const viewport = useVisualViewport();
  const connectionRef = useRef<Connection | null>(null);
  const [status, setStatus] = useState<TakeoverStatus>({ phase: "connecting", attempt: 0, code: null, message: null });
  const [info, setInfo] = useState<TabInfo | null>(null);
  /** The browser's system; an older server doesn't say: a Mac. */
  const platform = info?.browser.platform ?? "darwin";
  /** Whether the browser runs on a Mac, whose shortcuts are Command's. */
  const macHost = platform === "darwin";
  /** Whether it runs on the user's own computer (a Mac or a Windows PC), where
   * Chrome's own windows and prompts can be answered; not Linux's server display. */
  const deskHost = platform !== "linux";
  /** Whether it brings its tabs to the front; an older server doesn't say, and offered it on a Mac. */
  const frontHost = info?.browser.front ?? macHost;
  /** "Mac", "PC" or "computer", for what the viewer says. */
  const computer = browserComputer(platform);
  const [tab, setTab] = useState<TakeoverTabState | null>(null);
  const [fit, setFit] = useState(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(FIT_STORAGE_KEY) : null;
    return saved === null ? smallScreen() : saved === "1";
  });
  const [paused, setPaused] = useState(false);
  const hidden = usePageHidden();
  const [touch] = useState(coarsePointer);
  /** A touch screen, also one beside a mouse: it gets pointer mode. */
  const [touchScreen] = useState(hasTouch);
  /** One finger moves the page's pointer instead of scrolling. Each takeover starts without it. */
  const [pointerMode, setPointerMode] = useState(false);
  const [closed, setClosed] = useState(false);
  /** What a touch screen does here, the first time on a device. */
  const [tip, setTip] = useState<string | null>(null);
  const [promptText, setPromptText] = useState("");
  const present = api.presentUserBrowserTab.useMutation();
  const waysOut = useWaysOut(`/browser/tabs/${encodeURIComponent(tabId)}`);
  /** The tab and the windows it opened, from a browser that shows them here. */
  const windows = tab?.windows ?? null;
  const shownId = windows?.shown ?? tabId;
  const [startsWith] = useState(() => recallShown(tabId));
  /** The window last shown, which a new connection goes on with. */
  const lastShown = useRef(startsWith);
  /** The window whose picture is drawn, which gets the input, and whether this connection's other end tells windows apart. */
  const drawn = useRef<string | undefined>(undefined);
  const hasWindows = useRef(false);

  const send = useCallback((event: TakeoverInput) => {
    if (connectionRef.current?.live) connectionRef.current.send({ type: "input", event, ...(hasWindows.current && drawn.current ? { window: drawn.current } : {}) });
  }, []);
  const pasteText = (text: string) => send({ kind: "text", text: text.slice(0, TAKEOVER_MAX_TEXT) });
  const stage = useTakeoverStage({ live: status.phase === "live", macHost, pointerMode, send, paste: pasteText });
  const { picture, view, fullStage, zoom, setZoom, typing, touchCue, draw, toggleKeyboard, resumeTyping, startOver } = stage;

  const size = useRef(fullStage);
  size.current = fullStage;
  const configuration = useCallback((): TakeoverConfiguration => {
    const full = size.current ?? { width: window.innerWidth, height: window.innerHeight - 48 };
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));
    return {
      maxWidth: clamp(full.width * ratio, 160, 4096),
      maxHeight: clamp(full.height * ratio, 160, 4096),
      quality: 60,
      viewport: fit ? { width: clamp(full.width, 320, 4096), height: clamp(full.height, 320, 4096) } : null,
    };
  }, [fit]);

  // The connection: one per page, settings sent as they change.
  useEffect(() => {
    /** The passkey prompt last reported, so that its end is told. */
    let passkey: string | null = null;
    /** The JavaScript dialog last reported. */
    let dialog: string | null = null;
    const connection: Connection = new TakeoverConnection({
      path: () => takeoverStreamPath(tabId, lastShown.current),
      configuration: configuration(),
      retryBudgetMs: RETRY_BUDGET_MS,
      gaveUp,
      status: setStatus,
      picture(next) {
        if (drawn.current && next.window !== drawn.current) startOver();
        drawn.current = next.window;
        draw(next);
      },
      frame(frame) {
        if (frame.type === "attached") {
          hasWindows.current = false;
          return setInfo({ browser: frame.browser, title: frame.title, url: frame.url });
        }
        if (frame.type !== "started" && frame.type !== "state") return;
        const { state } = frame;
        setTab(state);
        hasWindows.current = !!state.windows;
        const shown = state.windows?.shown ?? null;
        if (shown !== lastShown.current) {
          lastShown.current = shown;
          keepShown(tabId, shown);
          // The prompt belongs to the window that was shown: it is still open there.
          passkey = null;
        }
        // Once for each dialog: what the person has typed stays when the tab's state is told again.
        if (state.dialog && state.dialog.dialogId !== dialog) setPromptText(state.dialog.defaultValue ?? "");
        dialog = state.dialog?.dialogId ?? null;
        const next = state.passkey?.dialogId ?? null;
        if (passkey && !next) toast.info("The passkey prompt closed", "The tab takes your clicks and typing again.");
        passkey = next;
      },
    });
    connectionRef.current = connection;
    connection.connect();
    resumeTyping();
    return () => {
      connection.dispose();
      connectionRef.current = null;
    };
    // The connection lives as long as the page; its settings follow below.
  }, [tabId]);

  useEffect(() => {
    if (!fullStage) return;
    const timer = setTimeout(() => connectionRef.current?.configure(configuration()), 250);
    return () => clearTimeout(timer);
  }, [fullStage, configuration]);

  useEffect(() => {
    if (typeof localStorage !== "undefined") localStorage.setItem(FIT_STORAGE_KEY, fit ? "1" : "0");
    setZoom(null);
  }, [fit]);

  useEffect(() => {
    connectionRef.current?.setPaused(paused || hidden);
  }, [paused, hidden]);

  const address = tab?.url ?? info?.url ?? "";
  const host = siteOf(address);
  const ownTitle = titleOf((tab ?? info)?.title, address);
  useDocumentTitle(ownTitle ? `Take over: ${ownTitle}` : "Take over a tab");

  // A touch screen is told once how to drag: nothing on the page shows it.
  const hasPicture = picture !== null;
  useEffect(() => {
    if (touch && hasPicture && status.phase === "live" && firstTime(TOUCH_TIP_STORAGE_KEY)) setTip("Touch and hold to drag");
  }, [touch, hasPicture, status.phase]);

  /** Answers a dialog the tab shows, or its HTTP sign-in with the username and password the person typed, which go to
   * their browser and the site only: nothing keeps them. */
  const answerDialog = (dialogId: string, decision: "accept" | "dismiss", answer: { promptText?: string; username?: string; password?: string } = {}) => {
    connectionRef.current?.send({ type: "dialog", dialogId, decision, ...answer });
    resumeTyping();
  };

  const togglePointerMode = () => {
    const next = !pointerMode;
    setPointerMode(next);
    if (next && firstTime(POINTER_TIP_STORAGE_KEY)) setTip("One finger moves the pointer, a tap clicks");
  };
  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) pasteText(text);
      else toast.info("The clipboard holds no text");
    } catch {
      toast.error("Couldn't read the clipboard", "Allow clipboard access, or paste into the page with the keyboard's Paste.");
    }
  };
  const bringToFront = async (triesLeft = shownId === tabId ? 0 : LISTED_WITHIN.tries): Promise<void> => {
    try {
      const { payload } = await present.mutateAsync({ params: { tabId: shownId }, body: {} });
      toast(
        payload.foreground === false
          ? `The tab is shown, but ${platform === "win32" ? "Windows" : "macOS"} kept another app in front`
          : `Brought the tab to the front on your ${computer}`,
      );
    } catch (error) {
      if (triesLeft && apiErrorCode(error) === "browser_tab_not_found" && lastShown.current === shownId) {
        await new Promise((resolve) => setTimeout(resolve, LISTED_WITHIN.everyMs));
        return bringToFront(triesLeft - 1);
      }
      toast.error(apiErrorMessage(error, "Couldn't bring the tab to the front."));
    }
  };
  const done = () => {
    keepShown(tabId, null);
    connectionRef.current?.end();
    waysOut.leave(() => setClosed(true));
  };
  /** Typing goes on into the tab after a menu; a phone's keyboard stays closed. */
  const typeOnAfterMenu = (event: Event) => {
    event.preventDefault();
    resumeTyping();
  };
  const again = () => {
    setClosed(false);
    setTab(null);
    connectionRef.current?.restart();
  };

  const title = ownTitle || (shownId === tabId ? "Browser tab" : UNTITLED_WINDOW);
  const ended = closed ? { phase: "ended" as const, code: "ended", message: "The takeover ended. You can close this tab and go back to the chat." } : status.phase === "ended" ? status : null;
  // The keyboard button goes once the takeover has ended, so a phone's open keyboard goes too.
  const over = !!ended;
  useEffect(() => {
    if (over) stage.fieldRef.current?.blur();
  }, [over]);
  const dialog = tab?.dialog ?? null;
  // A JavaScript dialog goes first: the page cannot cancel its passkey request while one is open.
  const passkey = dialog ? null : (tab?.passkey ?? null);
  // An HTTP sign-in holds the tab's navigation; a JavaScript dialog of the page before goes first.
  const httpAuth = dialog ? null : (tab?.httpAuth ?? null);
  const showPicture = !!view && !ended;
  // The "Type here" button's place: the touch status goes above it.
  const typeHere = !ended && !paused && status.phase === "live" && touch && !!tab?.editable && !typing && !dialog && !passkey && !httpAuth;

  return (
    <div
      className="fixed inset-x-0 top-0 flex flex-col overflow-hidden overscroll-none bg-neutral-950 text-neutral-100"
      style={{ height: viewport.height, transform: `translateY(${viewport.top}px)` }}
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-white/10 px-2">
        {ended ? null : <DoneButton label="Done: end the takeover" onClick={done} />}
        <div className="ml-1 min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-medium" title={title}>
            {title}
          </p>
          <p className="flex items-center gap-1.5 truncate text-xs text-neutral-400" title={address}>
            <StatusDot status={ended ?? status} paused={paused || hidden} />
            <span className="truncate">{host || info?.browser.label || "Remote takeover"}</span>
          </p>
        </div>
        {ended ? null : (
          <>
            {windows ? (
              <WindowsMenu
                tabId={tabId}
                windows={windows}
                onShow={(window) => connectionRef.current?.send({ type: "window", tabId: window, action: "show" })}
                onCloseWindow={(window) => connectionRef.current?.send({ type: "window", tabId: window, action: "close" })}
                onCloseAutoFocus={typeOnAfterMenu}
              />
            ) : null}
            <ToolbarButton label={typing ? "Hide the keyboard" : "Type: show the keyboard"} active={typing} onClick={toggleKeyboard}>
              <Keyboard aria-hidden />
            </ToolbarButton>
            <ToolbarButton label="Paste this device's clipboard into the page" onClick={() => void pasteClipboard()} className="max-[380px]:hidden">
              <ClipboardPaste aria-hidden />
            </ToolbarButton>
            <ToolbarButton
              label={fit ? "Fit is on: the tab is laid out at this screen's size. Turn off to see it at its own size" : "Fit: lay the tab out at this screen's size while you take it over"}
              active={fit}
              onClick={() => setFit((value) => !value)}
            >
              {fit ? <Smartphone aria-hidden /> : <Monitor aria-hidden />}
            </ToolbarButton>
            <ToolbarButton label={paused ? "Resume the live picture" : "Pause the live picture"} onClick={() => setPaused((value) => !value)} className="max-[420px]:hidden">
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            </ToolbarButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="text-neutral-200 hover:bg-white/10 hover:text-white" aria-label="More">
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" onCloseAutoFocus={typeOnAfterMenu}>
                <DropdownMenuItem onSelect={() => send({ kind: "navigate", action: "back" })}>
                  <ArrowLeft aria-hidden /> Back
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => send({ kind: "navigate", action: "forward" })}>
                  <ArrowRight aria-hidden /> Forward
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => send({ kind: "navigate", action: "reload" })}>
                  <RotateCw aria-hidden /> Reload
                </DropdownMenuItem>
                {zoom ? (
                  <DropdownMenuItem onSelect={() => setZoom(null)}>
                    <ZoomOut aria-hidden /> Reset zoom
                  </DropdownMenuItem>
                ) : null}
                {touchScreen ? (
                  <DropdownMenuItem role="menuitemcheckbox" aria-checked={pointerMode} onSelect={togglePointerMode}>
                    <MousePointer2 aria-hidden />
                    <span className="flex flex-col">
                      Pointer mode
                      <span className="text-xs text-muted-foreground">One finger moves the pointer</span>
                    </span>
                    {pointerMode ? <Check aria-hidden className="ml-auto" /> : null}
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuSeparator />
                <DropdownMenuItem onSelect={() => setPaused((value) => !value)} className="min-[421px]:hidden">
                  {paused ? <Play aria-hidden /> : <Pause aria-hidden />} {paused ? "Resume the picture" : "Pause the picture"}
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => void pasteClipboard()} className="min-[381px]:hidden">
                  <ClipboardPaste aria-hidden /> Paste clipboard
                </DropdownMenuItem>
                {frontHost ? (
                  <DropdownMenuItem onSelect={() => void bringToFront()}>
                    <AppWindowMac aria-hidden /> Bring to front on your {computer}
                  </DropdownMenuItem>
                ) : null}
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </header>
      <div ref={stage.stageRef} className="relative min-h-0 flex-1 touch-none overflow-hidden select-none" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}>
        <canvas
          ref={stage.canvasRef}
          role="img"
          aria-label={`Live picture of ${title}`}
          className={cn("absolute bg-white shadow-lg", (!showPicture || !picture) && "invisible", (paused || hidden) && "opacity-60")}
          style={view ? { left: view.x, top: view.y, width: (picture?.width ?? 0) * view.scale, height: (picture?.height ?? 0) * view.scale } : undefined}
        />
        {view && !ended && picture && touchCue ? <TouchCueMark cue={touchCue} view={view} /> : null}
        {showPicture ? <TouchStatus pressing={touchCue?.kind === "press"} pointerMode={pointerMode} raised={typeHere} onPointerModeOff={togglePointerMode} /> : null}
        {!ended && status.phase !== "live" ? (
          <Working>{status.phase === "starting" ? "Starting the live picture…" : (status.message ?? (info ? `Connecting to ${info.browser.label}…` : "Connecting to your browser…"))}</Working>
        ) : null}
        {/* A tab whose navigation waits for its sign-in may send no picture until it is answered. */}
        {!ended && status.phase === "live" && !picture && !httpAuth ? <Working>Waiting for the first picture…</Working> : null}
        {!ended && status.phase === "live" && windows?.opening ? <StageProgress>Opening a window…</StageProgress> : null}
        {!ended && paused ? <PausedOverlay onResume={() => setPaused(false)}>Paused: the browser streams nothing until you resume.</PausedOverlay> : null}
        {tip && !ended && status.phase === "live" && !paused && !(typing && touch) && !windows?.opening ? (
          <StageNote key={tip} onGone={() => setTip(null)}>
            {tip}
          </StageNote>
        ) : null}
        {typeHere ? (
          <button
            type="button"
            data-takeover-control
            className="absolute bottom-4 left-1/2 flex -translate-x-1/2 items-center gap-2 rounded-full bg-emerald-600 px-4 py-2 text-sm font-medium text-white shadow-lg"
            onClick={toggleKeyboard}
          >
            <Keyboard aria-hidden className="size-4" /> Type here
          </button>
        ) : null}
        {!ended && tab?.blocked && !dialog && !passkey && !httpAuth ? (
          // Chrome's own dialogs are outside the page, so no picture shows them.
          <div
            data-takeover-control
            role="status"
            className="absolute inset-x-3 top-3 mx-auto max-w-md space-y-2 rounded-lg bg-neutral-900/95 p-3 text-left text-sm shadow-xl ring-1 ring-amber-400/50"
          >
            <p className="font-medium text-amber-200">The tab isn't taking your clicks or typing</p>
            <p className="text-neutral-300">
              Chrome is probably showing a window of its own over this tab, such as a password warning or a sign-in or passkey prompt, which the live picture can't show.
              {deskHost
                ? ` Answer it on your ${computer}; the tab takes your input again after that.`
                : " Its browser runs on Linux, where no one can answer it: reload the page, or go back."}
            </p>
            {frontHost ? (
              <Button type="button" size="sm" variant="secondary" onClick={() => void bringToFront()}>
                <AppWindowMac aria-hidden /> Bring to front on your {computer}
              </Button>
            ) : null}
          </div>
        ) : null}
        {!ended && passkey ? (
          // Chrome draws its passkey prompt outside the page, so no picture shows it.
          <Overlay translucent control>
            <div
              className="w-full max-w-sm space-y-3 rounded-lg bg-neutral-900 p-4 text-left shadow-xl ring-1 ring-white/10"
              role="alertdialog"
              aria-labelledby="takeover-passkey-title"
              aria-describedby="takeover-passkey-text"
            >
              <p id="takeover-passkey-title" className="flex items-center gap-2 font-medium">
                <KeyRound aria-hidden className="size-4 shrink-0 text-amber-300" />
                {passkey.request === "create" ? "The page wants to create a passkey" : "The page asks for a passkey"}
              </p>
              <p id="takeover-passkey-text" className="text-sm text-neutral-300">
                {!deskHost
                  ? "Chrome shows its passkey prompt outside the page, so the live picture can't show it, and the tab takes no clicks or typing until it's done. This browser runs on Linux, where a passkey can't be completed: cancel the prompt to sign in another way."
                  : platform === "win32"
                    ? "Chrome shows its passkey prompt on your PC, outside the page, so the live picture can't show it, and the tab takes no clicks or typing until it's done. Complete it on your PC with Windows Hello, a security key or your phone: Chrome shows it there while this tab is in front. Or cancel it to sign in another way."
                    : `Chrome shows its passkey prompt on your ${computer}, outside the page, so the live picture can't show it, and the tab takes no clicks or typing until it's done. Complete it on your ${computer} with Touch ID, a security key or your phone: Chrome shows it there while this tab is in front. Or cancel it to sign in another way.`}
              </p>
              <div className="flex flex-wrap justify-end gap-2">
                <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" onClick={() => send({ kind: "navigate", action: "reload" })}>
                  <RotateCw aria-hidden /> Reload page
                </Button>
                <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" onClick={() => answerDialog(passkey.dialogId, "dismiss")}>
                  <X aria-hidden /> Cancel passkey prompt
                </Button>
                {frontHost ? (
                  <Button type="button" onClick={() => void bringToFront()}>
                    <AppWindowMac aria-hidden /> Bring to front on your {computer}
                  </Button>
                ) : null}
              </div>
            </div>
          </Overlay>
        ) : null}
        {!ended && httpAuth && !passkey ? (
          // Chrome would show its sign-in prompt outside the page; r5d holds the navigation and asks here.
          <Overlay translucent control>
            <HttpAuthCard
              key={`${httpAuth.origin} ${httpAuth.realm}`}
              httpAuth={httpAuth}
              onAnswer={(credentials) => answerDialog(httpAuth.dialogId, credentials ? "accept" : "dismiss", credentials ?? {})}
            />
          </Overlay>
        ) : null}
        {!ended && dialog ? (
          <Overlay translucent control>
            <div className="w-full max-w-sm space-y-3 rounded-lg bg-neutral-900 p-4 text-left shadow-xl ring-1 ring-white/10" role="alertdialog" aria-label="The page shows a dialog">
              <p className="text-xs uppercase tracking-wide text-neutral-400">{dialog.type === "beforeunload" ? "Leave this page?" : "The page says"}</p>
              <p className="max-h-48 overflow-auto text-sm break-words whitespace-pre-wrap">{dialog.message || "(no message)"}</p>
              {dialog.type === "prompt" ? (
                <PromptAnswer key={dialog.dialogId} value={promptText} onChange={setPromptText} onEnter={() => answerDialog(dialog.dialogId, "accept", { promptText })} />
              ) : null}
              <div className="flex justify-end gap-2">
                {dialog.type !== "alert" ? (
                  <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" onClick={() => answerDialog(dialog.dialogId, "dismiss")}>
                    {dialog.type === "beforeunload" ? "Stay" : "Cancel"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  onClick={() => answerDialog(dialog.dialogId, "accept", dialog.type === "prompt" ? { promptText } : {})}
                >
                  {dialog.type === "beforeunload" ? "Leave" : "OK"}
                </Button>
              </div>
            </div>
          </Overlay>
        ) : null}
        {ended ? (
          <Overlay control>
            <div className="max-w-sm space-y-4 text-center">
              <p className="text-base font-medium">{ended.code === "ended" ? "Takeover ended" : ended.code === GAVE_UP ? "Couldn't show the tab" : "The takeover stopped"}</p>
              <p className="text-sm opacity-80">{ended.message}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={again}>
                  {ended.code === GAVE_UP ? "Try again" : "Take over again"}
                </Button>
                <Button type="button" variant="secondary" onClick={waysOut.back}>
                  Back
                </Button>
              </div>
            </div>
          </Overlay>
        ) : null}
      </div>
      <TypingField fieldRef={stage.fieldRef} label="Type into the tab" />
    </div>
  );
}

/** The answer to a page's prompt. It takes the focus with its default text selected, as Chrome's own does, so that typing
 * replaces it. A phone raises its keyboard for a tap only, and that tap would put the caret into the text: the first one
 * selects it as well. After that the text is the person's, and stays as they left it. */
function PromptAnswer({ value, onChange, onEnter }: { value: string; onChange: (value: string) => void; onEnter: () => void }) {
  const untouched = useRef(true);
  return (
    <input
      className="w-full rounded border border-white/20 bg-neutral-950 px-2 py-1.5 text-base"
      value={value}
      onChange={(event) => {
        untouched.current = false;
        onChange(event.target.value);
      }}
      onFocus={(event) => {
        if (untouched.current) event.target.select();
      }}
      onClick={(event) => {
        if (untouched.current && coarsePointer()) event.currentTarget.select();
        untouched.current = false;
      }}
      onKeyDown={(event) => {
        if (event.key !== "Enter" || event.nativeEvent.isComposing) return;
        // The focus goes back to the tab, which must not get this Return too.
        event.preventDefault();
        onEnter();
      }}
      autoFocus
      aria-label="Answer"
    />
  );
}

/** An HTTP sign-in the tab waits for: a site behind Basic or Digest
 * authentication asks for a username and password, which Chrome would ask
 * for in a window of its own on the Mac. What the person types goes to their
 * browser, which sends it to the site; nothing keeps it. Keyed by the site
 * and realm, so the username stays when the site rejects an attempt. */
function HttpAuthCard({ httpAuth, onAnswer }: { httpAuth: TakeoverHttpAuth; onAnswer: (credentials: { username: string; password: string } | null) => void }) {
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [sending, setSending] = useState(false);
  const usernameRef = useRef<HTMLInputElement>(null);
  // A new challenge (the site rejected the last attempt) asks again from the start.
  useEffect(() => {
    setPassword("");
    setSending(false);
    usernameRef.current?.focus({ preventScroll: true });
  }, [httpAuth.dialogId]);
  // An answer the browser never acted on (it disconnected meanwhile) leaves the form usable again.
  useEffect(() => {
    if (!sending) return;
    const timer = setTimeout(() => setSending(false), 10_000);
    return () => clearTimeout(timer);
  }, [sending]);
  const site = (() => {
    try {
      return new URL(httpAuth.origin).host || httpAuth.origin;
    } catch {
      return httpAuth.origin;
    }
  })();
  // HTTP Basic sends the password as it is: over plain HTTP anyone on the way can read it.
  const unencrypted = httpAuth.scheme === "basic" && httpAuth.origin.startsWith("http:") && !/^http:\/\/(localhost|127\.0\.0\.1|\[::1\])(:|$)/.test(httpAuth.origin);
  // HTTP Basic cannot send a username with a colon: the site would read it only up to there.
  const colon = httpAuth.scheme === "basic" && username.includes(":");
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (sending || colon) return;
    setSending(true);
    onAnswer({ username, password });
    setPassword("");
  };
  return (
    <form
      className="w-full max-w-sm space-y-3 rounded-lg bg-neutral-900 p-4 text-left shadow-xl ring-1 ring-white/10"
      role="dialog"
      aria-labelledby="takeover-http-auth-title"
      aria-describedby="takeover-http-auth-text"
      onSubmit={submit}
    >
      <p id="takeover-http-auth-title" className="flex items-center gap-2 font-medium">
        <LockKeyhole aria-hidden className="size-4 shrink-0 text-amber-300" />
        <span className="min-w-0 break-words">Sign in to {site}</span>
      </p>
      <div id="takeover-http-auth-text" className="space-y-1.5 text-sm text-neutral-300">
        <p>
          {httpAuth.origin} asks for a username and password{httpAuth.realm ? <> for “{httpAuth.realm}”</> : null}. They go to your browser, which sends them to
          the site; {PRODUCT_NAME} doesn&apos;t keep them.
        </p>
        {httpAuth.attempt > 1 ? <p className="text-amber-200">The site didn&apos;t accept the last username and password.</p> : null}
        {unencrypted ? <p className="text-amber-200">This site doesn&apos;t use HTTPS, so the password goes over the network unencrypted.</p> : null}
      </div>
      <label className="block space-y-1 text-sm">
        <span className="text-neutral-300">Username</span>
        <input
          ref={usernameRef}
          className="w-full rounded border border-white/20 bg-neutral-950 px-2 py-1.5 text-base"
          value={username}
          onChange={(event) => setUsername(event.target.value)}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          maxLength={MAX_HTTP_AUTH_CREDENTIAL_CHARS}
          aria-invalid={colon || undefined}
        />
        {colon ? <span className="block text-xs text-amber-200">This kind of sign-in can&apos;t send a username with a colon (:).</span> : null}
      </label>
      <label className="block space-y-1 text-sm">
        <span className="text-neutral-300">Password</span>
        <input
          type="password"
          className="w-full rounded border border-white/20 bg-neutral-950 px-2 py-1.5 text-base"
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          autoComplete="off"
          maxLength={MAX_HTTP_AUTH_CREDENTIAL_CHARS}
        />
      </label>
      <div className="flex flex-wrap justify-end gap-2">
        <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" disabled={sending} onClick={() => onAnswer(null)}>
          <X aria-hidden /> Cancel
        </Button>
        <Button type="submit" disabled={sending || colon}>
          {sending ? <Loader2 aria-hidden className="animate-spin" /> : <LockKeyhole aria-hidden />} Sign in
        </Button>
      </div>
    </form>
  );
}
