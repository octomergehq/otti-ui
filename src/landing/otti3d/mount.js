// The page's half of the close's live Otti. It hands a canvas to the worker that draws Otti (worker.js) and from then
// on only tells it things: the canvas's size, where the pointer is, a hover or a tap, any other input, and whether to
// draw at all. Nothing is drawn or animated here, and nothing here asks the page for a frame or measures it while the
// pointer moves: the page must not render for Otti's sake. page.ts loads this module once the close is near the
// viewport; the slot's poster stays until the worker's first frame, and comes back if the worker or its WebGL context
// fails.

/** The canvas's pixels for each CSS pixel, at most. */
const MAX_PIXEL_RATIO = 2;
/** How far from Otti, in slot widths, the pointer has turned it all the way. */
const GAZE_REACH = 2.5;
/** The pointer's place is passed on this often at most (milliseconds), however often it reports. */
const GAZE_EVERY = 16;
/** The crossfade from the poster to the canvas, as styles.css has it. */
const FADE = 300;
/** Input that only keeps Otti awake is passed on this often at most. */
const INPUT_EVERY = 1000;

/**
 * Brings the slot's Otti to life: `<div data-otti3d data-otti3d-worker="…">` with the poster inside. The slot's
 * `data-otti3d` then says what Otti is doing ("ready", "running", "paused", "asleep", "stopped"), or "poster" once
 * it has fallen back to the poster for good; `is-live` shows the canvas in the poster's place.
 */
export function mount(slot) {
  const canvas = document.createElement("canvas");
  if (!canvas.transferControlToOffscreen) return;
  const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)");
  const worker = new Worker(slot.dataset.otti3dWorker, { type: "module" });
  /** Everything this listens to, until it falls back to the poster. */
  const mounted = new AbortController();
  /** What it listens to on the window only while Otti is drawn. */
  let drawing = null;
  let onScreen = false;
  let shown = false;
  let sent = "";
  /** The slot's middle on the page and the pointer's reach from it: measured when the layout has just changed (the
   * observers below), where measuring costs nothing, and not while the pointer moves, where it would force a layout. */
  let middle = [0, 0];
  let reach = 1;
  const measure = () => {
    const box = slot.getBoundingClientRect();
    middle = [box.left + scrollX + box.width / 2, box.top + scrollY + box.height / 2];
    reach = box.width * GAZE_REACH;
  };

  const size = () => {
    const ratio = Math.min(devicePixelRatio || 1, MAX_PIXEL_RATIO);
    return [Math.max(1, Math.round(slot.clientWidth * ratio)), Math.max(1, Math.round(slot.clientHeight * ratio))];
  };
  const resized = new ResizeObserver(() => {
    measure();
    const next = size();
    if (next.join() === sent) return;
    sent = next.join();
    worker.postMessage({ size: next });
  });
  const seen = new IntersectionObserver((entries) => {
    onScreen = entries[entries.length - 1].isIntersecting;
    if (onScreen) measure();
    update();
  });

  /** Otti is drawn while it has faded in, is on screen in a visible tab, and motion is welcome. */
  function update() {
    if (mounted.signal.aborted) return;
    const run = shown && onScreen && !document.hidden && !reduceMotion.matches;
    if (run === Boolean(drawing)) return;
    if (run) watch();
    else {
      drawing.abort();
      drawing = null;
    }
    worker.postMessage({ run });
  }

  /** The reader's input, while Otti is drawn: the pointer, which Otti follows, and anything else, which keeps it awake. */
  function watch() {
    drawing = new AbortController();
    const options = { passive: true, signal: drawing.signal };
    let x = 0;
    let y = 0;
    let waiting = 0;
    let inputAt = 0;
    const gaze = () => {
      waiting = 0;
      worker.postMessage({ gaze: [(x - middle[0]) / reach, (y - middle[1]) / reach] });
    };
    addEventListener(
      "pointermove",
      (event) => {
        // A finger has no hover: Otti looks ahead.
        if (event.pointerType === "touch") return;
        x = event.pageX;
        y = event.pageY;
        // A timer, not an animation frame, which would have the page render.
        waiting ||= setTimeout(gaze, GAZE_EVERY);
      },
      options,
    );
    document.documentElement.addEventListener("pointerleave", () => worker.postMessage({ gaze: [0, 0] }), options);
    const input = () => {
      const now = performance.now();
      if (now - inputAt < INPUT_EVERY) return;
      inputAt = now;
      worker.postMessage({ input: true });
    };
    for (const type of ["scroll", "keydown", "pointerdown"]) addEventListener(type, input, options);
  }

  function fallBack() {
    mounted.abort();
    drawing?.abort();
    drawing = null;
    resized.disconnect();
    seen.disconnect();
    worker.terminate();
    slot.classList.remove("is-live");
    canvas.remove();
    slot.dataset.otti3d = "poster";
  }

  worker.addEventListener("message", ({ data: { state } }) => {
    if (state === "failed" || state === "lost") return fallBack();
    slot.dataset.otti3d = state;
    if (state !== "ready") return;
    // The first frame is the poster's: the canvas takes the poster's place in a crossfade, then Otti moves.
    slot.classList.add("is-live");
    setTimeout(() => {
      shown = true;
      update();
    }, FADE);
    seen.observe(slot);
    document.addEventListener("visibilitychange", update, { signal: mounted.signal });
    reduceMotion.addEventListener("change", update, { signal: mounted.signal });
    // A hover or a tap: Otti hops.
    for (const type of ["pointerenter", "pointerdown"]) slot.addEventListener(type, () => worker.postMessage({ hop: true }), { passive: true, signal: mounted.signal });
  });
  worker.addEventListener("error", fallBack);
  worker.addEventListener("messageerror", fallBack);

  slot.append(canvas);
  const offscreen = canvas.transferControlToOffscreen();
  const first = size();
  sent = first.join();
  worker.postMessage({ canvas: offscreen, size: first }, [offscreen]);
  // The device-pixel box reports a change of zoom or screen as well, where the browser has it. The body's size tells
  // of a layout that may have moved the slot.
  try {
    resized.observe(slot, { box: "device-pixel-content-box" });
  } catch {
    resized.observe(slot);
  }
  resized.observe(document.body);
}
