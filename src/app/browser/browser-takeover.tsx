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
 * On a phone the tab is laid out at the phone's screen size while it is taken
 * over (Fit, on by default for small screens) and given its own size back
 * after; taps click, one finger scrolls, touch and hold presses the mouse
 * button so the finger drags, and two fingers zoom the picture. Pointer mode
 * makes one finger move the page's pointer instead of scrolling, for what the
 * page shows on hover. Typing goes through a hidden text field, which is what
 * makes the phone's keyboard appear: the keyboard button opens it, and so does
 * a tap on a field.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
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
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { onlySignInChoice, signInLabel, useSignIn, useSignInProviders } from "@/app/sign-in";
import { authClient } from "@/platform-lib/auth-client";
import {
  TAKEOVER_MAX_TEXT,
  TAKEOVER_MODIFIER,
  type TakeoverConfiguration,
  type TakeoverHttpAuth,
  type TakeoverInput,
  type TakeoverTabState,
} from "@ricsam/r5d-api/browser-takeover-protocol";
import { MAX_HTTP_AUTH_CREDENTIAL_CHARS } from "@ricsam/r5d-api/browser-http-auth-input";
import { TakeoverConnection, type TakeoverStatus } from "./takeover-connection";
import { PRODUCT_NAME } from "@/app/product-name";
import { useDocumentTitle } from "@/app/document-title";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { entryMark, stepBack } from "@/app/navigation/app-history";
import { browserComputer } from "../../../shared/browser-tab-link";
import { inDesktop } from "@/app/desktop/bridge";
import { openInBrowser } from "@/app/desktop/browser-only";

type Size = { width: number; height: number };
type View = { scale: number; x: number; y: number };
/** A pinch-zoomed picture: its scale and where it sits on the stage. */
type Zoom = { scale: number; x: number; y: number };
/** What touch does with the page's pointer, drawn over the picture at a point
 * in the tab's CSS pixels: the mouse button a held finger keeps down, or
 * where pointer mode left the pointer. */
type TouchCue = { kind: "press" | "pointer"; x: number; y: number };

const FIT_STORAGE_KEY = "r5d.browserTakeover.fit";
/** Set once a touch screen was told how to drag, and how pointer mode works: nothing on the page shows either. */
const TOUCH_TIP_STORAGE_KEY = "r5d.browserTakeover.touchTip";
const POINTER_TIP_STORAGE_KEY = "r5d.browserTakeover.pointerTip";
const MAX_ZOOM = 4;
/** Zero-width spaces before the caret of the hidden field, so that a phone's
 * Backspace always has something to delete and reports it. */
const SENTINEL = "\u200b".repeat(8);
const MODIFIER_KEYS = new Set(["Shift", "Control", "Alt", "Meta", "CapsLock", "AltGraph", "Fn", "OS"]);
const TAP_SLOP_PX = 10;
const DOUBLE_TAP_MS = 350;
/** A finger held still this long presses the page's mouse button there (in pointer mode it only points). */
const HOLD_MS = 450;

const isApple = () => typeof navigator !== "undefined" && /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent);
const coarsePointer = () => typeof matchMedia !== "undefined" && matchMedia("(pointer: coarse)").matches;
const smallScreen = () => typeof matchMedia !== "undefined" && matchMedia("(max-width: 820px)").matches;
/** A tip shown once per device. */
const tipOnce = (key: string, title: string, description: string) => {
  if (typeof localStorage === "undefined" || localStorage.getItem(key)) return;
  localStorage.setItem(key, "1");
  toast.info(title, description);
};

/** Shortcuts as the remote browser's system has them. A Mac's (`macHost`):
 * another platform's Control shortcuts are its Command ones, and Control with
 * the arrows or Backspace (word moves) is its Option. Linux's, for a browser
 * in a server's container: an Apple device's Command
 * shortcuts are its Control ones, and Option with the arrows or Backspace is
 * its Control. */
function modifierMask(event: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key?: string }, macHost = true): number {
  let alt = event.altKey,
    control = event.ctrlKey,
    meta = event.metaKey;
  const wordKey = !!event.key && ["ArrowLeft", "ArrowRight", "Backspace", "Delete"].includes(event.key);
  if (macHost && !isApple() && control) {
    control = false;
    if (wordKey) alt = true;
    else meta = true;
  } else if (!macHost && isApple()) {
    if (meta) {
      meta = false;
      control = true;
    } else if (alt && wordKey) {
      alt = false;
      control = true;
    }
  }
  return (alt ? TAKEOVER_MODIFIER.Alt : 0) | (control ? TAKEOVER_MODIFIER.Control : 0) | (meta ? TAKEOVER_MODIFIER.Meta : 0) | (event.shiftKey ? TAKEOVER_MODIFIER.Shift : 0);
}

/** How many characters a person sees in `text`: one Backspace deletes one. */
function graphemes(text: string): number {
  if (!text) return 0;
  const Segmenter = (Intl as { Segmenter?: typeof Intl.Segmenter }).Segmenter;
  if (Segmenter) return [...new Segmenter(undefined, { granularity: "grapheme" }).segment(text)].length;
  return [...text].length;
}

function defaultLayout(stage: Size, full: Size, picture: Size, focusY: number | null): View {
  const scale = Math.min(full.width / picture.width, full.height / picture.height);
  const width = picture.width * scale,
    height = picture.height * scale;
  let y = (full.height - height) / 2;
  // The phone's keyboard took part of the stage: keep the point last tapped in sight.
  if (stage.height < full.height - 1 && focusY !== null) {
    const at = y + focusY * scale,
      bottom = stage.height - 32;
    if (at > bottom) y -= at - bottom;
    y = Math.max(Math.min(stage.height - height, 0), Math.min(y, Math.max(0, (full.height - height) / 2)));
  }
  return { scale, x: (stage.width - width) / 2, y };
}

function clampZoom(zoom: Zoom, stage: Size, picture: Size): View {
  const width = picture.width * zoom.scale,
    height = picture.height * zoom.scale;
  const x = width <= stage.width ? (stage.width - width) / 2 : Math.min(0, Math.max(stage.width - width, zoom.x));
  const y = height <= stage.height ? (stage.height - height) / 2 : Math.min(0, Math.max(stage.height - height, zoom.y));
  return { scale: zoom.scale, x, y };
}

/** The visible part of the window: on a phone, what the keyboard leaves. */
function useVisualViewport() {
  const read = () => {
    const viewport = typeof window !== "undefined" ? window.visualViewport : null;
    return viewport ? { height: viewport.height, top: viewport.offsetTop } : { height: typeof window !== "undefined" ? window.innerHeight : 800, top: 0 };
  };
  const [box, setBox] = useState(read);
  useEffect(() => {
    const viewport = window.visualViewport;
    const update = () => setBox(read());
    viewport?.addEventListener("resize", update);
    viewport?.addEventListener("scroll", update);
    window.addEventListener("resize", update);
    return () => {
      viewport?.removeEventListener("resize", update);
      viewport?.removeEventListener("scroll", update);
      window.removeEventListener("resize", update);
    };
  }, []);
  return box;
}

/** A tab link opened in takeover mode. */
export function BrowserTakeoverPage({ tabId }: { tabId: string }) {
  const session = authClient.useSession();
  const { signIn, pending, error } = useSignIn(typeof window === "undefined" ? `/browser/tabs/${encodeURIComponent(tabId)}/takeover` : `${window.location.pathname}${window.location.search}`);
  const providers = useSignInProviders(!session.isPending && !session.data);
  // The viewer names the tab's page once it knows it.
  useDocumentTitle("Take over a tab");
  if (session.isPending) return <Centered><Loader2 aria-hidden className="size-6 animate-spin opacity-70" /></Centered>;
  if (!session.data)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="opacity-80">Sign in as the browser's owner to take over this tab.</p>
          <Button type="button" onClick={() => signIn(onlySignInChoice(providers.data))} disabled={pending}>
            {pending ? <Loader2 aria-hidden className="size-4 animate-spin" /> : null}
            {signInLabel(providers.data)}
          </Button>
          {error ? <p className="text-red-400">{error}</p> : null}
        </div>
      </Centered>
    );
  // Inside Otti Desktop the window has no browser session, which a takeover needs: it opens in the browser.
  if (inDesktop)
    return (
      <Centered>
        <div className="max-w-sm space-y-3 text-center text-sm">
          <p className="opacity-80">Taking over a tab is done in your browser: it needs your browser session, which Otti Desktop doesn&apos;t use.</p>
          <Button type="button" onClick={() => void openInBrowser()}>
            Open in browser
          </Button>
        </div>
      </Centered>
    );
  return <TakeoverViewer tabId={tabId} />;
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="fixed inset-0 flex items-center justify-center bg-neutral-950 p-6 text-neutral-100">{children}</div>;
}

function TakeoverViewer({ tabId }: { tabId: string }) {
  const viewport = useVisualViewport();
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const connectionRef = useRef<TakeoverConnection | null>(null);
  const [status, setStatus] = useState<TakeoverStatus>({ phase: "connecting", attempt: 0, message: null });
  const [info, setInfo] = useState<{ browser: { id: string; label: string; platform?: string | null; front?: boolean }; title: string | null; url: string | null } | null>(null);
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
  const [picture, setPicture] = useState<Size | null>(null);
  const [stage, setStage] = useState<Size | null>(null);
  /** The stage without the phone's keyboard: the size Fit lays the tab out at. */
  const [fullStage, setFullStage] = useState<Size | null>(null);
  const [zoom, setZoom] = useState<Zoom | null>(null);
  const [focusY, setFocusY] = useState<number | null>(null);
  const [fit, setFit] = useState(() => {
    const saved = typeof localStorage !== "undefined" ? localStorage.getItem(FIT_STORAGE_KEY) : null;
    return saved === null ? smallScreen() : saved === "1";
  });
  const [paused, setPaused] = useState(false);
  const [hidden, setHidden] = useState(() => typeof document !== "undefined" && document.visibilityState === "hidden");
  const [typing, setTyping] = useState(false);
  const [touch] = useState(coarsePointer);
  /** A touch screen, also one beside a mouse: it gets pointer mode. */
  const [touchScreen] = useState(() => coarsePointer() || (typeof navigator !== "undefined" && navigator.maxTouchPoints > 0));
  /** One finger moves the page's pointer instead of scrolling. Each takeover starts without it. */
  const [pointerMode, setPointerMode] = useState(false);
  const [touchCue, setTouchCue] = useState<TouchCue | null>(null);
  const [closed, setClosed] = useState(false);
  const [promptText, setPromptText] = useState("");
  const present = api.presentUserBrowserTab.useMutation();
  // What the input handlers read without re-binding.
  const live = useRef({
    view: { scale: 1, x: 0, y: 0 } as View,
    picture: null as Size | null,
    stage: null as Size | null,
    fullStage: null as Size | null,
    zoom: null as Zoom | null,
    started: false,
    pointerMode: false,
    macHost: true,
  });

  const view: View | null =
    picture && stage && fullStage ? (zoom ? clampZoom(zoom, stage, picture) : defaultLayout(stage, fullStage, picture, typing ? focusY : null)) : null;
  live.current = { ...live.current, view: view ?? live.current.view, picture, stage, fullStage, zoom, started: status.phase === "live", pointerMode, macHost };

  const configuration = useCallback((): TakeoverConfiguration => {
    const size = live.current.fullStage ?? { width: window.innerWidth, height: window.innerHeight - 48 };
    const ratio = Math.min(2, Math.max(1, window.devicePixelRatio || 1));
    const clamp = (value: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, value)));
    return {
      maxWidth: clamp(size.width * ratio, 160, 4096),
      maxHeight: clamp(size.height * ratio, 160, 4096),
      quality: 60,
      viewport: fit ? { width: clamp(size.width, 320, 4096), height: clamp(size.height, 320, 4096) } : null,
    };
  }, [fit]);

  // The stage's size; while the keyboard is open it shrinks, and Fit keeps the size from before.
  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const next = { width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) };
      setStage((current) => (current && current.width === next.width && current.height === next.height ? current : next));
      if (document.activeElement !== fieldRef.current || !coarsePointer())
        setFullStage((current) => (current && current.width === next.width && Math.abs(current.height - next.height) < 2 ? current : next));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // The connection: one per page, settings sent as they change.
  useEffect(() => {
    /** The passkey prompt last reported, so that its end is told. */
    let passkey: string | null = null;
    const connection = new TakeoverConnection(tabId, configuration(), {
      status: setStatus,
      attached: setInfo,
      state: (state) => {
        setTab(state);
        if (state.dialog?.defaultValue !== undefined) setPromptText(state.dialog.defaultValue);
        const next = state.passkey?.dialogId ?? null;
        if (passkey && !next) toast.info("The passkey prompt closed", "The tab takes your clicks and typing again.");
        passkey = next;
      },
      picture: ({ bitmap, width, height }) => {
        const canvas = canvasRef.current;
        if (!canvas) return bitmap.close();
        if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
        if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
        canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
        bitmap.close();
        setPicture((current) => (current && current.width === width && current.height === height ? current : { width, height }));
      },
    });
    connectionRef.current = connection;
    connection.connect();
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

  // Nothing streams while nobody looks: another app or tab in front pauses it.
  useEffect(() => {
    const update = () => setHidden(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", update);
    return () => document.removeEventListener("visibilitychange", update);
  }, []);
  useEffect(() => {
    connectionRef.current?.setPaused(paused || hidden);
  }, [paused, hidden]);

  const shownTitle = tab?.title || info?.title;
  useDocumentTitle(shownTitle ? `Take over: ${shownTitle}` : "Take over a tab");

  // Pointer mode off: one finger scrolls again, and no pointer is drawn.
  useEffect(() => {
    if (!pointerMode) setTouchCue((cue) => (cue?.kind === "pointer" ? null : cue));
  }, [pointerMode]);

  // A touch screen is told once how to drag: nothing on the page shows it.
  const hasPicture = picture !== null;
  useEffect(() => {
    if (!touch || !hasPicture || status.phase !== "live") return;
    tipOnce(
      TOUCH_TIP_STORAGE_KEY,
      "Touch and hold to drag",
      "Hold a finger still to press the mouse button there, move it to drag, and lift it to let go. Pointer mode, in More, moves the pointer without clicking.",
    );
  }, [touch, hasPicture, status.phase]);

  const send = useCallback((event: TakeoverInput) => connectionRef.current?.input(event), []);

  /** A stage point in the tab's CSS pixels, or null outside the picture. */
  const toPage = useCallback((clientX: number, clientY: number, clamp = false) => {
    const element = stageRef.current,
      { view, picture } = live.current;
    if (!element || !picture) return null;
    const rect = element.getBoundingClientRect();
    const x = (clientX - rect.left - view.x) / view.scale,
      y = (clientY - rect.top - view.y) / view.scale;
    if (!clamp && (x < 0 || y < 0 || x > picture.width || y > picture.height)) return null;
    return { x: Math.max(0, Math.min(picture.width - 1, x)), y: Math.max(0, Math.min(picture.height - 1, y)) };
  }, []);

  /** The hidden field's text before its last change, and the keys sent down (by code) that wait for their key up. */
  const fieldState = useRef({ previous: SENTINEL, composing: false, forwarded: new Map<string, string>() });
  const resetField = useCallback(() => {
    const field = fieldRef.current;
    if (!field) return;
    field.value = SENTINEL;
    field.setSelectionRange(SENTINEL.length, SENTINEL.length);
    fieldState.current.previous = SENTINEL;
  }, []);

  // Mouse, touch, wheel: bound natively, since touch and wheel must not be passive.
  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    let frame = 0;
    let move: TakeoverInput | null = null;
    let wheel: { x: number; y: number; deltaX: number; deltaY: number; modifiers: number } | null = null;
    /** The touch cue to draw with the next frame's move; undefined leaves it. */
    let cue: TouchCue | null | undefined;
    const flush = () => {
      frame = 0;
      if (move) send(move);
      if (wheel) send({ kind: "wheel", ...wheel });
      if (cue !== undefined) setTouchCue(cue);
      move = null;
      wheel = null;
      cue = undefined;
    };
    const schedule = () => {
      frame ||= requestAnimationFrame(flush);
    };
    const queueWheel = (x: number, y: number, deltaX: number, deltaY: number, modifiers: number) => {
      wheel = wheel ? { x, y, deltaX: wheel.deltaX + deltaX, deltaY: wheel.deltaY + deltaY, modifiers } : { x, y, deltaX, deltaY, modifiers };
      schedule();
    };
    const button = (code: number) => (code === 1 ? "middle" : code === 2 ? "right" : "left") as "left" | "middle" | "right";
    // This page's own controls on the stage (a dialog, Resume, Type here) are not the tab.
    const onControl = (event: Event) => event.target instanceof Element && !!event.target.closest("[data-takeover-control]");
    let lastDown = { at: 0, x: 0, y: 0, count: 0, button: -1 };
    /** Mouse buttons sent down to the page, so only their release follows. */
    const pressed = new Set<number>();

    // The mouse (and a pen): the page's own pointer.
    const pointerDown = (event: PointerEvent) => {
      if (event.pointerType === "touch" || onControl(event)) return;
      event.preventDefault();
      // Typing goes to the hidden field, which the click must not take focus from.
      fieldRef.current?.focus({ preventScroll: true });
      const point = toPage(event.clientX, event.clientY);
      if (!point) return;
      element.setPointerCapture(event.pointerId);
      const now = performance.now();
      const count =
        now - lastDown.at < 500 && Math.hypot(point.x - lastDown.x, point.y - lastDown.y) < 5 && lastDown.button === event.button ? Math.min(3, lastDown.count + 1) : 1;
      lastDown = { at: now, x: point.x, y: point.y, count, button: event.button };
      setFocusY(point.y);
      resetField();
      if (move) flush();
      pressed.add(event.button);
      send({ kind: "mouse", type: "down", ...point, button: button(event.button), clickCount: count, modifiers: modifierMask(event, live.current.macHost) });
    };
    const pointerMove = (event: PointerEvent) => {
      if (event.pointerType === "touch" || (onControl(event) && !element.hasPointerCapture(event.pointerId))) return;
      const point = toPage(event.clientX, event.clientY, element.hasPointerCapture(event.pointerId));
      if (!point) return;
      move = { kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: modifierMask(event, live.current.macHost) };
      schedule();
    };
    const pointerUp = (event: PointerEvent) => {
      if (event.pointerType === "touch" || !pressed.delete(event.button)) return;
      if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
      const point = toPage(event.clientX, event.clientY, true);
      if (!point) return;
      if (move) flush();
      send({ kind: "mouse", type: "up", ...point, button: button(event.button), clickCount: lastDown.count || 1, modifiers: modifierMask(event, live.current.macHost) });
    };
    const onWheel = (event: WheelEvent) => {
      if (onControl(event)) return;
      event.preventDefault();
      const point = toPage(event.clientX, event.clientY, true);
      if (!point) return;
      const unit = event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? (live.current.picture?.height ?? 600) : 1;
      queueWheel(point.x, point.y, event.deltaX * unit, event.deltaY * unit, modifierMask(event, live.current.macHost));
    };
    const contextMenu = (event: Event) => event.preventDefault();

    // Touch: a tap clicks; one finger scrolls the page, or in pointer mode moves
    // its pointer without clicking; a finger held still presses the mouse
    // button until it lifts, so moving it drags; two fingers zoom the picture.
    type Point = { x: number; y: number };
    type Gesture =
      | { kind: "none" }
      /** One finger down that has not moved yet: a tap, a hold or the start of a move. */
      | { kind: "pending"; id: number; startX: number; startY: number; lastX: number; lastY: number; at: number }
      | { kind: "scroll"; id: number; lastX: number; lastY: number; samples: { t: number; dx: number; dy: number }[] }
      /** Pointer mode: the finger moves the page's pointer, no button down. */
      | { kind: "point"; id: number }
      /** Touch and hold: the page's left button is down until this finger lifts. */
      | { kind: "press"; id: number; point: Point }
      | { kind: "pinch"; distance: number; midX: number; midY: number; start: View }
      | { kind: "done" };
    let gesture: Gesture = { kind: "none" };
    let lastTap = { at: 0, x: 0, y: 0, count: 0 };
    let momentum = 0;
    let holdTimer: ReturnType<typeof setTimeout> | undefined;
    const stageRect = () => element.getBoundingClientRect();
    const stopMomentum = () => {
      cancelAnimationFrame(momentum);
      momentum = 0;
    };
    const touchOf = (list: TouchList, id: number) => [...list].find((touch) => touch.identifier === id);
    /** The page's pointer goes to `point` with the next frame, as the mouse's moves do: at a steady rate. */
    const pointTo = (point: Point, drawn: TouchCue["kind"] | null) => {
      move = { kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 };
      if (drawn) cue = { kind: drawn, ...point };
      schedule();
    };
    const showCue = (next: TouchCue | null) => {
      cue = undefined;
      setTouchCue(next);
    };
    // A finger held still: the mouse button goes down where it is, which the
    // page takes as a mouse press, and its moves until it lifts are a drag. In
    // pointer mode it only points, so lifting it does not click.
    const hold = (pending: Extract<Gesture, { kind: "pending" }>) => {
      clearTimeout(holdTimer);
      holdTimer = setTimeout(() => {
        if (gesture !== pending) return;
        if (live.current.pointerMode) {
          gesture = { kind: "point", id: pending.id };
          return;
        }
        const point = toPage(pending.lastX, pending.lastY);
        if (!point || !live.current.started) return;
        gesture = { kind: "press", id: pending.id, point };
        lastTap = { at: 0, x: 0, y: 0, count: 0 };
        resetField();
        if (move) flush();
        send({ kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 });
        send({ kind: "mouse", type: "down", ...point, button: "left", clickCount: 1, modifiers: 0 });
        showCue({ kind: "press", ...point });
        // A short buzz, where the device has one (not iOS).
        if (typeof navigator.vibrate === "function") navigator.vibrate(15);
      }, HOLD_MS);
    };
    const touchStart = (event: TouchEvent) => {
      if (onControl(event)) return;
      // Not the browser's: no page zoom, no scroll, no focus change, no synthetic click.
      event.preventDefault();
      stopMomentum();
      // The finger that holds the mouse button keeps it; others are ignored until it lifts.
      if (gesture.kind === "press") return;
      const touches = event.touches;
      if (touches.length === 1 && gesture.kind === "none") {
        const t = touches[0]!;
        const pending = { kind: "pending" as const, id: t.identifier, startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY, at: performance.now() };
        gesture = pending;
        hold(pending);
        // The pointer goes to the finger first, so what the page shows on hover is there before a press.
        const point = toPage(t.clientX, t.clientY);
        if (point) pointTo(point, live.current.pointerMode ? "pointer" : null);
      } else if (touches.length === 2) {
        const [a, b] = [touches[0]!, touches[1]!];
        gesture = {
          kind: "pinch",
          distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
          midX: (a.clientX + b.clientX) / 2,
          midY: (a.clientY + b.clientY) / 2,
          start: live.current.view,
        };
      } else gesture = { kind: "done" };
    };
    const touchMove = (event: TouchEvent) => {
      if (gesture.kind === "none" && onControl(event)) return;
      event.preventDefault();
      if (gesture.kind === "pending") {
        const t = touchOf(event.touches, gesture.id);
        if (!t) return;
        gesture.lastX = t.clientX;
        gesture.lastY = t.clientY;
        if (Math.hypot(t.clientX - gesture.startX, t.clientY - gesture.startY) < TAP_SLOP_PX) return;
        clearTimeout(holdTimer);
        gesture = live.current.pointerMode
          ? { kind: "point", id: gesture.id }
          : { kind: "scroll", id: gesture.id, lastX: gesture.startX, lastY: gesture.startY, samples: [] };
      }
      if (gesture.kind === "press" || gesture.kind === "point") {
        const t = touchOf(event.touches, gesture.id);
        const point = t ? toPage(t.clientX, t.clientY, true) : null;
        if (!point) return;
        if (gesture.kind === "press") gesture.point = point;
        pointTo(point, gesture.kind === "press" ? "press" : "pointer");
        return;
      }
      if (gesture.kind === "scroll") {
        const t = touchOf(event.touches, gesture.id);
        const point = t ? toPage(t.clientX, t.clientY, true) : null;
        if (!t || !point) return;
        const scale = live.current.view.scale || 1;
        const dx = (gesture.lastX - t.clientX) / scale,
          dy = (gesture.lastY - t.clientY) / scale;
        gesture.lastX = t.clientX;
        gesture.lastY = t.clientY;
        const now = performance.now();
        gesture.samples = [...gesture.samples.filter((sample) => now - sample.t < 100), { t: now, dx, dy }];
        queueWheel(point.x, point.y, dx, dy, 0);
        return;
      }
      if (gesture.kind === "pinch" && event.touches.length >= 2) {
        const [a, b] = [event.touches[0]!, event.touches[1]!];
        const { picture, stage, fullStage } = live.current;
        if (!picture || !stage || !fullStage) return;
        const base = Math.min(fullStage.width / picture.width, fullStage.height / picture.height);
        const distance = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
        const scale = Math.min(base * MAX_ZOOM, Math.max(base, gesture.start.scale * (distance / gesture.distance)));
        const rect = stageRect();
        const midX = (a.clientX + b.clientX) / 2 - rect.left,
          midY = (a.clientY + b.clientY) / 2 - rect.top;
        // The picture point under the fingers stays under them.
        const px = (gesture.midX - rect.left - gesture.start.x) / gesture.start.scale,
          py = (gesture.midY - rect.top - gesture.start.y) / gesture.start.scale;
        setZoom(scale / base < 1.02 ? null : { scale, x: midX - px * scale, y: midY - py * scale });
      }
    };
    const touchEnd = (event: TouchEvent) => {
      if (gesture.kind === "none" && onControl(event)) return;
      event.preventDefault();
      // A touch the device took back (a system gesture, a call) is no tap and no flick.
      const cancelled = event.type === "touchcancel";
      if (gesture.kind === "press") {
        // Another finger lifted: the button stays down.
        if (touchOf(event.touches, gesture.id)) return;
        const t = touchOf(event.changedTouches, gesture.id);
        const point = (t && toPage(t.clientX, t.clientY, true)) ?? gesture.point;
        gesture = event.touches.length ? { kind: "done" } : { kind: "none" };
        if (move) flush();
        send({ kind: "mouse", type: "up", ...point, button: "left", clickCount: 1, modifiers: 0 });
        showCue(null);
        // Where the keyboard keeps the picture: set at the release, so the picture never moves under a drag.
        setFocusY(point.y);
        return;
      }
      if (gesture.kind === "pending" && event.touches.length === 0) {
        clearTimeout(holdTimer);
        const { startX, startY, at } = gesture;
        gesture = { kind: "none" };
        if (cancelled || performance.now() - at > 1_000) return;
        const point = toPage(startX, startY);
        if (!point) return;
        const now = performance.now();
        const count = now - lastTap.at < DOUBLE_TAP_MS && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 30 ? Math.min(3, lastTap.count + 1) : 1;
        lastTap = { at: now, ...point, count };
        setFocusY(point.y);
        resetField();
        if (move) flush();
        send({ kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 });
        send({ kind: "mouse", type: "down", ...point, button: "left", clickCount: count, modifiers: 0 });
        send({ kind: "mouse", type: "up", ...point, button: "left", clickCount: count, modifiers: 0 });
        if (live.current.pointerMode) showCue({ kind: "pointer", ...point });
        return;
      }
      if (gesture.kind === "point" && event.touches.length === 0) {
        // The pointer stays where the finger left it, so what it opened stays open.
        gesture = { kind: "none" };
        return;
      }
      if (gesture.kind === "scroll" && event.touches.length === 0) {
        // A flick keeps scrolling for a moment, slowing down.
        const samples = gesture.samples;
        const point = toPage(gesture.lastX, gesture.lastY, true);
        gesture = { kind: "none" };
        const span = samples.length > 1 ? samples.at(-1)!.t - samples[0]!.t : 0;
        if (cancelled || !point || span <= 0) return;
        let vx = samples.reduce((sum, sample) => sum + sample.dx, 0) / span,
          vy = samples.reduce((sum, sample) => sum + sample.dy, 0) / span;
        if (Math.hypot(vx, vy) < 0.3) return;
        let last = performance.now();
        const step = (now: number) => {
          const elapsed = Math.min(50, now - last);
          last = now;
          queueWheel(point.x, point.y, vx * elapsed, vy * elapsed, 0);
          vx *= 0.94;
          vy *= 0.94;
          momentum = Math.hypot(vx, vy) > 0.05 ? requestAnimationFrame(step) : 0;
        };
        momentum = requestAnimationFrame(step);
        return;
      }
      if (event.touches.length === 0) gesture = { kind: "none" };
      else if (gesture.kind === "pinch") gesture = { kind: "done" };
    };
    element.addEventListener("pointerdown", pointerDown);
    element.addEventListener("pointermove", pointerMove);
    element.addEventListener("pointerup", pointerUp);
    element.addEventListener("pointercancel", pointerUp);
    element.addEventListener("wheel", onWheel, { passive: false });
    element.addEventListener("contextmenu", contextMenu);
    element.addEventListener("touchstart", touchStart, { passive: false });
    element.addEventListener("touchmove", touchMove, { passive: false });
    element.addEventListener("touchend", touchEnd, { passive: false });
    element.addEventListener("touchcancel", touchEnd, { passive: false });
    return () => {
      cancelAnimationFrame(frame);
      clearTimeout(holdTimer);
      stopMomentum();
      element.removeEventListener("pointerdown", pointerDown);
      element.removeEventListener("pointermove", pointerMove);
      element.removeEventListener("pointerup", pointerUp);
      element.removeEventListener("pointercancel", pointerUp);
      element.removeEventListener("wheel", onWheel);
      element.removeEventListener("contextmenu", contextMenu);
      element.removeEventListener("touchstart", touchStart);
      element.removeEventListener("touchmove", touchMove);
      element.removeEventListener("touchend", touchEnd);
      element.removeEventListener("touchcancel", touchEnd);
    };
  }, [send, toPage, resetField]);

  // Keyboard: special keys and shortcuts go as keys; text a phone's keyboard,
  // an input method or autocorrect makes goes as the difference it made to the hidden field.
  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const state = fieldState.current;
    resetField();
    const press = (key: string, code: string, modifiers: number) => {
      send({ kind: "key", type: "down", key, code, modifiers });
      send({ kind: "key", type: "up", key, code, modifiers });
    };
    const keyDown = (event: KeyboardEvent) => {
      if (event.isComposing || event.keyCode === 229 || ["Process", "Unidentified", "Dead"].includes(event.key) || MODIFIER_KEYS.has(event.key)) return;
      // The paste event brings this device's clipboard instead of the Mac's.
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "v") return;
      const character = [...event.key].length === 1;
      if (character && !event.metaKey && !event.ctrlKey) {
        // A phone's keyboard: its text arrives through the field.
        if (coarsePointer()) return;
        event.preventDefault();
        // Option's characters (é, ™) are text: with Option held the page would type nothing.
        if (event.altKey) return send({ kind: "text", text: event.key });
      } else event.preventDefault();
      state.forwarded.set(event.code || event.key, event.key);
      send({ kind: "key", type: "down", key: event.key, code: event.code, modifiers: modifierMask(event, live.current.macHost) });
      // The caret moved in the page, or a line ended: the field starts afresh.
      if (!character) resetField();
    };
    const keyUp = (event: KeyboardEvent) => {
      const id = event.code || event.key;
      const key = state.forwarded.get(id);
      if (key === undefined) return;
      state.forwarded.delete(id);
      event.preventDefault();
      // The key that went down: with Shift let go first, "A" comes up as "a".
      send({ kind: "key", type: "up", key, code: event.code, modifiers: modifierMask(event, live.current.macHost) });
    };
    const beforeInput = (event: InputEvent) => {
      if (event.inputType === "insertLineBreak" || event.inputType === "insertParagraph") {
        event.preventDefault();
        press("Enter", "Enter", 0);
        resetField();
      }
    };
    const input = () => {
      const current = field.value;
      const previous = state.previous;
      let prefix = 0;
      while (prefix < previous.length && prefix < current.length && previous[prefix] === current[prefix]) prefix++;
      const removed = graphemes(previous.slice(prefix));
      const added = current.slice(prefix);
      for (let index = 0; index < removed; index++) press("Backspace", "Backspace", 0);
      if (added) for (let start = 0; start < added.length; start += TAKEOVER_MAX_TEXT) send({ kind: "text", text: added.slice(start, start + TAKEOVER_MAX_TEXT) });
      state.previous = current;
      if (!state.composing && (current.length > 200 || !current.startsWith(SENTINEL.slice(0, 2)))) resetField();
    };
    const compositionStart = () => {
      state.composing = true;
    };
    const compositionEnd = () => {
      state.composing = false;
      setTimeout(() => {
        if (!state.composing && field.value.length > 100) resetField();
      }, 0);
    };
    const paste = (event: ClipboardEvent) => {
      event.preventDefault();
      const text = event.clipboardData?.getData("text/plain") ?? "";
      if (text) send({ kind: "text", text: text.slice(0, TAKEOVER_MAX_TEXT) });
    };
    const focus = () => setTyping(true);
    const blur = () => {
      setTyping(false);
      // Keys held while the field lost focus are let go.
      for (const [code, key] of state.forwarded) send({ kind: "key", type: "up", key, code, modifiers: 0 });
      state.forwarded.clear();
    };
    field.addEventListener("keydown", keyDown);
    field.addEventListener("keyup", keyUp);
    field.addEventListener("beforeinput", beforeInput);
    field.addEventListener("input", input);
    field.addEventListener("compositionstart", compositionStart);
    field.addEventListener("compositionend", compositionEnd);
    field.addEventListener("paste", paste);
    field.addEventListener("focus", focus);
    field.addEventListener("blur", blur);
    if (!coarsePointer()) field.focus({ preventScroll: true });
    return () => {
      field.removeEventListener("keydown", keyDown);
      field.removeEventListener("keyup", keyUp);
      field.removeEventListener("beforeinput", beforeInput);
      field.removeEventListener("input", input);
      field.removeEventListener("compositionstart", compositionStart);
      field.removeEventListener("compositionend", compositionEnd);
      field.removeEventListener("paste", paste);
      field.removeEventListener("focus", focus);
      field.removeEventListener("blur", blur);
    };
  }, [send, resetField]);

  const toggleKeyboard = () => {
    const field = fieldRef.current;
    if (!field) return;
    if (document.activeElement === field) field.blur();
    else {
      resetField();
      field.focus({ preventScroll: true });
    }
  };
  const togglePointerMode = () => {
    const next = !pointerMode;
    setPointerMode(next);
    if (next)
      tipOnce(POINTER_TIP_STORAGE_KEY, "Pointer mode", "One finger moves the mouse pointer without clicking, so the page shows what it shows on hover. A tap clicks. Turn it off to scroll again.");
  };
  const pasteClipboard = async () => {
    try {
      const text = await navigator.clipboard.readText();
      if (text) send({ kind: "text", text: text.slice(0, TAKEOVER_MAX_TEXT) });
      else toast.info("The clipboard holds no text");
    } catch {
      toast.error("Couldn't read the clipboard", "Allow clipboard access, or paste into the page with the keyboard's Paste.");
    }
  };
  const bringToFront = async () => {
    try {
      const { payload } = await present.mutateAsync({ params: { tabId }, body: {} });
      toast(
        payload.foreground === false
          ? `The tab is shown, but ${platform === "win32" ? "Windows" : "macOS"} kept another app in front`
          : `Brought the tab to the front on your ${computer}`,
      );
    } catch (error) {
      toast.error(apiErrorMessage(error, "Couldn't bring the tab to the front."));
    }
  };
  // On a phone a chat's tab link opens it here, over the chat (navigation/use-page-links.ts): one step back is the chat.
  const phone = useSidebarLayout() === "phone";
  const overPage = () => phone && entryMark().step > 0;
  const done = () => {
    connectionRef.current?.end();
    if (overPage()) return stepBack();
    // Opened from a chat's tab link: closing this window shows the chat again.
    window.close();
    setTimeout(() => setClosed(true), 300);
  };
  const again = () => {
    setClosed(false);
    setTab(null);
    connectionRef.current?.restart();
  };
  const back = () => {
    if (overPage()) return stepBack();
    // Only a page of this origin: `from` comes from the address, which anyone can write.
    const from = new URLSearchParams(window.location.search).get("from");
    let target: URL | null = null;
    try {
      target = from ? new URL(from, window.location.origin) : null;
    } catch {
      target = null;
    }
    if (target && target.origin === window.location.origin) window.location.assign(`${target.pathname}${target.search}${target.hash}`);
    else if (window.history.length > 1) window.history.back();
    else window.location.assign(`/browser/tabs/${encodeURIComponent(tabId)}`);
  };

  const title = tab?.title || info?.title || "Browser tab";
  const address = tab?.url ?? info?.url ?? "";
  const host = (() => {
    try {
      return address ? new URL(address).host || address : "";
    } catch {
      return address;
    }
  })();
  const ended = closed ? { phase: "ended" as const, code: "ended", message: "The takeover ended. You can close this tab and go back to the chat." } : status.phase === "ended" ? status : null;
  const dialog = tab?.dialog ?? null;
  // A JavaScript dialog goes first: the page cannot cancel its passkey request while one is open.
  const passkey = dialog ? null : (tab?.passkey ?? null);
  // An HTTP sign-in holds the tab's navigation; a JavaScript dialog of the page before goes first.
  const httpAuth = dialog ? null : (tab?.httpAuth ?? null);
  const showPicture = !!view && !ended;
  // The "Type here" button's place: the touch status goes above it.
  const typeHere = !ended && touch && !!tab?.editable && !typing && !dialog && !passkey && !httpAuth;

  return (
    <div
      className="fixed inset-x-0 top-0 flex flex-col overflow-hidden overscroll-none bg-neutral-950 text-neutral-100"
      style={{ height: viewport.height, transform: `translateY(${viewport.top}px)` }}
    >
      <header className="flex h-12 shrink-0 items-center gap-1 border-b border-white/10 px-2">
        <Button type="button" size="sm" className="bg-emerald-600 text-white hover:bg-emerald-500" onClick={done} aria-label="Done: end the takeover">
          <Check aria-hidden />
          Done
        </Button>
        <div className="ml-1 min-w-0 flex-1 leading-tight">
          <p className="truncate text-sm font-medium" title={title}>
            {title}
          </p>
          <p className="flex items-center gap-1.5 truncate text-xs text-neutral-400" title={address}>
            <StatusDot status={ended ?? status} paused={paused || hidden} />
            <span className="truncate">{host || info?.browser.label || "Remote takeover"}</span>
          </p>
        </div>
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
        <ToolbarButton label={paused ? "Resume the live picture" : "Pause the live picture"} onClick={() => setPaused((value) => !value)}>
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
            // Typing goes on into the tab after the menu; a phone's keyboard stays closed.
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!coarsePointer()) fieldRef.current?.focus({ preventScroll: true });
            }}
          >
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
      </header>
      <div ref={stageRef} className="relative min-h-0 flex-1 touch-none overflow-hidden select-none" style={{ WebkitTouchCallout: "none", WebkitUserSelect: "none" }}>
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={`Live picture of ${title}`}
          className={cn("absolute bg-white shadow-lg", (!showPicture || !picture) && "invisible", (paused || hidden) && "opacity-60")}
          style={view ? { left: view.x, top: view.y, width: (picture?.width ?? 0) * view.scale, height: (picture?.height ?? 0) * view.scale } : undefined}
        />
        {view && !ended && picture && touchCue ? <TouchCueMark cue={touchCue} view={view} /> : null}
        {showPicture && touchCue?.kind === "press" ? (
          <div
            role="status"
            className={cn(
              "pointer-events-none absolute left-3 flex items-center gap-1.5 rounded-full bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white shadow-lg",
              typeHere ? "bottom-16" : "bottom-4",
            )}
          >
            <span aria-hidden className="size-2 rounded-full bg-white" /> Mouse button down
          </div>
        ) : showPicture && pointerMode ? (
          <button
            type="button"
            data-takeover-control
            aria-label="Pointer mode is on: one finger moves the mouse pointer. Turn it off to scroll"
            className={cn(
              "absolute left-3 flex items-center gap-1.5 rounded-full bg-neutral-900/90 px-3 py-1.5 text-xs font-medium text-white shadow-lg ring-1 ring-white/20",
              typeHere ? "bottom-16" : "bottom-4",
            )}
            onClick={togglePointerMode}
          >
            <MousePointer2 aria-hidden className="size-3.5" /> Pointer mode <X aria-hidden className="size-3.5 opacity-70" />
          </button>
        ) : null}
        {!ended && status.phase !== "live" ? (
          <Overlay>
            <Loader2 aria-hidden className="size-6 animate-spin opacity-70" />
            <p className="text-sm opacity-80">
              {status.phase === "starting" ? "Starting the live picture…" : (status.message ?? (info ? `Connecting to ${info.browser.label}…` : "Connecting to your browser…"))}
            </p>
          </Overlay>
        ) : null}
        {!ended && status.phase === "live" && !picture && !httpAuth ? (
          // A tab whose navigation waits for its sign-in may send no picture until it is answered.
          <Overlay>
            <Loader2 aria-hidden className="size-6 animate-spin opacity-70" />
            <p className="text-sm opacity-80">Waiting for the first picture…</p>
          </Overlay>
        ) : null}
        {!ended && paused ? (
          <Overlay translucent control>
            <Button type="button" variant="secondary" onClick={() => setPaused(false)}>
              <Play aria-hidden /> Resume
            </Button>
            <p className="text-xs opacity-70">Paused: the browser streams nothing until you resume.</p>
          </Overlay>
        ) : null}
        {!ended && touch && tab?.editable && !typing && !dialog && !passkey && !httpAuth ? (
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
                <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" onClick={() => connectionRef.current?.answerDialog(passkey.dialogId, "dismiss")}>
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
              onAnswer={(credentials) => connectionRef.current?.answerHttpAuth(httpAuth.dialogId, credentials)}
            />
          </Overlay>
        ) : null}
        {!ended && dialog ? (
          <Overlay translucent control>
            <div className="w-full max-w-sm space-y-3 rounded-lg bg-neutral-900 p-4 text-left shadow-xl ring-1 ring-white/10" role="alertdialog" aria-label="The page shows a dialog">
              <p className="text-xs uppercase tracking-wide text-neutral-400">{dialog.type === "beforeunload" ? "Leave this page?" : "The page says"}</p>
              <p className="max-h-48 overflow-auto text-sm break-words whitespace-pre-wrap">{dialog.message || "(no message)"}</p>
              {dialog.type === "prompt" ? (
                <input
                  className="w-full rounded border border-white/20 bg-neutral-950 px-2 py-1.5 text-base"
                  value={promptText}
                  onChange={(event) => setPromptText(event.target.value)}
                  aria-label="Answer"
                />
              ) : null}
              <div className="flex justify-end gap-2">
                {dialog.type !== "alert" ? (
                  <Button type="button" variant="ghost" className="text-neutral-200 hover:bg-white/10" onClick={() => connectionRef.current?.answerDialog(dialog.dialogId, "dismiss")}>
                    {dialog.type === "beforeunload" ? "Stay" : "Cancel"}
                  </Button>
                ) : null}
                <Button
                  type="button"
                  onClick={() => connectionRef.current?.answerDialog(dialog.dialogId, "accept", dialog.type === "prompt" ? promptText : undefined)}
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
              <p className="text-base font-medium">{ended.code === "ended" ? "Takeover ended" : "The takeover stopped"}</p>
              <p className="text-sm opacity-80">{ended.message}</p>
              <div className="flex flex-wrap justify-center gap-2">
                <Button type="button" onClick={again}>
                  Take over again
                </Button>
                <Button type="button" variant="secondary" onClick={back}>
                  Back
                </Button>
              </div>
            </div>
          </Overlay>
        ) : null}
      </div>
      <textarea
        ref={fieldRef}
        aria-label="Type into the tab"
        autoCapitalize="off"
        autoComplete="off"
        autoCorrect="off"
        spellCheck={false}
        enterKeyHint="go"
        // 16px: iOS zooms the page into a smaller field it focuses.
        className="pointer-events-none fixed top-0 left-0 h-8 w-8 resize-none border-0 bg-transparent p-0 text-base text-transparent caret-transparent opacity-0 outline-none"
        tabIndex={-1}
      />
    </div>
  );
}

function StatusDot({ status, paused }: { status: TakeoverStatus; paused: boolean }) {
  const color = status.phase === "ended" ? "bg-neutral-500" : status.phase !== "live" ? "bg-amber-400" : paused ? "bg-neutral-400" : "bg-red-500";
  const label = status.phase === "ended" ? "Ended" : status.phase !== "live" ? "Connecting" : paused ? "Paused" : "Live";
  return (
    <span className="flex shrink-0 items-center gap-1">
      <span aria-hidden className={cn("inline-block size-2 rounded-full", color, status.phase === "live" && !paused && "animate-pulse")} />
      <span className="font-medium text-neutral-300">{label}</span>
      <span aria-hidden>·</span>
    </span>
  );
}

function ToolbarButton({ label, active, onClick, className, children }: { label: string; active?: boolean; onClick: () => void; className?: string; children: ReactNode }) {
  return (
    <Button
      type="button"
      variant="ghost"
      size="icon-sm"
      aria-label={label}
      title={label}
      aria-pressed={active}
      // Keeps the hidden field's focus, so the phone's keyboard stays open.
      onPointerDown={(event) => event.preventDefault()}
      onClick={onClick}
      className={cn("text-neutral-200 hover:bg-white/10 hover:text-white", active && "bg-white/15 text-white", className)}
    >
      {children}
    </Button>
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

/** Where a held finger keeps the page's mouse button down (a ring around the
 * finger), or where pointer mode left the page's pointer, which the picture
 * does not show. */
function TouchCueMark({ cue, view }: { cue: TouchCue; view: View }) {
  return (
    <div aria-hidden className="pointer-events-none absolute size-0" style={{ left: view.x + cue.x * view.scale, top: view.y + cue.y * view.scale }}>
      {cue.kind === "press" ? (
        <span className="absolute -top-8 -left-8 size-16 animate-in rounded-full border-2 border-emerald-400 bg-emerald-400/25 shadow-[0_0_0_1px_rgba(0,0,0,0.45)] duration-150 fade-in-0 zoom-in-50" />
      ) : (
        // The arrow's tip is 4 px into its 24 px box.
        <MousePointer2 className="absolute -top-1 -left-1 size-6 fill-white text-neutral-900 drop-shadow-[0_1px_1.5px_rgba(0,0,0,0.6)]" strokeWidth={1.75} />
      )}
    </div>
  );
}

/** `control`: this page's own controls, which the tab never receives input from. */
function Overlay({ children, translucent, control }: { children: ReactNode; translucent?: boolean; control?: boolean }) {
  return (
    <div
      data-takeover-control={control ? "" : undefined}
      className={cn("absolute inset-0 flex flex-col items-center justify-center gap-3 p-6 text-center", translucent ? "bg-neutral-950/60" : "bg-neutral-950/90")}
    >
      {children}
    </div>
  );
}
