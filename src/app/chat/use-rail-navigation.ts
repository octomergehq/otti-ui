import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { Virtualizer } from "@tanstack/react-virtual";
import { markInGap, type RailMarks } from "./chat-rail";
import { depthInGap } from "./use-chat-history-virtualizer";
import { transcriptTopInset, type TranscriptJump } from "./use-transcript-jump";

/**
 * Navigate the rail's ordered marks, by their numbers, not stale pixel offsets
 * after a jump. A mark in a section that isn't loaded loads the section first
 * (`onLoadSection`, by a depth of the path): where the mark is in it is a
 * guess, until a section that loads has it.
 */
export function useRailNavigation(
  marks: RailMarks,
  virtualizer: Virtualizer<Window, Element>,
  container: RefObject<HTMLDivElement | null>,
  setJump: (jump: TranscriptJump) => void,
  onNavigate?: () => void,
  onLoadSection?: (depth: number) => void,
) {
  const cursor = useRef<number | null>(null);
  /** The mark to go to once its section is there. */
  const wanted = useRef<number | null>(null);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const sequence = useRef(0);
  const loadMark = useCallback((at: number) => {
    const gap = marks.gaps.find((gap) => gap.at <= at && at < gap.at + gap.count);
    if (gap) onLoadSection?.(depthInGap(gap.from, gap.to, (at - gap.at + 0.5) / gap.count));
  }, [marks, onLoadSection]);
  const jumpToMark = useCallback((at: number) => {
    const mark = marks.loaded.find((mark) => mark.at === at);
    cursor.current = at;
    wanted.current = mark ? null : at;
    if (!mark) return loadMark(at);
    setSelectedKey(mark.key);
    onNavigate?.();
    setJump({ key: mark.key, navigation: ++sequence.current, pulse: true });
  }, [loadMark, marks, onNavigate, setJump]);
  useEffect(() => {
    if (wanted.current !== null) jumpToMark(wanted.current);
  }, [jumpToMark]);

  useEffect(() => {
    const reset = () => {
      cursor.current = null;
      wanted.current = null;
      setSelectedKey(null);
    };
    /** The marks of the rows, and of the sections that aren't loaded, that end above the line `top` or start below it. */
    const nextTo = (top: number, up: boolean) => {
      const numbers = marks.loaded.flatMap((mark) => {
        const start = virtualizer.measurementsCache[mark.index]?.start;
        return start !== undefined && (up ? start < top - 8 : start > top + 8) ? [mark.at] : [];
      });
      for (const gap of marks.gaps) {
        const row = virtualizer.measurementsCache[gap.index];
        if (!row || (up ? row.start >= top - 8 : row.end <= top + 8)) continue;
        if (up) numbers.push(markInGap(gap, row, top));
        else numbers.push(row.start > top ? gap.at : Math.min(gap.at + gap.count - 1, markInGap(gap, row, top) + 1));
      }
      return numbers.length ? (up ? Math.max(...numbers) : Math.min(...numbers)) : -1;
    };
    const onKey = (event: KeyboardEvent) => {
      const arrow = event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey && (event.key === "ArrowUp" || event.key === "ArrowDown");
      if (!arrow) {
        // Modifier releases/presses between repeated shortcuts are not navigation.
        if (["ArrowUp", "ArrowDown", "PageUp", "PageDown", "Home", "End", " "].includes(event.key)) reset();
        return;
      }
      // The questions' dialog stays in the page while it is closed (questions-dialog.tsx).
      if (event.defaultPrevented || event.isComposing || document.querySelector('[role="dialog"]:not([hidden] *), [role="menu"]:not([hidden] *)')) return;
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable]:not([contenteditable='false'])")) return;
      if (!marks.count) return;
      event.preventDefault();
      const up = event.key === "ArrowUp";
      const next = cursor.current !== null ? cursor.current + (up ? -1 : 1) : nextTo(window.scrollY + transcriptTopInset(container.current), up);
      if (next >= 0 && next < marks.count) jumpToMark(next);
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
  return { jumpToMark, loadMark, selectedKey };
}
