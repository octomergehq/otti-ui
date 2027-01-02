import { useCallback, useLayoutEffect, useRef, useState } from "react";
import { useReloadHold } from "@/platform-hooks/use-frontend-release";
import {
  canScrollUp,
  distanceFromBottom,
  getDocumentScrollPosition,
  isAtEnd,
  isElasticScroll,
  isTextEntryFocused,
  isTranscriptFieldFocused,
  LIVE_END_TOLERANCE,
  maxScrollTop,
  resolveAutoScrollState,
  shouldSuspendAutoScroll,
  type ScrollPosition,
} from "./auto-scroll-state";
import { movePage } from "./move-page";

/**
 * Why following is paused: the reader's own scrolling (touch, wheel, keys or
 * the scrollbar), a navigation (search, the rail, opening something), or a
 * field of the transcript they write in, which has left the live end.
 */
type PauseReason = "scrolling" | "navigation" | "field";

/** How long after the reader's last upward wheel or key a scroll may still be theirs (smooth scrolling, momentum). */
const INPUT_QUIET_MS = 500;
/** For so long after a place the page has left, Safari on iOS may still report it (`isLateReport`). */
const LATE_REPORT_MS = 500;

/**
 * How much collapsing a phone's chat input (composer.css) would shorten the page: its bars, which fold away,
 * and its text field's height beyond what the collapsed field shows (one or two lines); nothing on wider screens.
 * `composer` is the page's `.chat-composer`: the owner's chat input, or a teammate's with prompt access.
 */
export function composerCollapseHeight(composer: HTMLElement | null): number {
  if (!composer || !window.matchMedia("(max-width: 767px)").matches) return 0;
  let collapse = 0;
  for (const bar of composer.querySelectorAll<HTMLElement>(".composer-box .composer-bar")) collapse += bar.getBoundingClientRect().height;
  // The chat input's field: a queued message's editor above it is a composer too, and doesn't fold.
  const field = composer.querySelector<HTMLElement>('.composer-box .prompt-editor[data-variant="composer"] :is(.prompt-editor-input, .prompt-editor-fallback)');
  if (field) {
    const style = getComputedStyle(field);
    const line = parseFloat(style.lineHeight);
    const padding = parseFloat(style.paddingTop) + parseFloat(style.paddingBottom);
    const height = field.getBoundingClientRect().height;
    // A field at its minimum height may hold less text than it shows, down
    // to one line; a taller one holds as much as it shows.
    const collapsed = height <= parseFloat(style.minHeight) + 0.5 ? line + padding : Math.min(height, 2 * line + padding);
    if (Number.isFinite(collapsed)) collapse += Math.max(0, height - collapsed);
  }
  return collapse;
}

/**
 * The chat's live end, as its transcript keeps to it while it renders and measures its rows (`useChatHistoryVirtualizer`):
 * before the browser paints them, so that no frame shows rows on their way to their places.
 */
export type LiveEnd = {
  /** The chat opens at its first message rather than at its end, and the reader follows the end only once they go there. */
  opensAtStart: boolean;
  /** Whether the reader follows the end and the page shows it. */
  isShown: () => boolean;
  /** Brings the page to its end if the reader follows it and nothing else holds the page. Returns whether it moved. */
  follow: () => boolean;
  /** The reader did what goes on at the chat's end: they sent an edit, whose branch ends with it, or a message. They
   * follow that end once it is in sight, also if they had scrolled up before, to the message; in a chat that
   * `leavesBehind` later messages, once what they sent has taken the place of those. */
  followOnceInSight: () => void;
  /** Set by the transcript: renders the rows where the page is now, at once, after a jump to the end. */
  render: (() => void) | null;
  /** Set by the transcript: the chat went back to an earlier message (Continue from here), and shows the later ones below
   * it until something is written there. */
  leavesBehind: boolean;
};

const toPageEnd = (how?: { opening: boolean }) => movePage(maxScrollTop(getDocumentScrollPosition()), how);

const isUpwardKey = (event: KeyboardEvent) => ["ArrowUp", "PageUp", "Home"].includes(event.key) || (event.key === " " && event.shiftKey);
/** The page's end, by one key press (on a Mac also ⌘↓). */
const isEndKey = (event: KeyboardEvent) => !event.altKey && !event.ctrlKey && (event.metaKey ? event.key === "ArrowDown" : event.key === "End");

/**
 * Follow the document's live bottom until the reader navigates away.
 *
 * `detached` says the reader has left the live end: the chat then shows the
 * jump button. A pause that leaves the reader within LIVE_END_TOLERANCE of the
 * bottom does not: a finger slipping at the bottom, or an empty chat's rubber
 * band, is not reading back.
 *
 * `composerCollapsed` says the phone's composer may collapse to its text, at
 * most two lines, to give the transcript room. Collapsing shortens the
 * page by `composerCollapse()` pixels, so it waits until the reader is that much
 * further away: it never brings them to the end of the page, where they would
 * see the latest messages and a jump button at once.
 *
 * `opensAtStart`: the chat opens at its first message instead, as a reader who
 * went back to it would have it (a published chat, for someone who doesn't
 * know it).
 */
export function useChatAutoScroll(sessionId: string, { composerCollapse, opensAtStart = false }: { composerCollapse?: () => number; opensAtStart?: boolean } = {}) {
  // Observe the always-mounted page, not a transcript inside Suspense. This also
  // includes composer banners, queued messages and delayed history measurements.
  const pageRef = useRef<HTMLDivElement>(null);
  const jumpRef = useRef(() => {});
  const pauseRef = useRef(() => {});
  const composerCollapseRef = useRef(composerCollapse);
  composerCollapseRef.current = composerCollapse;
  const [detached, setDetached] = useState(false);
  const [composerCollapsed, setComposerCollapsed] = useState(false);
  // A chat opens at its end, or at its start: its transcript is laid out there before anything here runs (a parent's
  // effects follow its children's).
  const [liveEnd] = useState<LiveEnd>(() => ({
    opensAtStart,
    isShown: () => false,
    follow: () => (opensAtStart ? movePage(0, { opening: true }) : toPageEnd({ opening: true })),
    followOnceInSight: () => {},
    render: null,
    leavesBehind: false,
  }));
  const jumpToLatest = useCallback(() => jumpRef.current(), []);
  const pauseFollowing = useCallback(() => pauseRef.current(), []);
  // A reload shows the conversation's latest window, not older history: a new
  // release waits while the reader is scrolled back.
  useReloadHold(detached && "reading");

  useLayoutEffect(() => {
    let follow = !liveEnd.opensAtStart;
    let pausedBy: PauseReason | null = follow ? null : "navigation";
    // Set once a paused reader is further than LIVE_END_TOLERANCE from the
    // bottom (and for the composer, further by its collapse too), until
    // following resumes. Collapsing the composer shortens the page, which must
    // not bring the reader back by itself.
    let away = false;
    let collapsed = false;
    let frame: number | null = null;
    const position = getDocumentScrollPosition;
    let touching = false;
    let touchScrolling = false;
    let touchBouncedAtBottom = false;
    let settleTimer: ReturnType<typeof setTimeout> | null = null;
    let previous = position();
    // Where the page stood before it got too short for that. Safari on iOS
    // reports that place once more after the page has left it, for a few
    // frames: past the end, but no rubber band, for which following would wait.
    let formerPlace = -Infinity;
    // Where it has stood lately, and when last.
    let stood: { top: number; at: number }[] = [];
    const standsAt = (top: number) => {
      const at = performance.now();
      stood = [...stood.filter((place) => place.top !== top && at - place.at < LATE_REPORT_MS), { top, at }];
    };
    const lookedAt = (now: ScrollPosition) => {
      if (now.height < previous.height && previous.top > maxScrollTop(now)) formerPlace = previous.top;
      standsAt(now.top);
      previous = now;
    };
    const atFormerPlace = (now: ScrollPosition) => isElasticScroll(now) && Math.abs(now.top - formerPlace) <= 1;
    // The reader's input that can move the page up: a pointer down (the
    // scrollbar, a selection dragged past the edge), an upward wheel or key
    // (touch sets touchScrolling, and a finger that moves `dragged`).
    let pointerDown = false;
    let upwardInputAt = -Infinity;
    let dragged = false;
    /** With a pointer, the wheel or a key, right now. */
    const movedByHand = () => pointerDown || performance.now() - upwardInputAt <= INPUT_QUIET_MS;
    // Safari on iOS also reports a place higher up once more that following has
    // just left, some 10 to 200ms later: what it says about the page was under
    // way as the script moved it, above all while the keyboard closes after
    // Send. Nobody has scrolled up then.
    const isLateReport = (now: ScrollPosition) =>
      follow && now.top < previous.top - 1 && !dragged && !movedByHand() && stood.some(({ top, at }) => Math.abs(now.top - top) <= 1 && performance.now() - at < LATE_REPORT_MS);
    const noteInput = (event: Event) => {
      if (event.type === "pointerdown") pointerDown = true;
      else if (event.type === "pointerup" || event.type === "pointercancel") pointerDown = false;
      else if (event instanceof WheelEvent ? event.deltaY < 0 : event instanceof KeyboardEvent && isUpwardKey(event)) upwardInputAt = performance.now();
    };
    /** Whether the reader is so far from the end that collapsing the composer doesn't bring them there. */
    const canCollapse = (distance: number) => distance > LIVE_END_TOLERANCE + (composerCollapseRef.current?.() ?? 0);
    const markAway = () => {
      if (follow || collapsed) return;
      const distance = distanceFromBottom(position());
      if (distance <= LIVE_END_TOLERANCE) return;
      if (!away) {
        away = true;
        setDetached(true);
      }
      if (canCollapse(distance)) {
        collapsed = true;
        setComposerCollapsed(true);
      }
    };
    const resume = () => {
      follow = true;
      pausedBy = null;
      if (away) {
        away = false;
        setDetached(false);
      }
      if (collapsed) {
        collapsed = false;
        setComposerCollapsed(false);
      }
    };
    const pause = (reason: PauseReason) => {
      // A navigation outranks the scrolling around it: only the reader's
      // return to the bottom (or the jump button) resumes it.
      if (follow || reason === "navigation") pausedBy = reason;
      follow = false;
      if (frame !== null) {
        window.cancelAnimationFrame(frame);
        frame = null;
      }
      markAway();
    };
    // A reader who writes in the transcript (an earlier message's editor, a form of the agent's) stays there once its
    // live end is elsewhere: messages arrived below, or the page moved to show the field whole. Also after the field
    // loses the focus, since following would then pull the button under it away from the press on it. They follow again
    // with the page at its end; and once the field is gone (the edit was sent or cancelled), with the end in sight.
    let field: Element | null = null;
    // Whoever writes after going back (Continue from here) follows from where the chat went back to, however far down that
    // message ends: once the later messages are gone, the end is theirs.
    let wentBack = false;
    const stayWithField = () => {
      const now = position();
      const distance = distanceFromBottom(now);
      if (follow && distance > LIVE_END_TOLERANCE && isTranscriptFieldFocused()) {
        field = document.activeElement;
        wentBack = false;
        pause("field");
      } else if (!follow && pausedBy === "field" && (wentBack ? !liveEnd.leavesBehind : distance <= (field?.isConnected ? 1 : now.viewport / 2))) {
        wentBack = false;
        resume();
        schedule();
      }
    };
    const scrollToBottom = () => {
      standsAt(position().top);
      const moved = toPageEnd();
      // Record the actual clamped offset, not a one-frame 'programmatic' flag.
      // Its eventual scroll event must not be interpreted as reader navigation.
      lookedAt(position());
      return moved;
    };
    // An offset outside the page while no touch or momentum runs is not
    // Safari's rubber band (that scrolls, which sets touchScrolling):
    // WebKit left it there when the page shrank under the reader, for
    // example as a finished reply replaces its streamed text. The write
    // clamps it.
    const mayFollow = () => follow && !touchScrolling && !shouldSuspendAutoScroll();
    const isAway = (now: ScrollPosition) => Math.abs(maxScrollTop(now) - now.top) > 1;
    // The reader can't leave the live end without input: an upward wheel or
    // key, a finger, or a pointer on the scrollbar. A move up from the very
    // bottom without any, in a frame whose page height changed as well, is the
    // browser clamping the offset to content that shrank before other content
    // grew (rows measured and loaded together after a reload, say), or keeping
    // in place what it had in view (Chromium). Not reading back; following goes
    // on to the new bottom.
    const layoutCorrection = (next: ScrollPosition) =>
      !touchScrolling && !movedByHand() && isAtEnd(previous) && next.height !== previous.height;
    // Within the frame that changes the page, before it is painted. A page that
    // has otherwise moved since the last look, but not to its end, was
    // scrolled, and the scroll event that says so is still to come: it decides
    // first.
    const followNow = () => {
      if (!mayFollow()) return false;
      const now = position();
      if (!isAway(now)) {
        lookedAt(now);
        return false;
      }
      return (Math.abs(now.top - previous.top) <= 1 || layoutCorrection(now)) && scrollToBottom();
    };
    // At the next frame, after its scroll events. Focus and intent may change
    // until then.
    const schedule = () => {
      if (!follow || frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        if (mayFollow() && isAway(position())) scrollToBottom();
      });
    };
    // The reader's scrolling has stopped: writes deferred during touch and
    // momentum catch up. A pause by that scrolling which never took the reader
    // away from the live end was not a decision to read back, so following
    // resumes. A navigation's pause stays.
    let elasticTop: number | null = null;
    const settle = () => {
      if (settleTimer !== null) clearTimeout(settleTimer);
      settleTimer = null;
      if (touching) return;
      // Safari rebounds from an elastic offset by itself, scrolling as it goes:
      // wait for that. An offset that stays outside the page without scrolling
      // is no rebound, and settles like any other.
      const now = position();
      if (isElasticScroll(now) && now.top !== elasticTop) {
        elasticTop = now.top;
        settleLater();
        return;
      }
      elasticTop = null;
      touchScrolling = dragged = false;
      touchBouncedAtBottom = false;
      // The page got shorter under a reader, and Safari left it past its end,
      // where it shows nothing.
      if (isElasticScroll(now) && !shouldSuspendAutoScroll()) {
        movePage(now.top);
        lookedAt(position());
      }
      markAway();
      if (!follow && pausedBy === "scrolling" && !away) resume();
      schedule();
    };
    // scrollend isn't available on older iOS. Debounce actual scroll activity,
    // rather than repeatedly forcing the bottom while Safari owns momentum.
    const settleLater = () => {
      if (settleTimer !== null) clearTimeout(settleTimer);
      settleTimer = setTimeout(settle, 200);
    };
    const onScroll = () => {
      let next = position();
      // Back from there at once, also under a reader who doesn't follow: what
      // else looks at the page at this event, such as an open menu that keeps
      // clear of the header, finds both where the screen shows them. The
      // screen never left, so there is nothing to keep drawn (`movePage`).
      if (((atFormerPlace(next) && !touchScrolling) || isLateReport(next)) && !shouldSuspendAutoScroll()) {
        window.scrollTo({ top: maxScrollTop(next), behavior: "instant" });
        next = position();
      }
      if (isElasticScroll(next) && !atFormerPlace(next)) touchScrolling = true;
      if (touching && next.top > maxScrollTop(next) + 1) touchBouncedAtBottom = true;
      if (!shouldSuspendAutoScroll()) {
        const following = resolveAutoScrollState({ current: follow, previous, next });
        if (following && !follow) resume();
        else if (!following && follow && !layoutCorrection(next)) pause("scrolling");
        schedule();
      } else if (!follow && dragged) {
        // Above a phone's keyboard Safari moves the page as well. There only a
        // finger brings the reader back to the end, or its momentum.
        if (resolveAutoScrollState({ current: follow, previous, next })) resume();
        // The composer is unfolded while they write in it. So close to the end
        // it stays so as the keyboard goes: folding would bring them there.
        else if (collapsed && !canCollapse(distanceFromBottom(next))) {
          collapsed = false;
          setComposerCollapsed(false);
        }
      }
      stayWithField();
      lookedAt(next);
      markAway();
      // A trackpad nudge or a scrollbar drag that stays at the live end
      // settles like touch.
      if (touchScrolling || (!follow && pausedBy === "scrolling" && !away)) settleLater();
    };

    // Stop before the next follow frame, including a small upward gesture still
    // within the bottom tolerance. Scrolling an editor/tool output is not a
    // request to detach the document from the live response. Upward input that
    // cannot move the document (a chat that fits the window, the top's rubber
    // band) does not stop following; scrolling down at the end resumes it, also
    // where content shrinking below left a detached reader at the bottom.
    const scrollsNestedElement = (target: EventTarget | null, direction: "up" | "down") => {
      // A dialog over the chat (Latest's preview, or the phone's sidebar)
      // scrolls itself: its gestures and keys are not about the chat behind it.
      if (target instanceof Element && target.closest("[role='dialog'], [role='alertdialog']")) return true;
      for (let node = target instanceof Element ? target : null; node && node !== document.body; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (node.scrollHeight > node.clientHeight && /auto|scroll/.test(style.overflowY)) {
          // At its edge, wheel/touch movement may chain to the document.
          const moves = direction === "up" ? node.scrollTop > 0 : node.scrollTop + node.clientHeight < node.scrollHeight - 1;
          if (moves || /contain|none/.test(style.overscrollBehaviorY)) return true;
        }
      }
      return false;
    };
    const scrollIntent = (direction: "up" | "down", target: EventTarget | null) => {
      // Only input that would change following needs a look at what it scrolls.
      if (direction === "up" ? !follow : follow) return;
      if (scrollsNestedElement(target, direction)) return;
      const next = position();
      if (direction === "up") {
        if (!canScrollUp(next)) return;
        pause("scrolling");
        settleLater();
      } else if (isAtEnd(next)) {
        resume();
        schedule();
      }
    };
    const onWheel = (event: WheelEvent) => {
      if (event.ctrlKey || event.deltaY === 0) return;
      scrollIntent(event.deltaY < 0 ? "up" : "down", event.target);
    };
    let touchY: number | null = null;
    const onTouchStart = (event: TouchEvent) => {
      if (event.target instanceof Element && event.target.closest("[role='dialog'], [role='alertdialog']")) return;
      touching = true;
      touchScrolling = true;
      dragged = false;
      const next = position();
      touchBouncedAtBottom = next.top > maxScrollTop(next) + 1;
      touchY = event.touches.length === 1 ? event.touches[0]!.clientY : null;
    };
    const onTouchMove = (event: TouchEvent) => {
      const nextY = event.touches.length === 1 ? event.touches[0]!.clientY : null;
      const next = position();
      if (next.top > maxScrollTop(next) + 1) touchBouncedAtBottom = true;
      if (touchY !== null && nextY !== null && nextY !== touchY) {
        dragged = true;
        // A finger moving down pulls the page toward older messages, unless it
        // only reverses a pull past the end.
        const reversingBounce = touchBouncedAtBottom && next.top >= maxScrollTop(next) - 1;
        if (nextY < touchY) scrollIntent("down", event.target);
        else if (!reversingBounce) scrollIntent("up", event.target);
      }
      touchY = nextY;
    };
    const onTouchEnd = () => {
      if (!touching) return;
      touching = false;
      touchY = null;
      settleLater();
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || isTextEntryFocused()) return;
      if (isUpwardKey(event)) scrollIntent("up", event.target);
      else if (isEndKey(event)) {
        // As the button to the latest messages does it. The browser alone would stop where the end was by estimates: rows
        // are measured as they come into view, before the scroll event says that the reader has arrived.
        if (!scrollsNestedElement(event.target, "down")) jumpRef.current();
      } else if (!event.altKey && !event.ctrlKey && !event.metaKey && (["ArrowDown", "PageDown"].includes(event.key) || event.key === " ")) {
        scrollIntent("down", event.target);
      }
    };
    // Geometry changes do not express a decision to stop following. While
    // following is paused, content arriving below takes the reader away from
    // the live end. They are reported before the frame that shows them is
    // painted, and followed in that frame.
    const onGeometry = () => {
      stayWithField();
      markAway();
      followNow();
      schedule();
      if (!follow && isElasticScroll(position())) settleLater();
    };
    pauseRef.current = () => {
      pause("navigation");
      // Record the current scroll position so a programmatic navigation jump
      // (useTranscriptJump's scrollTo/scrollBy) is not mistaken by onScroll for
      // the reader scrolling back down to the bottom.
      previous = position();
    };
    jumpRef.current = () => {
      resume();
      if (scrollToBottom()) liveEnd.render?.();
      schedule();
    };
    liveEnd.isShown = () => {
      const now = position();
      return follow && maxScrollTop(now) > 1 && isAtEnd(now);
    };
    liveEnd.follow = () => {
      // The render that brings what they wrote after going back also shows the page at its end.
      if (wentBack) stayWithField();
      return followNow();
    };
    // As for a field that is gone, whatever paused them before.
    liveEnd.followOnceInSight = () => {
      if (follow) return;
      pausedBy = "field";
      field = null;
      wentBack = liveEnd.leavesBehind;
      stayWithField();
    };
    setDetached(false);
    setComposerCollapsed(false);
    onGeometry();
    const observer = new ResizeObserver(onGeometry);
    if (pageRef.current) observer.observe(pageRef.current);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("scrollend", settle);
    window.addEventListener("resize", onGeometry);
    window.visualViewport?.addEventListener("resize", onGeometry);
    window.addEventListener("wheel", onWheel, { passive: true });
    window.addEventListener("touchstart", onTouchStart, { passive: true });
    window.addEventListener("touchmove", onTouchMove, { passive: true });
    window.addEventListener("touchend", onTouchEnd, { passive: true });
    window.addEventListener("touchcancel", onTouchEnd, { passive: true });
    window.addEventListener("keydown", onKeyDown);
    // In the capture phase, so input that a page element stops still counts.
    const inputEvents = ["wheel", "keydown", "pointerdown", "pointerup", "pointercancel"] as const;
    for (const type of inputEvents) window.addEventListener(type, noteInput, { capture: true, passive: true });
    // Resume even when streaming finished while a protected editor had focus.
    document.addEventListener("focusout", schedule);
    return () => {
      observer.disconnect();
      if (frame !== null) window.cancelAnimationFrame(frame);
      if (settleTimer !== null) clearTimeout(settleTimer);
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("scrollend", settle);
      window.removeEventListener("resize", onGeometry);
      window.visualViewport?.removeEventListener("resize", onGeometry);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("touchstart", onTouchStart);
      window.removeEventListener("touchmove", onTouchMove);
      window.removeEventListener("touchend", onTouchEnd);
      window.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("keydown", onKeyDown);
      for (const type of inputEvents) window.removeEventListener(type, noteInput, { capture: true });
      document.removeEventListener("focusout", schedule);
      jumpRef.current = () => {};
      pauseRef.current = () => {};
      liveEnd.isShown = () => false;
      liveEnd.follow = () => false;
      liveEnd.followOnceInSight = () => {};
      // The chat scrolled the page, and a shorter one may take its place. Safari
      // can stay where the chat was scrolled to then, past that page's end: it
      // shows nothing there, or a page that takes no clicks. Put back once the
      // new page is in the document, before it is painted.
      queueMicrotask(() => movePage(window.scrollY));
    };
  }, [sessionId, liveEnd]);

  return { pageRef, detached, composerCollapsed, jumpToLatest, pauseFollowing, liveEnd };
}
