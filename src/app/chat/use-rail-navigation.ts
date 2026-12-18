import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";
import type { RailMark } from "./chat-rail";
import { transcriptTopInset, type TranscriptJump } from "./use-transcript-jump";

/** Navigate the rail's ordered marks, not stale pixel offsets after a jump. */
export function useRailNavigation(
  marks: RailMark[],
  virtualizer: Virtualizer<Window, Element>,
  container: RefObject<HTMLDivElement | null>,
  setJump: (jump: TranscriptJump) => void,
  onNavigate?: () => void,
) {
  const cursor = useRef<string | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const sequence = useRef(0);
  const jumpToMark = useCallback((mark: RailMark) => {
    cursor.current = mark.key;
    setSelectedKey(mark.key);
    onNavigate?.();
    setJump({ key: mark.key, navigation: ++sequence.current, pulse: true });
  }, [onNavigate, setJump]);

  useEffect(() => {
    const reset = () => {
      cursor.current = null;
      setSelectedKey(null);
    };
    const onKey = (event: KeyboardEvent) => {
      const arrow = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown");
      if (!arrow) {
        // Modifier releases/presses between repeated shortcuts are not navigation.
        if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) reset();
        return;
      }
      if (event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"], [role="menu"]')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (!marks.length) return;
      event.preventDefault();
      const current = marks.findIndex((mark) => mark.key === cursor.current);
      const up = event.key === "ArrowUp";
      const viewTop = window.scrollY + transcriptTopInset(container.current);
      const index = current >= 0
        ? current + (up ? -1 : 1)
        : up
          ? marks.findLastIndex((mark) => (virtualizer.measurementsCache[mark.index]?.start ?? Infinity) < viewTop - 8)
          : marks.findIndex((mark) => (virtualizer.measurementsCache[mark.index]?.start ?? -Infinity) > viewTop + 8);
      const next = marks[index];
      if (next) jumpToMark(next);
    };
    // Only reader input resets the cursor. Programmatic scroll and measurement
    // corrections must not select the same mark again on the next keypress.
    window.addEventListener("wheel", reset, { passive: true });
    window.addEventListener("touchstart", reset, { passive: true });
    window.addEventListener("pointerdown", reset, { passive: true });
    window.addEventListener("keydown", onKey);
    return () => {
      window.removeEventListener("wheel", reset);
      window.removeEventListener("touchstart", reset);
      window.removeEventListener("pointerdown", reset);
      window.removeEventListener("keydown", onKey);
    };
  }, [container, jumpToMark, marks, virtualizer]);
  return { jumpToMark, selectedKey };
}
