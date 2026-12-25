/**
 * The left edge of a phone's screen on the first page, where a swipe pulls the sidebar in: it follows the finger, and
 * opens or slides back once the finger lets go. From any other page the browser's own gesture goes back
 * (navigation/app-history.ts), and it takes the same finger, so there is none of this there: nor on a first page that has
 * another site or document beneath it in a browser, whose gesture leads to that.
 *
 * In an app's web view an earlier document (the sign-in's, before this one) is no place to go back to. There the strip
 * keeps the touch to itself, which the web view's gesture then leaves alone, over the page as over the sidebar.
 *
 * A strip as wide as the pages' margin, so that no control lies under it, takes the touches that start there: the page
 * scrolls up and down under them as everywhere (`touch-action: pan-y`) unless they are kept, and nothing else on the page
 * waits for a script to look at a touch. A tap on it goes to what lies under it.
 *
 * On a phone held sideways the page ends clear of the notch, and the screen's edge lies beside it, where the page gets no
 * touches. Inside the iPhone app the first page keeps that swipe too (phone/integration.tsx), and the app says where the
 * finger is: the sidebar follows it from where it comes into the page.
 */
import { useEffect, useRef, type PointerEvent, type RefObject } from "react";
import { showSidebar, SIDEBAR_SLIDE_MS } from "@/app/navigation/app-history";
import { useEntryMark } from "@/app/navigation/use-app-history";
import { inPhoneApp, phone } from "@/app/phone/bridge";
import { cn } from "@/lib/utils";

/** A move this long says which way the finger goes. */
const DECIDE_PX = 6;
/** Pulled past this share of its width, or let go faster than this towards it (px/ms), the sidebar opens. */
const OPEN_SHARE = 0.35;
const OPEN_SPEED = 0.35;

/** `id`: the touch on the strip, or `app` for one beside the page. */
type Pull = { id: number | "app"; x: number; y: number; pulling: boolean; lastX: number; lastTime: number; speed: number };

/** `shown`: the sidebar is the screen, and there is nothing to pull in. */
export function SidebarEdge({ sidebar, shown }: { sidebar: RefObject<HTMLElement | null>; shown: boolean }) {
  const { step, alone } = useEntryMark();
  const keeps = inPhoneApp && step === 0 && !alone;
  const pulls = !shown && step === 0 && (alone || keeps);
  const strip = useRef<HTMLDivElement>(null);
  const pull = useRef<Pull | null>(null);

  const place = (offset: number, animated: boolean) => {
    const element = sidebar.current;
    if (!element) return;
    element.style.visibility = "visible";
    element.style.transition = animated ? `translate ${SIDEBAR_SLIDE_MS}ms ease-out` : "none";
    element.style.translate = `${offset}px 0`;
  };
  const release = () => {
    const element = sidebar.current;
    if (!element) return;
    element.style.visibility = element.style.transition = element.style.translate = "";
  };
  const letGo = (open: boolean) => {
    const element = sidebar.current;
    if (!element) return;
    place(open ? 0 : -element.offsetWidth, true);
    window.setTimeout(() => {
      if (!open) return release();
      showSidebar({ slid: true });
      // Once it is the screen, its own styles hold it where the finger left it.
      requestAnimationFrame(release);
    }, SIDEBAR_SLIDE_MS + 20);
  };
  /** The sidebar's edge follows the finger. */
  const follow = (current: Pull, x: number, time: number) => {
    const width = sidebar.current?.offsetWidth ?? 0;
    if (!width) return;
    const passed = time - current.lastTime;
    if (passed > 0) current.speed = (x - current.lastX) / passed;
    current.lastX = x;
    current.lastTime = time;
    place(Math.min(0, x - current.x - width), false);
  };
  const finish = (current: Pull, x: number, time: number) => {
    const width = sidebar.current?.offsetWidth ?? 1;
    // A finger that stopped before it let go has no speed.
    const speed = time - current.lastTime > 80 ? 0 : current.speed;
    letGo(speed > OPEN_SPEED || (speed > -OPEN_SPEED && (x - current.x) / width > OPEN_SHARE));
  };
  const cancel = () => {
    if (pull.current?.pulling) letGo(false);
    pull.current = null;
  };

  useEffect(() => {
    const element = strip.current;
    if (!keeps || !element) return;
    const keep = (event: TouchEvent) => event.preventDefault();
    element.addEventListener("touchstart", keep, { passive: false });
    return () => element.removeEventListener("touchstart", keep);
  }, [keeps, pulls]);
  // A swipe that starts beside the page. What it needs lives in refs, so the functions of any render serve.
  useEffect(() => {
    if (!pulls || !phone) return;
    const stop = phone.on((event) => {
      if (event.type !== "edge" || (pull.current && pull.current.id !== "app")) return;
      if (event.phase === "cancel") return cancel();
      pull.current ??= { id: "app", x: 0, y: 0, pulling: true, lastX: event.x, lastTime: event.time, speed: 0 };
      if (event.phase === "move") return follow(pull.current, event.x, event.time);
      finish(pull.current, event.x, event.time);
      pull.current = null;
    });
    return () => {
      stop();
      if (pull.current?.id === "app") cancel();
    };
  }, [pulls]);
  if (!pulls && !keeps) return null;

  const down = (event: PointerEvent<HTMLDivElement>) => {
    if (event.pointerType === "mouse" || pull.current) return;
    pull.current = { id: event.pointerId, x: event.clientX, y: event.clientY, pulling: false, lastX: event.clientX, lastTime: event.timeStamp, speed: 0 };
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const move = (event: PointerEvent<HTMLDivElement>) => {
    const current = pull.current;
    if (!pulls || !current || current.id !== event.pointerId || !sidebar.current?.offsetWidth) return;
    if (!current.pulling) {
      const moved = event.clientX - current.x;
      if (moved < DECIDE_PX || moved < Math.abs(event.clientY - current.y)) return;
      current.pulling = true;
    }
    follow(current, event.clientX, event.timeStamp);
  };
  const up = (event: PointerEvent<HTMLDivElement>) => {
    const current = pull.current;
    if (!current || current.id !== event.pointerId) return;
    pull.current = null;
    if (current.pulling) return finish(current, event.clientX, event.timeStamp);
    if (Math.hypot(event.clientX - current.x, event.clientY - current.y) > DECIDE_PX) return;
    const strip = event.currentTarget;
    strip.style.pointerEvents = "none";
    const under = document.elementFromPoint(event.clientX, event.clientY);
    strip.style.pointerEvents = "";
    if (under instanceof HTMLElement) under.click();
  };

  return (
    <div
      ref={strip}
      aria-hidden="true"
      data-sidebar-edge=""
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={cancel}
      // Under the header, whose way back is at this edge; over the page, under its dialogs, or over the sidebar.
      className={cn("fixed bottom-0 left-0 top-12 w-4 touch-pan-y select-none [-webkit-touch-callout:none]", shown ? "z-[51]" : "z-[45]")}
    />
  );
}
