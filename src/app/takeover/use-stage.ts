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
import { fitScale, fittedView, zoomedView, type Point, type Size, type View } from "./layout";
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
  send(event: TakeoverHandInput): void;
  paste(text: string): void;
  takeHeld?(): number;
  watcherClicked?(): void;
  /** The person zoomed with two fingers. */
  zoomed?(): void;
};

export function useTakeoverStage(options: StageOptions) {
  const stageRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fieldRef = useRef<HTMLTextAreaElement>(null);
  const [picture, setPicture] = useState<Size | null>(null);
  const [stage, setStage] = useState<Size | null>(null);
  /** The stage without the phone's keyboard. */
  const [fullStage, setFullStage] = useState<Size | null>(null);
  const [zoom, setZoom] = useState<View | null>(null);
  /** The point of the picture last used, which a phone's keyboard keeps in sight. */
  const [focus, setFocus] = useState<Point | null>(null);
  const [typing, setTyping] = useState(false);
  const [touchCue, setTouchCue] = useState<TouchCue | null>(null);

  const view: View | null =
    picture && stage && fullStage ? (zoom ? zoomedView(zoom, stage, fullStage, picture, typing ? focus : null) : fittedView(stage, fullStage, picture, typing ? focus : null)) : null;
  // What the input handlers read without re-binding.
  const now = useRef({ options, hand: { view: { scale: 1, x: 0, y: 0 } } as HandState });
  now.current = {
    options,
    hand: { view: view ?? now.current.hand.view, picture, stage, fullStage, live: options.live, watches: options.watches === true, pointerMode: options.pointerMode, macHost: options.macHost },
  };

  // The stage's size; while the keyboard is open it shrinks, and `fullStage` keeps the size from before.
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
        setZoom(view);
      },
      cue: setTouchCue,
      used: setFocus,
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
      typing: setTyping,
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
  };
}
export type TakeoverStage = ReturnType<typeof useTakeoverStage>;
