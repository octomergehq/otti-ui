/**
 * Zooming an image on its stage: the steps of its buttons, and what a hand does there.
 *
 * - Fingers: two zoom the image and move it, one moves it once it is zoomed in, and a double tap zooms in on that place or
 *   shows the whole image again. While the whole image shows, one finger is the browser's, as anywhere else on the page: a
 *   swipe that leads back starts on it too.
 * - The mouse: a click does what a double tap does, and a drag and the wheel move the image. The wheel with Control or
 *   Command zooms, and so do two fingers on a trackpad.
 * - The keyboard: + and - zoom, 0 shows the whole image, and the arrows move it.
 *
 * The image is laid out as large as it shows, rather than scaled from another size, so it is sharp at every size.
 */
import { fitScale, type Point, type Size, type View } from "@/app/takeover/layout";

export type ImageZoomState = {
  /** How large it shows, in percent of its actual size: there a pixel of it is a pixel of the page. */
  percent: number;
  /** All of it shows. */
  whole: boolean;
  /** It gets no larger. */
  largest: boolean;
};

/**
 * Where someone is in an image that is zoomed in: its scale, and what is in the middle of the stage, in parts of the
 * image's width and height. It holds for a stage of another size, and for the image's next version.
 */
export type ImagePlace = Point & { scale: number };
/** Keeps that place beyond the image's element, for when the same file shows again. */
export type ImageMemory = { image?: ImagePlace | null };

export type ImageZoom = {
  /** A step in (1) or out (-1). */
  step(direction: 1 | -1): void;
  /** From all of the image to its actual size, and from any other size back to all of it. */
  toggle(): void;
  unbind(): void;
};

/** How many times its actual size an image can be; a tiny one can fill the stage. */
const LARGEST = 8;
/** A step leads at least this much further, so none is too small to see. */
const SMALLEST_STEP = 1.15;
/** Scales that differ by less are the same. */
const ABOUT = 1.001;
/** Fingers that leave the image this close to whole mean all of it. */
const NEARLY_WHOLE = 1.05;
/** What is pulled past its end follows this much. */
const PAST_END = 0.35;
const TRAVEL_MS = 200;
/** A tap moves and takes no more than this, and a second one this soon after it and this close by makes it a double tap. */
const TAP_PX = 10;
const TAP_MS = 300;
const DOUBLE_TAP_MS = 350;
const DOUBLE_TAP_PX = 40;
/** The moves of this long before a finger lifts tell how fast it was, and one that stood still this long was no flick. */
const FLICK_MS = 100;
const STILL_MS = 50;
/** What is left of a flick's speed after a millisecond. */
const SLOWING = 0.996;
/** A mouse moved this far with its button down drags, and its release is no click. */
const DRAG_PX = 4;
/** One move of the wheel zooms no further than this, in its own pixels: a mouse's comes in large ones, a trackpad's in small. */
const WHEEL_PX = 40;
const ARROW_PX = 60;
const ARROWS: Readonly<Record<string, Point>> = { ArrowLeft: { x: 1, y: 0 }, ArrowRight: { x: -1, y: 0 }, ArrowUp: { x: 0, y: 1 }, ArrowDown: { x: 0, y: -1 } };

/** The size a step leads to: 100%, 150%, 200%, 300%, 400% and so on, and their halves. */
function nextScale(scale: number, direction: 1 | -1): number {
  const power = 2 ** Math.floor(Math.log2(scale));
  return direction > 0
    ? power * [1.5, 2, 3].find((times) => power * times >= scale * SMALLEST_STEP)!
    : power * [1.5, 1, 0.75, 0.5].find((times) => power * times <= scale / SMALLEST_STEP)!;
}

/** The view at another scale. What is at `from` on the stage is at `to` then. */
const scaledTo = (view: View, scale: number, from: Point, to: Point = from): View => ({
  scale,
  x: to.x - ((from.x - view.x) * scale) / view.scale,
  y: to.y - ((from.y - view.y) * scale) / view.scale,
});

const distance = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
const same = (a: View, b: View) => Math.abs(a.scale - b.scale) < 1e-4 && distance(a, b) < 0.5;

/** One finger, or two: the point between them, and how far apart they are. */
type Hand = Point & { apart: number };
type Moment = Point & { at: number };
/** What Safari tells of two fingers on a trackpad. */
type TrackpadGesture = Event & { scale: number; clientX: number; clientY: number };

/**
 * Binds `image` to `stage`, and tells how it shows. Natively, since touches and the wheel must be kept from the browser.
 * The stage's padding stays free around the image; at the bottom it can be larger, for what lies over the stage there.
 */
export function bindImageZoom(stage: HTMLElement, image: HTMLImageElement, tell: (state: ImageZoomState) => void, memory: ImageMemory = {}): ImageZoom {
  let picture: Size = { width: 0, height: 0 };
  let room: Size = { width: 0, height: 0 };
  let margin = 0;
  let foot = 0;
  /** Where the image is, and where it is on its way to. */
  let view: View = { scale: 1, x: 0, y: 0 };
  let goal = view;
  let frame = 0;
  let gliding = false;
  let told = "";

  const loaded = () => picture.width > 0 && room.width > 0;
  const middle = (): Point => ({ x: room.width / 2, y: room.height / 2 });
  /** The scale at which the image fills the stage. */
  const filling = () => Math.max(0.001, fitScale({ width: room.width - 2 * margin, height: room.height - margin - foot }, picture));
  /** The scale at which all of it shows: a small image isn't made larger for that. */
  const smallest = () => Math.min(1, filling());
  const largest = () => Math.max(LARGEST, filling());
  const isWhole = ({ scale }: View) => scale <= smallest() * ABOUT;

  /** Where a view comes to rest: between the smallest and the largest scale, with the image in the middle of the stage if it
   * is smaller, and else no further than to its edges. `around` stays where it is as the scale changes. */
  const rest = (next: View, around: Point = middle(), nearly = ABOUT): View => {
    const whole = next.scale <= smallest() * nearly, scale = whole ? smallest() : Math.min(largest(), next.scale);
    const { x, y } = scale === next.scale ? next : scaledTo(next, scale, around);
    const within = (offset: number, length: number, space: number, end: number) => {
      const last = space - end - length;
      return whole || last >= margin ? Math.min((space - length) / 2, last) : Math.min(margin, Math.max(last, offset));
    };
    return { scale, x: within(x, picture.width * scale, room.width, margin), y: within(y, picture.height * scale, room.height, foot) };
  };
  const wholeView = () => rest({ scale: smallest(), x: 0, y: 0 });
  const placeOf = (at: View): ImagePlace | null =>
    isWhole(at) ? null : { scale: at.scale, x: (middle().x - at.x) / (picture.width * at.scale), y: (middle().y - at.y) / (picture.height * at.scale) };
  const viewOf = ({ scale, x, y }: ImagePlace): View => ({ scale, x: middle().x - x * picture.width * scale, y: middle().y - y * picture.height * scale });

  const draw = (next: View) => {
    view = next;
    // On whole pixels of the screen: an image between them is blurred.
    const pixel = (offset: number) => Math.round(offset * devicePixelRatio) / devicePixelRatio;
    image.style.width = `${picture.width * next.scale}px`;
    image.style.height = `${picture.height * next.scale}px`;
    image.style.transform = `translate(${pixel(next.x)}px, ${pixel(next.y)}px)`;
    image.style.visibility = "visible";
  };
  const report = () => {
    memory.image = placeOf(goal);
    const state = { percent: Math.round(goal.scale * 100), whole: isWhole(goal), largest: goal.scale * ABOUT >= largest() };
    const words = JSON.stringify(state);
    if (words !== told) tell(state);
    told = words;
  };
  const stop = () => {
    cancelAnimationFrame(frame);
    frame = 0;
    gliding = false;
    goal = view;
  };
  const put = (next: View) => {
    draw(next);
    goal = next;
    report();
  };
  const show = (next: View) => {
    stop();
    put(next);
  };
  /** Goes there in a moment. */
  const travel = (to: View) => {
    if (same(view, to) || matchMedia("(prefers-reduced-motion: reduce)").matches) return show(to);
    stop();
    goal = to;
    report();
    const from = view, began = performance.now();
    const tick = (now: number) => {
      const part = Math.min(1, Math.max(0, now - began) / TRAVEL_MS), come = 1 - (1 - part) ** 3;
      const between = (start: number, end: number) => start + (end - start) * come;
      draw(part < 1 ? { scale: between(from.scale, to.scale), x: between(from.x, to.x), y: between(from.y, to.y) } : to);
      frame = part < 1 ? requestAnimationFrame(tick) : 0;
    };
    frame = requestAnimationFrame(tick);
  };
  /** Goes on after a flick (in pixels a millisecond), slower and slower, up to the image's edge. */
  const glide = (speed: Point) => {
    let last = performance.now();
    gliding = true;
    const tick = (now: number) => {
      const passed = Math.min(50, Math.max(0, now - last)), wanted = { ...view, x: view.x + speed.x * passed, y: view.y + speed.y * passed }, next = rest(wanted);
      last = now;
      const slower = SLOWING ** passed;
      speed = { x: next.x === wanted.x ? speed.x * slower : 0, y: next.y === wanted.y ? speed.y * slower : 0 };
      put(next);
      frame = Math.hypot(speed.x, speed.y) > 0.02 ? requestAnimationFrame(tick) : 0;
      gliding = frame !== 0;
    };
    frame = requestAnimationFrame(tick);
  };
  /** Follows a finger or the mouse, past the image's edge only a little. */
  const follow = (x: number, y: number) => {
    const wanted = { ...view, x: view.x + x, y: view.y + y }, allowed = rest(wanted);
    show({ ...view, x: view.x + x * (allowed.x === wanted.x ? 1 : PAST_END), y: view.y + y * (allowed.y === wanted.y ? 1 : PAST_END) });
  };
  /** Closer to this place of the image, or all of it again. */
  const toggleAt = (at: Point) => {
    const all = smallest();
    // Its actual size, unless that is a long way off, or so near that little would happen.
    travel(isWhole(goal) ? rest(scaledTo(view, all > 0.7 ? all * 2 : Math.min(1, all * 3), at)) : wholeView());
  };
  const step = (direction: 1 | -1) => {
    if (loaded()) travel(rest(scaledTo(goal, nextScale(goal.scale, direction), middle())));
  };

  /** The image has loaded, or the stage has another size. What is in the middle stays there. */
  const measure = () => {
    const place = loaded() ? placeOf(goal) : memory.image;
    const { paddingLeft, paddingBottom } = getComputedStyle(stage);
    margin = parseFloat(paddingLeft) || 0;
    foot = parseFloat(paddingBottom) || 0;
    picture = { width: image.naturalWidth, height: image.naturalHeight };
    room = { width: stage.clientWidth, height: stage.clientHeight };
    if (loaded()) show(place ? rest(viewOf(place)) : wholeView());
  };

  const pointOf = ({ clientX, clientY }: { clientX: number; clientY: number }): Point => {
    const { left, top } = stage.getBoundingClientRect();
    return { x: clientX - left, y: clientY - top };
  };

  /** What is on the stage: a mouse, a pen or a finger. */
  let pointer = "";
  /** Where the mouse's button went down, and then where it was last. */
  let press: Point | null = null;
  let dragged = false;

  // Fingers.
  let hand: Hand | null = null;
  /** A finger that came down and hasn't moved, the tap before it, and when two were a double tap. */
  let tap: Moment | null = null;
  let tapBefore: Moment | null = null;
  let tappedTwice = -Infinity;
  /** Where the finger that moves the image was last. */
  let trail: Moment[] = [];
  const fingers = ({ touches }: TouchEvent) => [...touches].filter(({ target }) => target instanceof Node && stage.contains(target));
  const handOf = ([first, second]: Touch[]): Hand | null => {
    if (!first) return null;
    const a = pointOf(first);
    if (!second) return { ...a, apart: 0 };
    const b = pointOf(second);
    return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, apart: Math.max(1, distance(a, b)) };
  };
  const touchStart = (event: TouchEvent) => {
    // Some browsers tell of a pen in both ways: it is a finger then.
    pointer = "touch";
    press = null;
    if (!loaded()) return;
    const touches = fingers(event);
    // Two fingers would zoom the page.
    if (touches.length > 1 && event.cancelable) event.preventDefault();
    const caught = gliding;
    if (caught || touches.length > 1) stop();
    hand = handOf(touches);
    tap = hand && !hand.apart && !caught ? { x: hand.x, y: hand.y, at: event.timeStamp } : null;
    trail = [];
  };
  const touchMove = (event: TouchEvent) => {
    const before = hand, now = handOf(fingers(event));
    if (!before || !now) return;
    hand = now;
    if (tap && distance(now, tap) > TAP_PX) tap = null;
    if (!now.apart && isWhole(goal)) return;
    if (event.cancelable) event.preventDefault();
    if (now.apart && before.apart) {
      const scale = view.scale * (now.apart / before.apart), past = scale < smallest() || scale > largest();
      // What is between the fingers stays there.
      show(scaledTo(view, past ? view.scale * (now.apart / before.apart) ** PAST_END : scale, before, now));
    } else if (!tap && !frame) {
      follow(now.x - before.x, now.y - before.y);
      trail = [...trail.filter(({ at }) => event.timeStamp - at < FLICK_MS), { x: now.x, y: now.y, at: event.timeStamp }];
    }
  };
  const touchEnd = (event: TouchEvent) => {
    const before = hand;
    if (!before) return;
    hand = handOf(fingers(event));
    if (before.apart) {
      if (!hand?.apart) travel(rest(view, before, NEARLY_WHOLE));
      return;
    }
    if (hand) return;
    const tapped = tap, [start] = trail, end = trail.at(-1), cancelled = event.type === "touchcancel";
    tap = null;
    if (tapped) {
      const lifted = event.changedTouches[0];
      if (cancelled || event.timeStamp - tapped.at > TAP_MS || (lifted && distance(pointOf(lifted), tapped) > TAP_PX)) return;
      const twice = tapBefore && tapped.at - tapBefore.at < DOUBLE_TAP_MS && distance(tapped, tapBefore) < DOUBLE_TAP_PX;
      tapBefore = twice ? null : { ...tapped, at: event.timeStamp };
      if (!twice) return;
      tappedTwice = event.timeStamp;
      toggleAt(tapped);
      return;
    }
    if (isWhole(goal) || frame) return;
    const resting = rest(view), took = start && end ? end.at - start.at : 0;
    if (!cancelled && same(view, resting) && start && end && took > 0 && event.timeStamp - end.at < STILL_MS) glide({ x: (end.x - start.x) / took, y: (end.y - start.y) / took });
    else travel(resting);
  };

  /** Two very quick taps reach the page only as this in Safari; others as this too. */
  const doubleClick = (event: MouseEvent) => {
    if (pointer === "touch" && event.timeStamp - tappedTwice > 2 * DOUBLE_TAP_MS && loaded()) toggleAt(pointOf(event));
  };

  // The mouse, and a pen.
  const pointerDown = (event: PointerEvent) => {
    pointer = event.pointerType;
    dragged = false;
    if (pointer === "touch" || event.button !== 0 || !loaded()) return;
    press = { x: event.clientX, y: event.clientY };
    if (!isWhole(goal)) stage.setPointerCapture(event.pointerId);
  };
  const pointerMove = (event: PointerEvent) => {
    // Its button can have gone up beside the stage.
    if (!press || event.pointerType === "touch" || !(event.buttons & 1)) return;
    const now = { x: event.clientX, y: event.clientY };
    if (!dragged && distance(now, press) < DRAG_PX) return;
    dragged = true;
    // On the whole image it is the browser's, which takes the image along.
    if (isWhole(goal)) return;
    follow(now.x - press.x, now.y - press.y);
    press = now;
  };
  const pointerUp = (event: PointerEvent) => {
    if (!press || event.pointerType === "touch") return;
    press = null;
    if (dragged && !isWhole(goal)) travel(rest(view));
  };
  const click = (event: MouseEvent) => {
    // A finger taps twice for this, and the second click of a double click would undo the first.
    if (pointer === "touch" || dragged || event.detail > 1 || !loaded()) return;
    const at = pointOf(event), onImage = at.x >= view.x && at.y >= view.y && at.x <= view.x + picture.width * view.scale && at.y <= view.y + picture.height * view.scale;
    if (onImage) toggleAt(at);
  };
  const wheel = (event: WheelEvent) => {
    if (!loaded()) return;
    const unit = event.deltaMode === 0 ? 1 : event.deltaMode === 1 ? 16 : room.height;
    if (event.ctrlKey || event.metaKey) {
      event.preventDefault();
      const turned = Math.min(WHEEL_PX, Math.max(-WHEEL_PX, event.deltaY * unit)), at = pointOf(event);
      show(rest(scaledTo(view, view.scale * Math.exp(-turned / 100), at), at));
    } else if (!isWhole(goal)) {
      event.preventDefault();
      show(rest({ ...view, x: view.x - event.deltaX * unit, y: view.y - event.deltaY * unit }));
    }
  };
  /** Safari tells of a touch screen's fingers this way too. They are heard above, but the page would zoom with them. */
  let pinched = 1;
  const trackpad = (event: Event) => {
    event.preventDefault();
    if (hand || !loaded()) return;
    const gesture = event as TrackpadGesture, at = pointOf(gesture);
    if (gesture.type === "gesturechange") show(rest(scaledTo(view, (view.scale * gesture.scale) / pinched, at), at));
    pinched = gesture.scale;
  };

  const keyDown = (event: KeyboardEvent) => {
    if (!loaded() || event.altKey || event.ctrlKey || event.metaKey) return;
    const arrow = isWhole(goal) ? undefined : ARROWS[event.key];
    if (event.key === "+" || event.key === "=") step(1);
    else if (event.key === "-") step(-1);
    else if (event.key === "0") travel(wholeView());
    else if (arrow) show(rest({ ...goal, x: goal.x + arrow.x * ARROW_PX, y: goal.y + arrow.y * ARROW_PX }));
    else return;
    event.preventDefault();
  };

  const bound = new AbortController();
  const { signal } = bound;
  const kept = { signal, passive: false } as const;
  image.addEventListener("load", measure, { signal });
  stage.addEventListener("touchstart", touchStart, kept);
  stage.addEventListener("touchmove", touchMove, kept);
  stage.addEventListener("touchend", touchEnd, { signal });
  stage.addEventListener("touchcancel", touchEnd, { signal });
  stage.addEventListener("pointerdown", pointerDown, { signal });
  stage.addEventListener("pointermove", pointerMove, { signal });
  stage.addEventListener("pointerup", pointerUp, { signal });
  stage.addEventListener("pointercancel", pointerUp, { signal });
  stage.addEventListener("click", click, { signal });
  stage.addEventListener("dblclick", doubleClick, { signal });
  stage.addEventListener("wheel", wheel, kept);
  for (const name of ["gesturestart", "gesturechange", "gestureend"]) stage.addEventListener(name, trackpad, kept);
  // The buttons beside the stage keep the focus after a click: the keys work from there too.
  stage.parentElement?.addEventListener("keydown", keyDown, { signal });
  const sizes = new ResizeObserver(measure);
  sizes.observe(stage);
  measure();

  return {
    step,
    toggle() {
      if (loaded()) travel(isWhole(goal) ? rest(scaledTo(view, 1, middle())) : wholeView());
    },
    unbind() {
      bound.abort();
      sizes.disconnect();
      cancelAnimationFrame(frame);
    },
  };
}
