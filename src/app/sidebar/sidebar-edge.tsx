/**
 * The left edge of a phone's screen on the first page, where a swipe pulls the sidebar in: it follows the finger, and
 * opens or slides back once the finger lets go. From any other page the browser's own gesture goes back
 * (navigation/app-history.ts), and it takes the same finger, so there is none of this there: nor on a first page that has
 * another site or document beneath it in a browser, whose gesture leads to that.
 *
 * Nothing lies over the page there: a tap clicks what it meets, and a finger that moves up or down scrolls it, as
 * everywhere. The page only watches a finger that comes down at the edge, and keeps its moves once it goes sideways
 * (`preventDefault`), so that nothing scrolls along with the sidebar.
 *
 * In the iPhone app an earlier document can lie beneath (the sign-in's, before this one), which is no place to go back to. So
 * the first page keeps the swipe to itself (phone/integration.tsx), and the app keeps the web view's away. An older app does
 * that only beside the page, and the web view's starts as soon as the finger moves: with such an app the page keeps the
 * finger as it comes down, over the page as over the sidebar, and has to pass its tap on; nothing scrolls under it.
 *
 * On a phone held sideways the page ends clear of the notch, and the screen's edge lies beside it, where the page gets no
 * touches. There the app says where the finger is: the sidebar follows it from where it comes into the page.
 */
import { useEffect, useRef, type RefObject } from "react";
import { showSidebar, SIDEBAR_SLIDE_MS } from "@/app/navigation/app-history";
import { useEntryMark } from "@/app/navigation/use-app-history";
import { appKeepsWholeEdge, inPhoneApp, phone } from "@/app/phone/bridge";
import { cn } from "@/lib/utils";

/** A swipe starts this close to the edge (the mark's `w-4`). */
const EDGE_PX = 16;
/** A move this long says which way the finger goes. */
const DECIDE_PX = 6;
/** Pulled past this share of its width, or let go faster than this towards it (px/ms), the sidebar opens. */
const OPEN_SHARE = 0.35;
const OPEN_SPEED = 0.35;

/** `id`: the finger's touch, or `app` for one beside the page. */
type Pull = { id: number | "app"; x: number; y: number; pulling: boolean; lastX: number; lastTime: number; speed: number };

/** `shown`: the sidebar is the screen, and there is nothing to pull in. */
export function SidebarEdge({ sidebar, shown }: { sidebar: RefObject<HTMLElement | null>; shown: boolean }) {
  const { step, alone } = useEntryMark();
  const keeps = inPhoneApp && step === 0 && !alone && !appKeepsWholeEdge;
  const pulls = !shown && step === 0 && (alone || inPhoneApp);
  const mark = useRef<HTMLDivElement>(null);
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

  // A finger on the page. What this needs lives in refs, so the functions of any render serve.
  useEffect(() => {
    const element = mark.current;
    if (!element) return;
    /** It went sideways, and its moves are the page's. */
    let kept = false;
    let unwatch = () => {};
    const drop = () => {
      unwatch();
      if (pull.current?.id !== "app") cancel();
    };
    const fingerOf = (event: TouchEvent) => [...event.changedTouches].find(({ identifier }) => identifier === pull.current?.id);
    const move = (event: TouchEvent) => {
      const current = pull.current;
      const finger = fingerOf(event);
      if (!current || !finger) return;
      if (!kept) {
        const inwards = finger.clientX - current.x;
        const along = Math.abs(finger.clientY - current.y);
        if (Math.max(inwards, along) < DECIDE_PX) return;
        if (inwards < along) return drop();
        kept = true;
      }
      event.preventDefault();
      if (!pulls) return;
      current.pulling = true;
      follow(current, finger.clientX, event.timeStamp);
    };
    const end = (event: TouchEvent) => {
      const current = pull.current;
      const finger = fingerOf(event);
      if (!current || !finger) return;
      unwatch();
      pull.current = null;
      if (current.pulling) return finish(current, finger.clientX, event.timeStamp);
      if (!keeps || kept || Math.hypot(finger.clientX - current.x, finger.clientY - current.y) > DECIDE_PX) return;
      let under: Element | null | undefined = document.elementsFromPoint(finger.clientX, finger.clientY).find((other) => other !== element);
      // An icon has no click of its own.
      while (under && !(under instanceof HTMLElement)) under = under.parentElement;
      under?.click();
    };
    const start = (event: TouchEvent) => {
      // Two fingers are a pinch, unless the sidebar follows the first already.
      if (event.touches.length > 1 && pull.current?.pulling) return;
      drop();
      const finger = event.changedTouches[0];
      if (!finger || event.touches.length > 1 || pull.current) return;
      // Menus and dialogs lie outside the page (portals), over its edge.
      if (finger.clientX >= EDGE_PX || !element.parentElement?.contains(event.target as Node)) return;
      kept = false;
      pull.current = { id: finger.identifier, x: finger.clientX, y: finger.clientY, pulling: false, lastX: finger.clientX, lastTime: event.timeStamp, speed: 0 };
      const watch = new AbortController();
      unwatch = () => watch.abort();
      const options = { capture: true, passive: false, signal: watch.signal };
      // A finger's events go to what it came down on, by way of the window. That may leave the page meanwhile, as a message
      // that is still being written does, and then they go to it alone.
      for (const target of [window, event.composedPath()[0] ?? window]) {
        target.addEventListener("touchmove", move as EventListener, options);
        target.addEventListener("touchend", end as EventListener, options);
        target.addEventListener("touchcancel", drop, options);
      }
    };
    // Where a listener may keep a finger's moves, the browser asks the page before it scrolls. So that only a finger at the
    // edge waits for that, the listener comes with it. Safari has to know as the finger comes down, from what lies there and
    // listens, also if it takes no touches: that is what the mark is for.
    const listens = () => {};
    const keep = (event: TouchEvent) => event.preventDefault();
    element.addEventListener("touchmove", listens, { passive: false });
    if (keeps) element.addEventListener("touchstart", keep, { passive: false });
    window.addEventListener("touchstart", start, { capture: true, passive: true });
    return () => {
      element.removeEventListener("touchmove", listens);
      element.removeEventListener("touchstart", keep);
      window.removeEventListener("touchstart", start, { capture: true });
      drop();
    };
  }, [pulls, keeps]);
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

  return (
    <div
      ref={mark}
      aria-hidden="true"
      data-sidebar-edge=""
      // Where it keeps the finger as it comes down: over the page, under its menus and dialogs, or over the sidebar.
      className={cn("fixed inset-y-0 left-0 w-4", keeps ? cn("select-none [-webkit-touch-callout:none]", shown ? "z-[51]" : "z-[45]") : "pointer-events-none")}
    />
  );
}
