/**
 * Holding an element for a moment: a pointer or a finger on it, or Enter or Space while it has the focus. Inside
 * the desktop app, holding the logo of the sign-in shows the app's server picker: a new install uses the default
 * server, and another one is a deliberate choice.
 */
import { useEffect, useRef, useState, type HTMLAttributes, type KeyboardEvent, type PointerEvent } from "react";

/** How long the element is held. */
export const HOLD_MS = 1_500;

/** Props for the held element, and whether it is held right now (for a hint of what is coming). */
export function useHold(onHold: () => void): { holding: boolean; props: HTMLAttributes<HTMLElement> } {
  const [holding, setHolding] = useState(false);
  const timer = useRef<number | null>(null);
  const latest = useRef(onHold);
  latest.current = onHold;

  const cancel = () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
    timer.current = null;
    setHolding(false);
  };
  const start = () => {
    if (timer.current !== null) return;
    setHolding(true);
    timer.current = window.setTimeout(() => {
      timer.current = null;
      setHolding(false);
      latest.current();
    }, HOLD_MS);
  };
  useEffect(() => () => {
    if (timer.current !== null) window.clearTimeout(timer.current);
  }, []);

  return {
    holding,
    props: {
      onPointerDown: (event: PointerEvent<HTMLElement>) => {
        if (event.button === 0) start();
      },
      onPointerUp: cancel,
      onPointerCancel: cancel,
      onPointerLeave: cancel,
      onBlur: cancel,
      onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key !== "Enter" && event.key !== " ") return;
        event.preventDefault();
        if (!event.repeat) start();
      },
      onKeyUp: (event: KeyboardEvent<HTMLElement>) => {
        if (event.key === "Enter" || event.key === " ") cancel();
      },
      // A long touch would open the context menu instead.
      onContextMenu: (event) => event.preventDefault(),
    },
  };
}
