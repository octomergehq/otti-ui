/**
 * The stage of a live picture: its canvas, its size on the page, the zoom, and
 * the hands and the keyboard on it. Both takeover pages use it, that of a
 * browser's tab and that of a computer's screen.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import type { TakeoverHandInput } from "@ricsam/r5d-api/takeover-protocol";
import { coarsePointer } from "./device";
import { bindHand, type HandState, type TouchCue } from "./hand";
import { bindKeyboard, type TypingField } from "./keyboard";
import { areaKey, contains, fitScale, fittedView, zoomedView, type Area, type Focus, type Point, type Size, type View } from "./layout";
import type { TakeoverPicture } from "./takeover-connection";

export type StageOptions = {
  /** Input reaches the source now. */
  live: boolean;
  /** The page only watches: clicks and keys go nowhere. */
  watches?: boolean;
  /** Whether the source is a Mac, whose shortcuts are Command's. */
  macHost: boolean;
  /** Whether a person copies and pastes within the source (keyboard.ts). */
  ownClipboard?: boolean;
  /** One finger moves the pointer instead of scrolling. */
  pointerMode: boolean;
  /** Where the window is that takes the typing, when the source tells it: a phone's keyboard keeps it in sight. */
  typesInto?: Area | null;
  send(event: TakeoverHandInput): void;
  paste(text: string): void;
  takeHeld?(): number;
  watcherClicked?(): void;
  /** The person zoomed with two fingers. */
  zoomed?(): void;
};

/** The source tells within this time which window a click brought to the front. */
const COMES_UP_MS = 3_000;

/** The stage as it will be once the phone's keyboard closes: `before`, its size from before the keyboard, until the phone
 * is turned. Then it is all the window has below the page's header (`header`), since keyboards lie over the window. A few
 * make the window smaller instead, by far more than a browser's own bars do: there the phone's old width comes close. */
function withoutKeyboard(visible: Size, before: Size | null, header: number): Size {
  if (!before || before.width === visible.width) return before ?? visible;
  const below = window.innerHeight - header,
    turned = before.width - header;
  return { width: visible.width, height: below < (turned * 2) / 3 ? turned : below };
}

export function useTakeoverStage(options: StageOptions) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [picture, setPicture] = useState<Size | null>(null);
  const [stage, setStage] = useState<Size | null>(null);
  /** The stage without the phone's keyboard. */
  const [fullStage, setFullStage] = useState<Size | null>(null);
  const [zoom, setZoom] = useState<View | null>(null);
  /** The point of the picture last used, and when. */
  const [used, setUsed] = useState<(Point & { time: number }) | null>(null);
  const [typing, setTyping] = useState(false);
  /** While they type, the person moved the picture with two fingers: they look at something else than that window. */
  const [away, setAway] = useState(false);
  const [touchCue, setTouchCue] = useState<TouchCue | null>(null);

  const { typesInto } = options;
  const cameUp = useRef({ window: "", time: 0 });
  if (cameUp.current.window !== areaKey(typesInto)) cameUp.current = { window: areaKey(typesInto), time: performance.now() };
  /** What a phone's keyboard keeps in sight: the point last used and, where it is known, the window that takes the typing.
   * A window that came up since may lie elsewhere, or over that point: then its top left counts, where text begins. */
  const focus: Focus | null = !typesInto
    ? used
    : used && contains(typesInto, used) && used.time > cameUp.current.time - COMES_UP_MS
      ? { ...used, ...(away ? {} : { area: typesInto }) }
      : away
        ? null
        : { x: typesInto.x, y: typesInto.y, area: typesInto };
  useEffect(() => setAway(false), [areaKey(typesInto)]);

  const view: View | null =
    picture && stage && fullStage ? (zoom ? zoomedView(zoom, stage, fullStage, picture, typing ? focus : null) : fittedView(stage, fullStage, picture, typing ? focus : null)) : null;
  // What the input handlers read without re-binding.
  const now = useRef({ options, hand: { view: { scale: 1, x: 0, y: 0 } } as HandState });
  now.current = {
    options,
    hand: { view: view ?? now.current.hand.view, picture, stage, fullStage, live: options.live, watches: options.watches === true, pointerMode: options.pointerMode, macHost: options.macHost },
  };

  // The stage's size; while a phone's keyboard is open it shrinks, and `fullStage` is what it has without the keyboard.
  const measured = useRef<Size | null>(null);
  useLayoutEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      const next = { width: Math.max(1, Math.round(rect.width)), height: Math.max(1, Math.round(rect.height)) };
      setStage((current) => (current && current.width === next.width && current.height === next.height ? current : next));
      const keyboard = document.activeElement === fieldRef.current && coarsePointer();
      if (!keyboard) measured.current = next;
      const full = keyboard ? withoutKeyboard(next, measured.current, element.offsetTop) : next;
      setFullStage((current) => (current && current.width === full.width && Math.abs(current.height - full.height) < 2 ? current : full));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  const draw = useCallback(({ bitmap, width, height }: TakeoverPicture) => {
    const canvas = canvasRef.current;
    if (!canvas) return bitmap.close();
    if (canvas.width !== bitmap.width) canvas.width = bitmap.width;
    if (canvas.height !== bitmap.height) canvas.height = bitmap.height;
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
    bitmap.close();
    setPicture((current) => (current && current.width === width && current.height === height ? current : { width, height }));
  }, []);

  const typingField = useRef<TypingField | null>(null);
  const resetTyping = useCallback(() => typingField.current?.reset(), []);
  const send = useCallback((event: TakeoverHandInput) => now.current.options.send(event), []);

  useEffect(() => {
    const element = stageRef.current;
    if (!element) return;
    return bindHand(element, {
      state: () => now.current.hand,
      send,
      zoom(view) {
        now.current.options.zoomed?.();
        setAway(true);
        setZoom(view);
      },
      cue: setTouchCue,
      used: (point) => setUsed({ ...point, time: performance.now() }),
      takeHeld: () => now.current.options.takeHeld?.() ?? 0,
      typingMoved: resetTyping,
      focusTyping: () => fieldRef.current?.focus({ preventScroll: true }),
      watcherClicked: () => now.current.options.watcherClicked?.(),
    });
  }, [send, resetTyping]);

  useEffect(() => {
    const field = fieldRef.current;
    if (!field) return;
    const bound = bindKeyboard(field, {
      send,
      paste: (text) => now.current.options.paste(text),
      macHost: () => now.current.options.macHost,
      ownClipboard: () => now.current.options.ownClipboard === true,
      takeHeld: () => now.current.options.takeHeld?.() ?? 0,
      typing(focused) {
        setTyping(focused);
        setAway(false);
      },
    });
    typingField.current = bound;
    return () => {
      bound.unbind();
      typingField.current = null;
    };
  }, [send]);

  // Pointer mode off: one finger scrolls again, and no pointer is drawn.
  const { pointerMode } = options;
  useEffect(() => {
    if (!pointerMode) setTouchCue((cue) => (cue?.kind === "pointer" ? null : cue));
  }, [pointerMode]);

  /** Opens a phone's keyboard, or closes it. */
  const toggleKeyboard = () => {
    const field = fieldRef.current;
    if (!field) return;
    if (document.activeElement === field) field.blur();
    else {
      resetTyping();
      field.focus({ preventScroll: true });
    }
  };
  /** Typing goes on into the picture: the field gets the focus back, but opens no phone's keyboard. */
  const resumeTyping = useCallback(() => {
    if (!coarsePointer()) fieldRef.current?.focus({ preventScroll: true });
  }, []);
  /** Another window is in the picture: the zoom, the place, the pointer and the phone's keyboard were for the last one. */
  const startOver = useCallback(() => {
    setZoom(null);
    setUsed(null);
    setTouchCue(null);
    resetTyping();
    if (coarsePointer()) fieldRef.current?.blur();
  }, [resetTyping]);

  return {
    stageRef,
    canvasRef,
    fieldRef,
    picture,
    stage,
    fullStage,
    view,
    zoom,
    setZoom,
    /** The scale of the whole picture on the stage. */
    fit: fullStage && picture ? fitScale(fullStage, picture) : null,
    focus,
    typing,
    touchCue,
    draw,
    toggleKeyboard,
    resumeTyping,
    startOver,
  };
}
export type TakeoverStage = ReturnType<typeof useTakeoverStage>;
