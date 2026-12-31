/**
 * The left edge of a phone's screen on the first page and, in the iPhone app, on the pages opened from the sidebar
 * (`usePullsSidebar`): a swipe from there pulls the sidebar in. It follows the finger, and opens or slides back once the
 * finger lets go. A slight swipe opens it (`opens`).
 *
 * From any other page the browser's own gesture goes back (navigation/app-history.ts), and it takes the same finger, so
 * there is none of this there: nor on a first page that has another site or document beneath it in a browser, whose gesture
 * leads to that. From a page opened from the sidebar it leads to the sidebar too, and in a browser it is the only one that
 * does. The app keeps it away there, since on iOS it hardly ever gets there at a slow or a slight swipe: iOS reckons how the
 * finger brakes, so one that rests before it lets go counts as on its way back, however far it came.
 *
 * Nothing lies over the page there: a tap clicks what it meets, and a finger that moves up or down scrolls it, as
 * everywhere. The page only watches a finger that comes down at the edge, and keeps its moves once it goes sideways
 * (`preventDefault`), so that nothing scrolls along with the sidebar.
 *
 * In the iPhone app the page keeps the swipe to itself (phone/integration.tsx), and the app keeps the web view's away.
 * Beneath the first page an earlier document can lie there (the sign-in's, before this one), which is no place to go back to.
 * An older app keeps the web view's swipe away only beside the page, and it starts as soon as the finger moves: with such an
 * app the first page keeps the finger as it comes down, over the page as over the sidebar, and has to pass its tap on;
 * nothing scrolls under it. On its other pages the web view's swipe stays.
 *
 * On a phone held sideways the page ends clear of the notch, and the screen's edge lies beside it, where the page gets no
 * touches. There the app says where the finger is: the sidebar follows it from where it comes into the page.
 */
import { useEffect, useRef, type RefObject } from "react";
import { showSidebar, SIDEBAR_SLIDE_MS } from "@/app/navigation/app-history";
import { useEntryMark, usePullsSidebar } from "@/app/navigation/use-app-history";
import { appKeepsWholeEdge, inPhoneApp, phone } from "@/app/phone/bridge";
import { cn } from "@/lib/utils";

/** A swipe starts this close to the edge (the mark's `w-4`). */
const EDGE_PX = 16;
/** A move this long says which way the finger goes. */
const DECIDE_PX = 6;
/** Pulled this far in, the sidebar opens, however slowly the finger came and also when it rests before it lets go. */
const OPEN_PX = 32;
/** The app tells of a finger beside the page once it has come this far. */
const TOLD_PX = 15;
/** A finger on its way back at this speed (px/ms) takes the sidebar along. */
const BACK_SPEED = 0.1;
/** Its speed is that of its last moments (ms), not of its last move: a finger rolls a little as it lifts. */
const LAST_MS = 100;

type Place = { x: number; time: number };
/** `id`: the finger's touch, or `app` for one beside the page. `x`, `y`: where it came down. `at`: where the sidebar's edge
 * meets it. `far`: the furthest it came in. `trail`: where it has been. */
type Pull = { id: number | "app"; x: number; y: number; at: number; far: number; trail: Place[]; pulling: boolean };

/** How fast a finger that lets go now went in its last moments. One that rested has no speed. */
function lastSpeed(trail: Place[], { x, time }: Place): number {
  // Where it was as they began.
  const before = trail.findLast((place) => time - place.time >= LAST_MS) ?? trail[0];
  return before ? (x - before.x) / Math.min(LAST_MS, Math.max(1, time - before.time)) : 0;
}

/** Whether the sidebar opens once the finger lets go. From the screen's very edge inwards means nothing else, so a slight
 * swipe is enough. It slides back when the finger had come back a quarter of its way or was still on its way back, or when
 * it went up or down after all (`along`: how far). */
function opens({ x, far, trail }: Pull, end: Place, along: number): boolean {
  const pulled = end.x - x;
  return pulled >= Math.max(OPEN_PX, far * 0.75, along / 2) && lastSpeed(trail, end) > -BACK_SPEED;
}

/** `shown`: the sidebar is the screen, and there is nothing to pull in. */
export function SidebarEdge({ sidebar, shown }: { sidebar: RefObject<HTMLElement | null>; shown: boolean }) {
  const { step, alone } = useEntryMark();
  const keeps = inPhoneApp && step === 0 && !alone && !appKeepsWholeEdge;
  const pulls = usePullsSidebar() && !shown;
  const mark = useRef<HTMLDivElement>(null);
  const pull = useRef<Pull | null>(null);
  /** The sidebar slides the rest of its way, in or back. */
  const slide = useRef<{ open: boolean; timer: number } | null>(null);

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
    const timer = window.setTimeout(() => {
      slide.current = null;
      if (!open) return release();
      showSidebar({ slid: true });
      // Once it is the screen, its own styles hold it where the finger left it.
      requestAnimationFrame(release);
    }, SIDEBAR_SLIDE_MS + 20);
    slide.current = { open, timer };
  };
  /** The sidebar's edge follows the finger, also from its way back. */
  const follow = (current: Pull, to: Place) => {
    const width = sidebar.current?.offsetWidth ?? 0;
    if (!width) return;
    // A keyboard goes as the sidebar comes: iOS moved the page up for it, which would cut the sidebar off at its top.
    if (!current.pulling && document.activeElement instanceof HTMLElement) document.activeElement.blur();
    current.pulling = true;
    window.clearTimeout(slide.current?.timer);
    slide.current = null;
    current.far = Math.max(current.far, to.x - current.x);
    current.trail.push(to);
    place(Math.min(0, to.x - current.at - width), false);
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
      if (pulls) follow(current, { x: finger.clientX, time: event.timeStamp });
    };
    const end = (event: TouchEvent) => {
      const current = pull.current;
      const finger = fingerOf(event);
      if (!current || !finger) return;
      unwatch();
      pull.current = null;
      if (current.pulling) return letGo(opens(current, { x: finger.clientX, time: event.timeStamp }, Math.abs(finger.clientY - current.y)));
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
      if (!finger || event.touches.length > 1 || pull.current || slide.current?.open) return;
      // Menus and dialogs lie outside the page (portals), over its edge.
      if (finger.clientX >= EDGE_PX || !element.parentElement?.contains(event.target as Node)) return;
      kept = false;
      const { identifier: id, clientX: x, clientY: y } = finger;
      pull.current = { id, x, y, at: x, far: 0, trail: [{ x, time: event.timeStamp }], pulling: false };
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
      if (event.type !== "edge" || slide.current?.open || (pull.current && pull.current.id !== "app")) return;
      if (event.phase === "cancel") return cancel();
      const { x, time } = event;
      pull.current ??= { id: "app", x: x - TOLD_PX, y: 0, at: 0, far: 0, trail: [{ x, time }], pulling: false };
      if (event.phase === "move") return follow(pull.current, { x, time });
      letGo(opens(pull.current, { x, time }, 0));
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
