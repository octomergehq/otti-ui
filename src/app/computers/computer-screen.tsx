/**
 * The live screen of one of the user's computers, such as a macOS VM:
 * `/computers/<name>`. Opening it only watches: agents go on using the screen,
 * and nothing of this page reaches it. **Take over** gives the user its
 * pointer and keyboard, from any device, a phone included, and holds the
 * agents off until **Done**, until the page closes, or until the user did
 * nothing for a few minutes, which the page counts down.
 *
 * Its picture, hands and keyboard are those of a tab's takeover (`takeover/`).
 * What a computer adds: who has it now; an arrow for the pointer of whoever
 * else uses it, since the picture shows none; its account's password; and on a
 * phone, a row with the keys its keyboard lacks and a zoom that makes the
 * window one types into readable, since a computer's screen can't be laid out
 * for a phone.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import {
  ArrowLeft,
  Check,
  ClipboardPaste,
  Command,
  Ellipsis,
  Keyboard,
  KeyRound,
  Loader2,
  Maximize,
  Minimize,
  MonitorOff,
  MousePointer2,
  MousePointerClick,
  Pause,
  Play,
  ZoomOut,
} from "lucide-react";
import {
  COMPUTER_IDLE_MS,
  COMPUTER_IDLE_WARNING_MS,
  COMPUTER_MAX_PASTE,
  type ComputerControl,
  type ComputerTakeoverConfiguration,
  type ComputerTakeoverInput,
  type ComputerTakeoverState,
  type ComputerUse,
  type ServerToViewerScreenFrame,
  type ViewerToServerScreenFrame,
} from "@ricsam/r5d-api/computer-takeover-protocol";
import { TAKEOVER_MODIFIER } from "@ricsam/r5d-api/takeover-protocol";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { RemoteAccessBadge } from "@/app/chat/worker-row";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useDocumentTitle } from "@/app/document-title";
import { coarsePointer, firstTime, hasTouch, useDarkPage, usePageHidden, useVisualViewport } from "@/app/takeover/device";
import { pressKey } from "@/app/takeover/keyboard";
import { areaKey, showsAll, SMALLEST, typingView, type Point, type Size, type View } from "@/app/takeover/layout";
import { DoneButton, Overlay, OwnBrowserSession, PausedOverlay, PointerArrow, StageTip, StatusDot, ToolbarButton, TouchCueMark, TouchStatus, TypingField, useWaysOut, Working } from "@/app/takeover/parts";
import { TakeoverConnection, type TakeoverStatus } from "@/app/takeover/takeover-connection";
import { useTakeoverStage } from "@/app/takeover/use-stage";
import { awayWords, chatName, minutesAndSeconds, noticeWords, returnedWords } from "./computer-words";
import { KeyRow } from "./key-row";
import { leavePageName, takePageName } from "./screen-page-name";

type Connection = TakeoverConnection<ComputerTakeoverConfiguration, ServerToViewerScreenFrame, ViewerToServerScreenFrame>;

const TOUCH_TIP_STORAGE_KEY = "otti.computerScreen.touchTip";
const POINTER_TIP_STORAGE_KEY = "otti.computerScreen.pointerTip";
/** A computer that says nothing for this long doesn't answer: its worker says something every few seconds. */
const SILENT_MS = 9_000;
/** What the page says in passing stays this long. */
const PASSING_MS = 5_000;
/** Room beside the picture that takes the button Type. */
const BESIDE_PX = 112;
/** Below this many CSS pixels for one of a line of text's, a person can't read what they type. A screen this wide draws
 * two pixels for one. */
const READABLE = { scale: 0.85, denseWidth: 2_000 };

/** What the user's own computer or browser keeps for itself, or a phone's keyboard doesn't have. */
const KEYS = [
  { label: "Spotlight", keys: "⌘Space", key: " ", code: "Space", modifiers: TAKEOVER_MODIFIER.Meta },
  { label: "Next app", keys: "⌘Tab", key: "Tab", code: "Tab", modifiers: TAKEOVER_MODIFIER.Meta },
  { label: "Close window", keys: "⌘W", key: "w", code: "KeyW", modifiers: TAKEOVER_MODIFIER.Meta },
  { label: "Quit app", keys: "⌘Q", key: "q", code: "KeyQ", modifiers: TAKEOVER_MODIFIER.Meta },
  { label: "Stop a command", keys: "⌃C", key: "c", code: "KeyC", modifiers: TAKEOVER_MODIFIER.Control },
  { label: "Escape", keys: "esc", key: "Escape", code: "Escape", modifiers: 0 },
] as const;

export function ComputerScreenPage({ name }: { name: string }) {
  useDocumentTitle(`${name}’s screen`);
  useDarkPage();
  return (
    <OwnBrowserSession
      signIn={`Sign in as the owner of ${name} to see its screen.`}
      desktop="A computer’s screen is shown in your browser: it needs your browser session, which the desktop app doesn’t use."
    >
      <ScreenViewer address={name} />
    </OwnBrowserSession>
  );
}

function ScreenViewer({ address }: { address: string }) {
  const viewport = useVisualViewport();
  const connectionRef = useRef<Connection | null>(null);
  const [status, setStatus] = useState<TakeoverStatus>({ phase: "connecting", attempt: 0, code: null, message: null });
  const [computer, setComputer] = useState({ name: address, restricted: false });
  const { name } = computer;
  const [state, setState] = useState<ComputerTakeoverState | null>(null);
  const [control, setControl] = useState<ComputerControl>({ state: "watching" });
  const [use, setUse] = useState<ComputerUse>({ usedBy: null, askedBy: null, elsewhere: false });
  const [pointer, setPointer] = useState<{ x: number; y: number; pressed: boolean } | null>(null);
  const [paused, setPaused] = useState(false);
  const hidden = usePageHidden();
  const [touch] = useState(coarsePointer);
  const [touchScreen] = useState(hasTouch);
  const [pointerMode, setPointerMode] = useState(false);
  /** Modifiers held for the next key by the row above a phone's keyboard. */
  const [held, setHeld] = useState(0);
  const [closed, setClosed] = useState(false);
  /** What a touch screen does here, the first time on a device. */
  const [tip, setTip] = useState<{ title: string; text: string } | null>(null);
  /** What the page says in passing, such as that the screen has another size. */
  const [passing, setPassing] = useState<string | null>(null);
  /** Why the user no longer has the screen, until they do something about it: they may have been away. */
  const [returned, setReturned] = useState<string | null>(null);
  const [hinted, setHinted] = useState(0);
  /** The key above a phone's keyboard was tapped that stands for the VM's password: its words show, and typing it takes
   * another tap. In a website's sign-in the sign alone would pass for the user's own password. */
  const [passwordAsked, setPasswordAsked] = useState(false);
  /** An agent sent the user here to do something. */
  const [asked] = useState(() => new URLSearchParams(window.location.search).has("asked"));
  const askedNow = useRef(asked);
  const waysOut = useWaysOut(APP_ROUTE_PATHS.settingsWorkers);

  /** The user has the screen, or gets it as soon as an agent's step is over or the connection is back. */
  const [page] = useState(() => takePageName(address));
  const wants = useRef(page.had);
  /** When agents get the screen back without input, and when the computer last said something. */
  const until = useRef(0);
  const heard = useRef(Date.now());

  const live = status.phase === "live" && state?.answers === true;
  const mine = live && control.state === "yours";
  const has = control.state !== "watching";

  const connection = () => connectionRef.current;
  const send = useCallback((event: ComputerTakeoverInput) => {
    const current = connectionRef.current;
    if (!current?.live || !wants.current) return;
    until.current = Date.now() + COMPUTER_IDLE_MS;
    current.send({ type: "input", event });
  }, []);
  const pasteText = (text: string) => {
    if (text.length > COMPUTER_MAX_PASTE) toast.info("The text was cut", `Only its first ${COMPUTER_MAX_PASTE.toLocaleString("en")} characters were pasted.`);
    send({ kind: "paste", text: text.slice(0, COMPUTER_MAX_PASTE) });
  };
  const holding = useRef(0);
  holding.current = held;
  const takeHeld = () => {
    if (holding.current) setHeld(0);
    return holding.current;
  };
  /** Set while the page zooms by itself, for typing: the view it goes back to. */
  const typingZoom = useRef<{ before: View | null } | null>(null);
  const stage = useTakeoverStage({
    live: mine,
    watches: !mine,
    macHost: true,
    ownClipboard: true,
    pointerMode,
    typesInto: state?.front,
    send,
    paste: pasteText,
    takeHeld,
    watcherClicked: () => setHinted((count) => count + 1),
    zoomed: () => (typingZoom.current = null),
  });
  const { picture, view, fit, fullStage, zoom, setZoom, focus, typing, touchCue, draw, toggleKeyboard, resumeTyping } = stage;

  // Pictures at the size they are looked at: a zoomed one needs more of the screen's own pixels.
  const wanted = useRef({ stage: fullStage, zoomed: 1 });
  wanted.current = { stage: fullStage, zoomed: view && fit ? Math.max(1, view.scale / fit) : 1 };
  const configuration = useCallback((): ComputerTakeoverConfiguration => {
    const size = wanted.current.stage ?? { width: window.innerWidth, height: window.innerHeight - 48 };
    const pixels = (length: number) => Math.round(Math.min(4096, Math.max(160, length * Math.min(2, Math.max(1, window.devicePixelRatio || 1)) * wanted.current.zoomed)));
    return { maxWidth: pixels(size.width), maxHeight: pixels(size.height), quality: 40 };
  }, []);

  const lastSize = useRef<Size | null>(null);
  useEffect(() => {
    const current: Connection = new TakeoverConnection({
      path: () => `/api/user/computers/${encodeURIComponent(address)}/screen/stream?page=${encodeURIComponent(page.name)}`,
      configuration: configuration(),
      // A VM that is off may be back at any time: the page waits for it as long as it shows.
      retryBudgetMs: null,
      status(next) {
        heard.current = Date.now();
        setStatus(next);
        // The user keeps the screen while the connection comes back.
        if (next.phase === "connecting" && wants.current) setControl({ state: "taking" });
      },
      opened() {
        if (wants.current) current.send({ type: "take", again: true });
      },
      picture(next) {
        heard.current = Date.now();
        const { width, height } = next, before = lastSize.current;
        lastSize.current = { width, height };
        if (before && (before.width !== width || before.height !== height)) {
          setZoom(null);
          setPassing(`The screen is ${width} × ${height} now`);
        }
        draw(next);
      },
      frame(frame) {
        switch (frame.type) {
          case "attached":
            return setComputer(frame.computer);
          case "started":
          case "state":
            heard.current = Date.now();
            return setState(frame.state);
          case "pointer":
            return setPointer({ x: frame.x, y: frame.y, pressed: frame.pressed });
          case "use":
            return setUse({ usedBy: frame.usedBy, askedBy: frame.askedBy, elsewhere: frame.elsewhere });
          case "notice": {
            const { title, text } = noticeWords(frame.code, frame.message);
            return void toast.info(title, text);
          }
          case "control": {
            const { type: _, ...next } = frame;
            if (next.state === "watching") {
              wants.current = false;
              setReturned(returnedWords(next.reason));
            }
            if (next.state === "yours") {
              until.current = Date.now() + next.leftMs;
              if (askedNow.current) setPassing("Press Done when finished: then the chat goes on");
              askedNow.current = false;
            }
            return setControl(next);
          }
        }
      },
    });
    connectionRef.current = current;
    current.connect();
    return () => {
      if (wants.current) current.send({ type: "release" });
      current.dispose();
      connectionRef.current = null;
    };
  }, [address]);

  useEffect(() => {
    if (!fullStage) return;
    const timer = setTimeout(() => connection()?.configure(configuration()), 250);
    return () => clearTimeout(timer);
  }, [fullStage, view?.scale, fit]);
  useEffect(() => {
    connection()?.setPaused(paused || hidden);
    // Back on the page, the user is there.
    if (!hidden && wants.current && connection()?.live) connection()?.send({ type: "stay" });
  }, [paused, hidden]);

  // A page that goes away, or that a phone unloads while it shows another app, comes back to its screen.
  useEffect(() => {
    const leave = () => leavePageName(address, wants.current && document.visibilityState === "hidden" ? page.name : null);
    const unload = () => leavePageName(address, wants.current ? page.name : null);
    document.addEventListener("visibilitychange", leave);
    window.addEventListener("pagehide", unload);
    return () => {
      document.removeEventListener("visibilitychange", leave);
      window.removeEventListener("pagehide", unload);
      leavePageName(address, null);
    };
  }, [address, page]);

  useEffect(() => {
    if (!passing) return;
    const timer = setTimeout(() => setPassing(null), PASSING_MS);
    return () => clearTimeout(timer);
  }, [passing]);
  useEffect(() => {
    if (mine) resumeTyping();
    else {
      setPointerMode(false);
      setHeld(0);
      if (coarsePointer()) stage.fieldRef.current?.blur();
    }
  }, [mine, resumeTyping]);

  // A phone shows a whole Mac's screen too small to read: while one types, the page zooms in on the window that takes the
  // typing, or on what was last tapped. It also goes there from where two fingers had zoomed to, when that is elsewhere.
  const readable = picture && picture.width >= READABLE.denseWidth ? READABLE.scale / 2 : READABLE.scale;
  const front = state?.front;
  useEffect(() => {
    if (!touch) return;
    if (typing && focus && view && stage.stage && (view.scale < readable * SMALLEST || (zoom && front && !showsAll(view, stage.stage, front)))) typingZoom.current = { before: zoom };
    if (!typing && typingZoom.current) {
      setZoom(typingZoom.current.before);
      typingZoom.current = null;
    }
    // Held keys show in the row above the keyboard, and go with it.
    if (!typing) setHeld(0);
  }, [typing]);
  // The keyboard takes its part of the stage step by step, and a dialog may come up meanwhile.
  useEffect(() => {
    if (typing && typingZoom.current && focus && stage.stage) setZoom(typingView(focus, stage.stage, readable));
  }, [typing, stage.stage, areaKey(front)]);

  const hasPicture = picture !== null;
  useEffect(() => {
    if (touch && hasPicture && mine && firstTime(TOUCH_TIP_STORAGE_KEY))
      setTip({ title: "Two fingers zoom and move the picture", text: "Tap to click, move one finger to scroll, and hold a finger still to drag. Pointer mode, in More, moves the pointer without clicking." });
  }, [touch, hasPicture, mine]);

  const now = useClock(status.phase === "live" || has);
  // Paused, the computer says nothing: its silence counts from when the picture goes on.
  const streams = status.phase === "live" && !paused && !hidden, streamed = useRef(false);
  if (streams && !streamed.current) heard.current = Date.now();
  streamed.current = streams;
  const silentFor = streams ? now - heard.current : 0, silent = silentFor > SILENT_MS;
  const leftMs = control.state === "yours" ? until.current - now : Number.POSITIVE_INFINITY;

  const takeOver = () => {
    wants.current = true;
    setReturned(null);
    setPaused(false);
    setControl({ state: "taking" });
    connection()?.send({ type: "take" });
  };
  const done = () => {
    wants.current = false;
    setControl({ state: "watching" });
    connection()?.send({ type: "release" });
    // An agent's link brought the user here: they go back to its chat.
    if (!asked) return;
    waysOut.leave(() => {
      if (waysOut.leads()) return waysOut.back();
      connection()?.end();
      setClosed(true);
    });
  };
  const stay = () => {
    until.current = Date.now() + COMPUTER_IDLE_MS;
    connection()?.send({ type: "stay" });
  };
  const press = (key: string, code: string, modifiers: number) => pressKey(send, key, code, modifiers);
  const typePassword = () => {
    setPasswordAsked(false);
    connection()?.send({ type: "password" });
  };
  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) pasteText(text);
      else toast.info("The clipboard holds no text");
    } catch {
      toast.error("Couldn’t read the clipboard", "Allow clipboard access, or paste with the keyboard’s Paste.");
    }
  };
  const togglePointerMode = () => {
    const next = !pointerMode;
    setPointerMode(next);
    if (next && firstTime(POINTER_TIP_STORAGE_KEY)) setTip({ title: "Pointer mode", text: "One finger moves the mouse pointer without clicking, for what shows on hover. A tap clicks. Turn it off to scroll again." });
  };

  const ended = closed ? { code: "ended", message: "You gave the screen back. You can close this page and go back to the chat." } : status.phase === "ended" ? status : null;
  const away = status.phase === "connecting" ? awayWords(name, status.code, status.message) : status.phase === "live" && state?.answers === false ? awayWords(name, "window_away", null) : null;
  const connecting = !ended && !away && status.phase !== "live";
  const offersPassword = mine && state.password && state.passwordField;
  useEffect(() => {
    if (!offersPassword) setPasswordAsked(false);
  }, [offersPassword]);
  const typeHere = mine && touch && !typing;
  // A phone held sideways has room beside the picture, not below it, where the Dock is.
  const beside = view && picture && fullStage ? fullStage.width - view.x - picture.width * view.scale : 0;
  const typeButton = typeHere ? (
    <button type="button" className={cn(PILL, "bg-emerald-600")} onClick={toggleKeyboard}>
      <Keyboard aria-hidden className="size-4" /> Type
    </button>
  ) : null;
  const showPicture = !!view && hasPicture && !ended && !away;

  return (
    <div className="fixed inset-x-0 top-0 flex flex-col overflow-hidden overscroll-none bg-neutral-950 text-neutral-100" style={{ height: viewport.height, transform: `translateY(${viewport.top}px)` }}>
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-white/10 px-2">
        {has && !ended ? (
          <DoneButton label="Done: give the screen back to agents" onClick={done} />
        ) : waysOut.leads() ? (
          <ToolbarButton label="Back" onClick={() => waysOut.leave(waysOut.back)}>
            <ArrowLeft aria-hidden />
          </ToolbarButton>
        ) : null}
        <div className="ml-1 min-w-0 flex-1 leading-tight">
          <p className="flex items-center gap-1.5 text-sm font-medium" title={name}>
            <span className="truncate">{name}</span>
            {computer.restricted ? <RemoteAccessBadge access="restricted" className="bg-amber-400/20 text-amber-200" /> : null}
          </p>
          <p className="flex items-center gap-1.5 truncate text-xs text-neutral-400">
            {ended ? <StatusDot status={{ phase: "ended", ...ended }} paused={false} /> : <StatusDot status={away || silent ? { phase: "starting" } : status} paused={paused || hidden} word={silent ? "No answer" : undefined} />}
            {ended || away ? <span className="truncate">No picture</span> : <WhoHasIt control={control} use={use} />}
          </p>
        </div>
        {ended ? null : (
          <>
            {mine ? (
              <>
                {offersPassword ? (
                  <Button type="button" size="sm" variant="ghost" className="text-amber-200 hover:bg-white/10 hover:text-amber-100 max-sm:hidden" onPointerDown={(event) => event.preventDefault()} onClick={typePassword}>
                    <KeyRound aria-hidden /> Type the VM’s password
                  </Button>
                ) : null}
                {touchScreen ? (
                  <ToolbarButton label={typing ? "Hide the keyboard" : "Type: show the keyboard"} active={typing} onClick={toggleKeyboard}>
                    <Keyboard aria-hidden />
                  </ToolbarButton>
                ) : null}
                <ToolbarButton label="Paste this device’s clipboard" onClick={() => void pasteClipboard()} className="max-[380px]:hidden">
                  <ClipboardPaste aria-hidden />
                </ToolbarButton>
              </>
            ) : has ? null : (
              <Button type="button" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={takeOver} disabled={!live}>
                <MousePointerClick aria-hidden className="max-[420px]:hidden" /> Take over
              </Button>
            )}
            <ToolbarButton label={paused ? "Resume the live picture" : "Pause the live picture"} onClick={() => setPaused((value) => !value)} className="max-[420px]:hidden">
              {paused ? <Play aria-hidden /> : <Pause aria-hidden />}
            </ToolbarButton>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button type="button" variant="ghost" size="icon-sm" className="text-neutral-200 hover:bg-white/10 hover:text-white" aria-label="More">
                  <Ellipsis aria-hidden />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent
                align="end"
                // Typing goes on after the menu; a phone's keyboard stays closed.
                onCloseAutoFocus={(event) => {
                  event.preventDefault();
                  if (mine) resumeTyping();
                }}
              >
                {mine ? (
                  <>
                    {state.password ? (
                      <DropdownMenuItem onSelect={typePassword} disabled={!state.passwordField}>
                        <KeyRound aria-hidden />
                        <span className="flex flex-col">
                          Type the VM’s password
                          {state.passwordField ? null : <span className="text-xs text-muted-foreground">Once a password field has the focus</span>}
                        </span>
                      </DropdownMenuItem>
                    ) : null}
                    <DropdownMenuSub>
                      <DropdownMenuSubTrigger>
                        <Command aria-hidden /> Press keys
                      </DropdownMenuSubTrigger>
                      <DropdownMenuSubContent>
                        {KEYS.map(({ label, keys, key, code, modifiers }) => (
                          <DropdownMenuItem key={keys} onSelect={() => press(key, code, modifiers)}>
                            {label} <DropdownMenuShortcut>{keys}</DropdownMenuShortcut>
                          </DropdownMenuItem>
                        ))}
                      </DropdownMenuSubContent>
                    </DropdownMenuSub>
                    <DropdownMenuItem onSelect={() => void pasteClipboard()} className="min-[381px]:hidden">
                      <ClipboardPaste aria-hidden /> Paste clipboard
                    </DropdownMenuItem>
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
                  </>
                ) : null}
                {zoom ? (
                  <DropdownMenuItem onSelect={() => setZoom(null)}>
                    <ZoomOut aria-hidden /> Reset zoom
                  </DropdownMenuItem>
                ) : null}
                <DropdownMenuItem onSelect={() => setPaused((value) => !value)} className="min-[421px]:hidden">
                  {paused ? <Play aria-hidden /> : <Pause aria-hidden />} {paused ? "Resume the picture" : "Pause the picture"}
                </DropdownMenuItem>
                <FullScreenItem />
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        )}
      </header>
      <div ref={stage.stageRef} className="relative min-h-0 flex-1 touch-none overflow-hidden select-none" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}>
        <canvas
          ref={stage.canvasRef}
          role="img"
          aria-label={`Live picture of ${name}’s screen`}
          className={cn(
            // The edge lies on the picture: at the stage's own edges it would be cut off.
            "absolute bg-neutral-900 shadow-lg outline-2 -outline-offset-2 transition-[outline-color,opacity] duration-200",
            mine ? "outline-emerald-500" : "outline-transparent",
            !showPicture && "invisible",
            (paused || hidden || connecting || silent) && "opacity-50",
          )}
          style={view && picture ? { left: view.x, top: view.y, width: picture.width * view.scale, height: picture.height * view.scale } : undefined}
        />
        {showPicture && !mine && pointer ? <OthersPointer pointer={pointer} view={view} /> : null}
        {showPicture && mine && touchCue ? <TouchCueMark cue={touchCue} view={view} /> : null}
        {showPicture && mine ? <TouchStatus pressing={touchCue?.kind === "press"} pointerMode={pointerMode} raised={typeHere || offersPassword} onPointerModeOff={togglePointerMode} /> : null}

        {connecting ? (
          <Working translucent={hasPicture}>{status.phase === "starting" ? "Starting the live picture…" : status.phase === "connecting" && status.attempt ? (status.message ?? "Connecting again…") : `Connecting to ${name}…`}</Working>
        ) : null}
        {!ended && live && !hasPicture ? <Working>Waiting for the first picture…</Working> : null}
        {away && !ended ? (
          <Overlay control>
            <MonitorOff aria-hidden className="size-8 opacity-60" />
            <div className="max-w-sm space-y-2">
              <p className="text-base font-medium">{away.title}</p>
              <p className="text-sm opacity-80">{away.text}</p>
            </div>
            <p className="flex items-center gap-2 text-xs opacity-60">
              <Loader2 aria-hidden className="size-3.5 animate-spin" /> Trying again…
            </p>
          </Overlay>
        ) : null}
        {!ended && !away && paused ? <PausedOverlay onResume={() => setPaused(false)}>Paused: nothing is streamed until you resume.</PausedOverlay> : null}

        {tip && mine && !paused && !(typing && touch) ? (
          <StageTip key={tip.title} title={tip.title} onClose={() => setTip(null)}>
            {tip.text}
          </StageTip>
        ) : null}
        {!ended && !away && !paused ? (
          <Notes>
            {silent ? (
              <Note tone="warning">
                No answer from {name} for {Math.round(silentFor / 1_000)} s. The VM may be paused, or its Mac asleep.
              </Note>
            ) : null}
            {leftMs < COMPUTER_IDLE_WARNING_MS ? (
              <Note tone="warning" action={{ label: "Keep it", run: stay }}>
                Agents get the screen back in <span className="tabular-nums">{minutesAndSeconds(leftMs)}</span>
              </Note>
            ) : null}
            {passing ? <Note>{passing}</Note> : null}
            {live && !has && hasPicture && (returned || asked || hinted) ? (
              <Note key={hinted} nudge={hinted > 0} action={{ label: returned ? "Take over again" : "Take over", run: takeOver }}>
                {returned ?? (hinted ? "You’re only watching." : "Take over to click and type here.")}
              </Note>
            ) : null}
            {offersPassword && (passwordAsked || !(typing && touch)) ? (
              <button type="button" className={cn(PILL, "bg-amber-300 text-neutral-950", !passwordAsked && "sm:hidden")} onPointerDown={(event) => event.preventDefault()} onClick={typePassword}>
                <KeyRound aria-hidden className="size-4" /> Type the VM’s password
              </button>
            ) : null}
            {beside < BESIDE_PX ? typeButton : null}
          </Notes>
        ) : null}
        {!ended && !away && !paused && beside >= BESIDE_PX ? (
          <div data-takeover-control className="pointer-events-none absolute right-0 bottom-4 flex justify-center" style={{ width: beside }}>
            {typeButton}
          </div>
        ) : null}

        {ended ? (
          <Overlay control>
            <div className="max-w-sm space-y-4 text-center">
              <p className="text-base font-medium">{ended.code === "ended" ? "Done" : ended.code === "computer_unknown" ? "No such computer" : "The live picture stopped"}</p>
              <p className="text-sm opacity-80">{ended.message}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  type="button"
                  className="bg-emerald-600 text-white hover:bg-emerald-500"
                  onClick={() => {
                    setClosed(false);
                    connection()?.restart();
                  }}
                >
                  {closed ? "Watch the screen" : "Try again"}
                </Button>
                <Button type="button" variant="secondary" onClick={waysOut.back}>
                  Back
                </Button>
              </div>
            </div>
          </Overlay>
        ) : null}
      </div>
      {mine && typing && touch ? <KeyRow held={held} onHold={setHeld} onPress={(key) => press(key, key, takeHeld())} hasPassword={state.password} passwordAsked={passwordAsked} onPassword={offersPassword ? () => setPasswordAsked((asked) => !asked) : undefined} /> : null}
      <TypingField fieldRef={stage.fieldRef} label={`Type into ${name}`} />
    </div>
  );
}

/** Who has the screen, after the word that it is live. */
function WhoHasIt({ control, use }: { control: ComputerControl; use: ComputerUse }) {
  const chat = control.state === "watching" ? use.usedBy : use.askedBy;
  const named = chat?.path ? (
    <a href={chat.path} target="_blank" rel="noopener" className="truncate font-medium text-neutral-200 underline decoration-white/30 underline-offset-2 hover:decoration-white">
      {chatName(chat)}
    </a>
  ) : chat ? (
    <span className="truncate">{chatName(chat)}</span>
  ) : null;
  if (control.state === "taking") return <span className="truncate">Taking over…</span>;
  if (control.state === "yours")
    return named ? (
      <>
        {named}
        <span className="shrink-0">waits for it</span>
      </>
    ) : (
      <span className="truncate">
        <span className="max-sm:hidden">You have the screen: </span>
        <span className="max-sm:inline-block max-sm:first-letter:uppercase">agents wait</span>
      </span>
    );
  if (use.elsewhere)
    return (
      <span className="truncate">
        <span className="max-sm:hidden">You have it </span>
        <span className="max-sm:inline-block max-sm:first-letter:uppercase">on another device</span>
      </span>
    );
  return named ? (
    <>
      {named}
      <span className="shrink-0">uses it</span>
    </>
  ) : (
    <span className="truncate">No chat uses it now</span>
  );
}

/** The pointer of whoever uses the screen, an agent or the user on another device, with a ring where it clicks. */
function OthersPointer({ pointer, view }: { pointer: Point & { pressed: boolean }; view: View }) {
  const [clicks, setClicks] = useState(0);
  const { pressed } = pointer;
  useEffect(() => {
    if (pressed) setClicks((count) => count + 1);
  }, [pressed]);
  return (
    <div aria-hidden className="pointer-events-none absolute size-0 transition-[left,top] duration-100 ease-linear" style={{ left: view.x + (pointer.x + 0.5) * view.scale, top: view.y + (pointer.y + 0.5) * view.scale }}>
      {clicks ? <span key={clicks} className="absolute -top-4 -left-4 size-8 rounded-full border-2 border-sky-400 bg-sky-400/30 [animation:otti-click_550ms_ease-out_forwards]" /> : null}
      <PointerArrow />
    </div>
  );
}

const PILL = "pointer-events-auto flex items-center gap-2 rounded-full px-4 py-2 text-sm font-medium text-white shadow-lg";

/** What the page says over the foot of the picture, the most lasting lowest. */
function Notes({ children }: { children: ReactNode }) {
  return (
    <div data-takeover-control className="pointer-events-none absolute inset-x-3 bottom-4 flex flex-col items-center gap-2">
      {children}
    </div>
  );
}
function Note({ tone, nudge, action, children }: { tone?: "warning"; nudge?: boolean; action?: { label: string; run: () => void }; children: ReactNode }) {
  return (
    <div
      role="status"
      className={cn(
        "pointer-events-auto flex max-w-full items-center gap-3 rounded-full bg-neutral-900/95 py-1.5 pl-4 text-sm shadow-xl ring-1",
        action ? "pr-1.5" : "pr-4",
        tone === "warning" ? "text-amber-100 ring-amber-400/50" : "text-neutral-100 ring-white/20",
        nudge && "animate-in duration-200 zoom-in-90",
      )}
    >
      <span className="min-w-0">{children}</span>
      {action ? (
        <Button type="button" size="sm" className="rounded-full bg-emerald-600 text-white hover:bg-emerald-500" onPointerDown={(event) => event.preventDefault()} onClick={action.run}>
          {action.label}
        </Button>
      ) : null}
    </div>
  );
}

/** Full screen, where the browser has it for a page (a phone's doesn't). */
function FullScreenItem() {
  const full = typeof document !== "undefined" && document.fullscreenElement !== null;
  if (typeof document === "undefined" || !document.fullscreenEnabled) return null;
  return (
    <DropdownMenuItem onSelect={() => void (full ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => undefined)}>
      {full ? <Minimize aria-hidden /> : <Maximize aria-hidden />} {full ? "Leave full screen" : "Full screen"}
    </DropdownMenuItem>
  );
}

/** The time, a few times a second while something counts on it. */
function useClock(runs: boolean): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!runs) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 500);
    return () => clearInterval(timer);
  }, [runs]);
  return now;
}
