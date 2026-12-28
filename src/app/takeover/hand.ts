/**
 * What a person's hand does on a live picture, as input for what it shows: a
 * browser's tab or a computer's screen.
 *
 * - The mouse (and a pen) is the source's own pointer: clicks with their
 *   count, the wheel, right-click; a drag keeps the pointer captured.
 * - Touch: a tap clicks, one finger scrolls, touch and hold presses the mouse
 *   button so the finger drags, and two fingers zoom the picture. Pointer mode
 *   makes one finger move the pointer without clicking, for what shows on
 *   hover.
 *
 * While the page only watches (`watches`), nothing of this reaches the source:
 * two fingers still zoom, and one finger moves the zoomed picture.
 */
import { TAKEOVER_MODIFIER, type TakeoverHandInput } from "@ricsam/r5d-api/takeover-protocol";
import { isApple } from "./device";
import { fitScale, MAX_ZOOM, type Point, type Size, type View } from "./layout";

/** What touch does with the source's pointer, drawn over the picture at a
 * point of it: the mouse button a held finger keeps down, or where pointer
 * mode left the pointer. */
export type TouchCue = { kind: "press" | "pointer"; x: number; y: number };

/** What the input handlers read as it is now, without being bound again. */
export type HandState = {
  view: View;
  picture: Size | null;
  stage: Size | null;
  fullStage: Size | null;
  /** Input reaches the source. */
  live: boolean;
  /** The page only watches. */
  watches: boolean;
  pointerMode: boolean;
  /** Whether the source is a Mac, whose shortcuts are Command's. */
  macHost: boolean;
};

export type HandOptions = {
  state: () => HandState;
  send(event: TakeoverHandInput): void;
  /** The picture is zoomed to this view, or fits the stage again. */
  zoom(view: View | null): void;
  cue(cue: TouchCue | null): void;
  /** Something was clicked, or a drag ended there. */
  used(point: Point): void;
  /** What is typed goes on from here: the page's hidden field starts afresh. */
  typingMoved(): void;
  /** Typing goes to the page's hidden field, which a click must not take the focus from. */
  focusTyping(): void;
  /** Modifiers held on the page, such as a phone's ⌘ (a mask as the input's): the next click has them, and takes them. */
  takeHeld(): number;
  /** Someone who only watches clicked or tapped the picture. */
  watcherClicked?(): void;
};

const TAP_SLOP_PX = 10;
const DOUBLE_TAP_MS = 350;
/** A finger held still this long presses the source's mouse button there (in pointer mode it only points). */
const HOLD_MS = 450;
/** A finger that didn't move for this long before it is lifted stood still. */
const STILL_MS = 100;

/** Shortcuts as the source's system has them. A Mac's (`macHost`):
 * another platform's Control shortcuts are its Command ones, and Control with
 * the arrows or Backspace (word moves) is its Option. Linux's, for a browser
 * in a server's container: an Apple device's Command
 * shortcuts are its Control ones, and Option with the arrows or Backspace is
 * its Control. */
export function modifierMask(event: { altKey: boolean; ctrlKey: boolean; metaKey: boolean; shiftKey: boolean; key?: string }, macHost = true): number {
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

type Wheel = Extract<TakeoverHandInput, { kind: "wheel" }>;

/** Binds a stage's mouse, touch and wheel; natively, since touch and wheel must not be passive. Returns the unbinding. */
export function bindHand(element: HTMLElement, options: HandOptions): () => void {
  const { state, send } = options;
  let frame = 0;
  let move: TakeoverHandInput | null = null;
  let wheel: Wheel | null = null;
  /** The touch cue to draw with the next frame's move; undefined leaves it. */
  let cue: TouchCue | null | undefined;
  const flush = () => {
    frame = 0;
    if (move) send(move);
    if (wheel) send(wheel);
    if (cue !== undefined) options.cue(cue);
    move = null;
    wheel = null;
    cue = undefined;
  };
  const schedule = () => {
    frame ||= requestAnimationFrame(flush);
  };
  const queueWheel = (x: number, y: number, deltaX: number, deltaY: number, modifiers: number) => {
    wheel = { kind: "wheel", x, y, deltaX: (wheel?.deltaX ?? 0) + deltaX, deltaY: (wheel?.deltaY ?? 0) + deltaY, modifiers };
    schedule();
  };
  /** A point of the window in the picture's own pixels, or null outside it. */
  const toPicture = (clientX: number, clientY: number, clamp = false): Point | null => {
    const { view, picture } = state();
    if (!picture) return null;
    const rect = element.getBoundingClientRect();
    const x = (clientX - rect.left - view.x) / view.scale,
      y = (clientY - rect.top - view.y) / view.scale;
    if (!clamp && (x < 0 || y < 0 || x > picture.width || y > picture.height)) return null;
    return { x: Math.max(0, Math.min(picture.width - 1, x)), y: Math.max(0, Math.min(picture.height - 1, y)) };
  };
  const button = (code: number) => (code === 1 ? "middle" : code === 2 ? "right" : "left") as "left" | "middle" | "right";
  // This page's own controls on the stage (a dialog, Resume, Type here) are not the picture.
  const onControl = (event: Event) => event.target instanceof Element && !!event.target.closest("[data-takeover-control]");
  let lastDown = { at: 0, x: 0, y: 0, count: 0, button: -1 };
  /** Mouse buttons sent down to the source, so only their release follows. */
  const pressed = new Set<number>();

  // The mouse (and a pen): the source's own pointer.
  const pointerDown = (event: PointerEvent) => {
    if (event.pointerType === "touch" || onControl(event)) return;
    event.preventDefault();
    const point = toPicture(event.clientX, event.clientY);
    if (state().watches) {
      if (point) options.watcherClicked?.();
      return;
    }
    options.focusTyping();
    if (!point) return;
    element.setPointerCapture(event.pointerId);
    const now = performance.now();
    const count =
      now - lastDown.at < 500 && Math.hypot(point.x - lastDown.x, point.y - lastDown.y) < 5 && lastDown.button === event.button ? Math.min(3, lastDown.count + 1) : 1;
    lastDown = { at: now, x: point.x, y: point.y, count, button: event.button };
    options.used(point);
    options.typingMoved();
    if (move) flush();
    pressed.add(event.button);
    send({ kind: "mouse", type: "down", ...point, button: button(event.button), clickCount: count, modifiers: modifierMask(event, state().macHost) | options.takeHeld() });
  };
  const pointerMove = (event: PointerEvent) => {
    if (event.pointerType === "touch" || state().watches || (onControl(event) && !element.hasPointerCapture(event.pointerId))) return;
    const point = toPicture(event.clientX, event.clientY, element.hasPointerCapture(event.pointerId));
    if (!point) return;
    move = { kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: modifierMask(event, state().macHost) };
    schedule();
  };
  const pointerUp = (event: PointerEvent) => {
    if (event.pointerType === "touch" || !pressed.delete(event.button)) return;
    if (element.hasPointerCapture(event.pointerId)) element.releasePointerCapture(event.pointerId);
    const point = toPicture(event.clientX, event.clientY, true);
    if (!point) return;
    if (move) flush();
    send({ kind: "mouse", type: "up", ...point, button: button(event.button), clickCount: lastDown.count || 1, modifiers: modifierMask(event, state().macHost) });
  };
  const onWheel = (event: WheelEvent) => {
    if (onControl(event)) return;
    event.preventDefault();
    if (state().watches) return;
    const point = toPicture(event.clientX, event.clientY, true);
    if (!point) return;
    // What is shown moves as far as the wheel says, at whatever size the picture has here.
    const unit = event.deltaMode === 2 ? (state().picture?.height ?? 600) : (event.deltaMode === 1 ? 16 : 1) / (state().view.scale || 1);
    queueWheel(point.x, point.y, event.deltaX * unit, event.deltaY * unit, modifierMask(event, state().macHost));
  };
  const contextMenu = (event: Event) => event.preventDefault();

  // Touch: a tap clicks; one finger scrolls, or in pointer mode moves the
  // pointer without clicking; a finger held still presses the mouse button
  // until it lifts, so moving it drags; two fingers zoom the picture.
  type Gesture =
    | { kind: "none" }
    /** One finger down that has not moved yet: a tap, a hold or the start of a move. */
    | { kind: "pending"; id: number; startX: number; startY: number; lastX: number; lastY: number; at: number }
    | { kind: "scroll"; id: number; lastX: number; lastY: number; samples: { t: number; dx: number; dy: number }[] }
    /** Pointer mode: the finger moves the source's pointer, no button down. */
    | { kind: "point"; id: number }
    /** Touch and hold: the source's left button is down until this finger lifts. */
    | { kind: "press"; id: number; point: Point }
    /** Only watching: the finger moves the zoomed picture. */
    | { kind: "pan"; id: number; startX: number; startY: number; start: View }
    | { kind: "pinch"; distance: number; midX: number; midY: number; start: View }
    | { kind: "done" };
  let gesture: Gesture = { kind: "none" };
  let lastTap = { at: 0, x: 0, y: 0, count: 0 };
  let momentum = 0;
  let holdTimer: ReturnType<typeof setTimeout> | undefined;
  const stopMomentum = () => {
    cancelAnimationFrame(momentum);
    momentum = 0;
  };
  const touchOf = (list: TouchList, id: number) => [...list].find((touch) => touch.identifier === id);
  /** The source's pointer goes to `point` with the next frame, as the mouse's moves do: at a steady rate. */
  const pointTo = (point: Point, drawn: TouchCue["kind"] | null) => {
    move = { kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 };
    if (drawn) cue = { kind: drawn, ...point };
    schedule();
  };
  const showCue = (next: TouchCue | null) => {
    cue = undefined;
    options.cue(next);
  };
  // A finger held still: the mouse button goes down where it is, which the
  // source takes as a mouse press, and its moves until it lifts are a drag. In
  // pointer mode it only points, so lifting it does not click.
  const hold = (pending: Extract<Gesture, { kind: "pending" }>) => {
    clearTimeout(holdTimer);
    if (state().watches) return;
    holdTimer = setTimeout(() => {
      if (gesture !== pending) return;
      if (state().pointerMode) {
        gesture = { kind: "point", id: pending.id };
        return;
      }
      const point = toPicture(pending.lastX, pending.lastY);
      if (!point || !state().live) return;
      gesture = { kind: "press", id: pending.id, point };
      lastTap = { at: 0, x: 0, y: 0, count: 0 };
      options.typingMoved();
      if (move) flush();
      send({ kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 });
      send({ kind: "mouse", type: "down", ...point, button: "left", clickCount: 1, modifiers: options.takeHeld() });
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
    // What a flick had still to send would move on what this finger stops.
    if (gesture.kind === "none") wheel = null;
    // The finger that holds the mouse button keeps it; others are ignored until it lifts.
    if (gesture.kind === "press") return;
    const touches = event.touches;
    if (touches.length === 1 && gesture.kind === "none") {
      const t = touches[0]!;
      const pending = { kind: "pending" as const, id: t.identifier, startX: t.clientX, startY: t.clientY, lastX: t.clientX, lastY: t.clientY, at: performance.now() };
      gesture = pending;
      hold(pending);
      // The pointer goes to the finger first, so what shows on hover is there before a press.
      const point = state().watches ? null : toPicture(t.clientX, t.clientY);
      if (point) pointTo(point, state().pointerMode ? "pointer" : null);
    } else if (touches.length === 2) {
      const [a, b] = [touches[0]!, touches[1]!];
      gesture = {
        kind: "pinch",
        distance: Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)),
        midX: (a.clientX + b.clientX) / 2,
        midY: (a.clientY + b.clientY) / 2,
        start: state().view,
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
      gesture = state().watches
        ? { kind: "pan", id: gesture.id, startX: gesture.startX, startY: gesture.startY, start: state().view }
        : state().pointerMode
          ? { kind: "point", id: gesture.id }
          : { kind: "scroll", id: gesture.id, lastX: gesture.startX, lastY: gesture.startY, samples: [] };
    }
    if (gesture.kind === "press" || gesture.kind === "point") {
      const t = touchOf(event.touches, gesture.id);
      const point = t ? toPicture(t.clientX, t.clientY, true) : null;
      if (!point) return;
      if (gesture.kind === "press") gesture.point = point;
      pointTo(point, gesture.kind === "press" ? "press" : "pointer");
      return;
    }
    if (gesture.kind === "scroll") {
      const t = touchOf(event.touches, gesture.id);
      const point = t ? toPicture(t.clientX, t.clientY, true) : null;
      if (!t || !point) return;
      const scale = state().view.scale || 1;
      const dx = (gesture.lastX - t.clientX) / scale,
        dy = (gesture.lastY - t.clientY) / scale;
      gesture.lastX = t.clientX;
      gesture.lastY = t.clientY;
      const now = performance.now();
      gesture.samples = [...gesture.samples.filter((sample) => now - sample.t < 100), { t: now, dx, dy }];
      queueWheel(point.x, point.y, dx, dy, 0);
      return;
    }
    const { picture, fullStage } = state();
    if (!picture || !fullStage) return;
    const base = fitScale(fullStage, picture);
    if (gesture.kind === "pan") {
      const t = touchOf(event.touches, gesture.id);
      const { start } = gesture;
      // A picture that fits has nowhere to go.
      if (t && start.scale > base * 1.01) options.zoom({ scale: start.scale, x: start.x + t.clientX - gesture.startX, y: start.y + t.clientY - gesture.startY });
    }
    if (gesture.kind === "pinch" && event.touches.length >= 2) {
      const [a, b] = [event.touches[0]!, event.touches[1]!];
      const distance = Math.max(1, Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY));
      const scale = Math.min(base * MAX_ZOOM, Math.max(base, gesture.start.scale * (distance / gesture.distance)));
      const rect = element.getBoundingClientRect();
      const midX = (a.clientX + b.clientX) / 2 - rect.left,
        midY = (a.clientY + b.clientY) / 2 - rect.top;
      // The picture point under the fingers stays under them.
      const px = (gesture.midX - rect.left - gesture.start.x) / gesture.start.scale,
        py = (gesture.midY - rect.top - gesture.start.y) / gesture.start.scale;
      options.zoom(scale / base < 1.02 ? null : { scale, x: midX - px * scale, y: midY - py * scale });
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
      const point = (t && toPicture(t.clientX, t.clientY, true)) ?? gesture.point;
      gesture = event.touches.length ? { kind: "done" } : { kind: "none" };
      if (move) flush();
      send({ kind: "mouse", type: "up", ...point, button: "left", clickCount: 1, modifiers: 0 });
      showCue(null);
      // Where the keyboard keeps the picture: set at the release, so the picture never moves under a drag.
      options.used(point);
      return;
    }
    if (gesture.kind === "pending" && event.touches.length === 0) {
      clearTimeout(holdTimer);
      const { startX, startY, at } = gesture;
      gesture = { kind: "none" };
      if (cancelled || performance.now() - at > 1_000) return;
      const point = toPicture(startX, startY);
      if (!point) return;
      if (state().watches) return options.watcherClicked?.();
      const now = performance.now();
      const count = now - lastTap.at < DOUBLE_TAP_MS && Math.hypot(point.x - lastTap.x, point.y - lastTap.y) < 30 ? Math.min(3, lastTap.count + 1) : 1;
      lastTap = { at: now, ...point, count };
      options.used(point);
      options.typingMoved();
      if (move) flush();
      send({ kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 });
      send({ kind: "mouse", type: "down", ...point, button: "left", clickCount: count, modifiers: options.takeHeld() });
      send({ kind: "mouse", type: "up", ...point, button: "left", clickCount: count, modifiers: 0 });
      if (state().pointerMode) showCue({ kind: "pointer", ...point });
      return;
    }
    if (gesture.kind === "point" && event.touches.length === 0) {
      // The pointer stays where the finger left it, so what it opened stays open.
      gesture = { kind: "none" };
      return;
    }
    if (gesture.kind === "scroll" && event.touches.length === 0) {
      const samples = gesture.samples;
      const point = toPicture(gesture.lastX, gesture.lastY, true);
      gesture = { kind: "none" };
      // The finger is lifted here: for a source that makes a finger of what is turned, as one does for a simulated phone.
      if (point) {
        flush();
        send({ kind: "mouse", type: "move", ...point, button: "none", clickCount: 0, modifiers: 0 });
      }
      // A flick keeps scrolling for a moment, slowing down. A finger that stood still first is no flick.
      const span = samples.length > 1 ? samples.at(-1)!.t - samples[0]!.t : 0;
      if (cancelled || !point || span <= 0 || performance.now() - samples.at(-1)!.t > STILL_MS) return;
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
    else if (gesture.kind === "pinch" || gesture.kind === "pan") gesture = { kind: "done" };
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
}
