import { keptRoom } from "./page-length";

/** Read at scroll time, not when scheduling: focus can change before the frame. */
export function isTextEntryFocused() {
  const focused = document.activeElement;
  return focused instanceof HTMLElement && (focused.matches("input, textarea, select") || focused.isContentEditable);
}

/** Whether the reader writes in a row of the transcript: an earlier message's editor, or a form of the agent's. */
export function isTranscriptFieldFocused() {
  return isTextEntryFocused() && !!document.activeElement?.closest(".chat-transcript [data-row-key]");
}

export function shouldSuspendAutoScroll() {
  if (!isTextEntryFocused()) return false;
  // Where Enter sends (`enterSends`), it keeps the sticky composer focused. That
  // must not disable following, however narrow the window is. Transcript/other
  // editors still own their scroll anchor, as do a touch device's editors while
  // Safari is managing the keyboard and caret.
  return window.matchMedia("(pointer: coarse)").matches || !document.activeElement?.closest(".chat-composer");
}

export type ScrollPosition = { top: number; height: number; viewport: number };

/**
 * How near the bottom still counts as the live end. A reader paused
 * there has not left it: the jump button and the phone's collapsed composer
 * wait until they are further away, and a pause by their own scrolling that
 * ends there resumes following.
 */
export const LIVE_END_TOLERANCE = 24;

/** Scrolling down to within this distance of the bottom resumes following. */
const RETURN_DISTANCE = 64;

/** Use the same window viewport as the history virtualizer, not Safari's root
 * clientHeight (which can differ while browser chrome is collapsed). Keyboard /
 * pinch-zoom visualViewport dimensions are not the document scroll range.
 * The room kept below the chat above a phone's keyboard is left out: Safari's
 * own viewport then reaches down to the page's end. */
export function getDocumentScrollPosition(): ScrollPosition {
  const top = window.scrollY;
  const viewport = window.innerHeight;
  const room = keptRoom();
  const height = document.documentElement.scrollHeight - room;
  return { top, height, viewport: room ? Math.min(viewport, height - top) : viewport };
}

export function maxScrollTop(position: ScrollPosition) {
  return Math.max(0, position.height - position.viewport);
}

export function isElasticScroll(position: ScrollPosition) {
  return position.top < -1 || position.top > maxScrollTop(position) + 1;
}

function clampedScrollTop(position: ScrollPosition) {
  return Math.max(0, Math.min(position.top, maxScrollTop(position)));
}

export function distanceFromBottom(position: ScrollPosition) {
  return maxScrollTop(position) - clampedScrollTop(position);
}

/** Whether scrolling up can move the document: not in a chat that fits the
 * window, such as an empty one, nor at the top, where Safari only rubber-bands. */
export function canScrollUp(position: ScrollPosition) {
  return clampedScrollTop(position) > 1;
}

/** Whether the document is at its end, where scrolling down cannot move it. */
export function isAtEnd(position: ScrollPosition) {
  return distanceFromBottom(position) <= 1;
}

export function resolveAutoScrollState({ current, previous, next }: { current: boolean; previous: ScrollPosition; next: ScrollPosition }) {
  // Safari reports offsets outside the scroll range during rubber-banding.
  // Compare both clamped samples so the rebound is not mistaken for navigation.
  const movement = clampedScrollTop(next) - clampedScrollTop(previous);
  const rangeChange = maxScrollTop(next) - maxScrollTop(previous);
  // Upward navigation can coincide with streaming. Discount content shrink /
  // anchor corrections, and don't treat viewport resizing as scrolling away.
  if (next.viewport === previous.viewport && movement < Math.min(0, rangeChange) - 1) return false;
  // Geometry alone cannot resume a paused reader. Downward movement beyond its
  // correction can, even when arrival coincides with streaming or toolbar resize.
  if (movement > Math.max(0, rangeChange) && distanceFromBottom(next) <= RETURN_DISTANCE) return true;
  return current;
}
