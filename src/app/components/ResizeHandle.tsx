import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { cn } from "@/lib/utils";

/**
 * The draggable edge of a pane whose width or height the reader chooses: the
 * app's sidebar, the chat's side panel, the Git page's changed files
 * and the source beside or above a Markdown file's preview in the Code panel.
 * Drag it, or focus it and use the arrow keys, Home or End; double-click
 * restores the default size. Place it in a positioned pane: it covers the
 * pane's `edge`, half outside it.
 */
export function ResizeHandle({
  label,
  controls,
  edge,
  size,
  min,
  max,
  defaultSize,
  onSizeChange,
  disabled = false,
  keepFocus = false,
  className,
}: {
  /** What it resizes, as assistive technology announces it: "Resize sidebar". */
  label: string;
  /** The id of the pane it resizes. */
  controls?: string;
  /** The pane's edge it sits on: dragging it away from the pane enlarges the pane. A left or right edge sets the
   * pane's width, a top or bottom edge its height. */
  edge: "left" | "right" | "top" | "bottom";
  /** The pane's width or height and the sizes it may take, in CSS pixels. */
  size: number;
  min: number;
  max: number;
  defaultSize: number;
  /** A new size between `min` and `max`, while a drag goes on and after each key. */
  onSizeChange: (size: number) => void;
  /** Ends a drag and ignores input, for a pane that is hidden. */
  disabled?: boolean;
  /** A drag leaves the focus where it was (an editor beside the pane keeps its cursor and goes on taking the
   * keys); by default the handle takes it. The keyboard still reaches the handle with Tab. */
  keepFocus?: boolean;
  className?: string;
}) {
  const [resizing, setResizing] = useState(false);
  const drag = useRef<{
    pointerId: number;
    start: number;
    startSize: number;
    handle: HTMLDivElement;
    restoreStyles: () => void;
  } | null>(null);

  const stopResize = useCallback(() => {
    const active = drag.current;
    if (!active) return;
    drag.current = null;
    active.restoreStyles();
    if (active.handle.hasPointerCapture(active.pointerId)) active.handle.releasePointerCapture(active.pointerId);
    setResizing(false);
  }, []);

  useEffect(() => {
    window.addEventListener("blur", stopResize);
    return () => {
      window.removeEventListener("blur", stopResize);
      stopResize();
    };
  }, [stopResize]);
  useEffect(() => {
    if (disabled) stopResize();
  }, [disabled, stopResize]);

  const resize = (next: number) => onSizeChange(Math.round(Math.max(min, Math.min(max, Number.isFinite(next) ? next : defaultSize))));
  // A top or bottom edge is a horizontal line, which moves up and down.
  const horizontal = edge === "top" || edge === "bottom";
  // Dragging away from the pane enlarges it; so does an arrow key pointing away from it.
  const outward = edge === "right" || edge === "bottom" ? 1 : -1;

  return (
    <>
      {/* Pointer capture keeps a drag active outside the narrow hit area. */}
      <div
        role="separator"
        aria-label={label}
        aria-orientation={horizontal ? "horizontal" : "vertical"}
        aria-controls={controls}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={size}
        aria-valuetext={`${size} pixels`}
        aria-disabled={disabled || undefined}
        tabIndex={disabled ? -1 : 0}
        title="Drag to resize. Use arrow keys, Home or End; double-click to reset."
        className={cn(
          "absolute touch-none select-none outline-none after:absolute hover:after:bg-primary/50 focus-visible:after:bg-primary data-[resizing=true]:after:bg-primary",
          horizontal
            ? "inset-x-0 h-2 cursor-row-resize after:inset-x-0 after:top-1/2 after:h-0.5 after:-translate-y-1/2"
            : "inset-y-0 w-2 cursor-col-resize after:inset-y-0 after:left-1/2 after:w-0.5 after:-translate-x-1/2",
          { left: "left-0 -translate-x-1/2", right: "right-0 translate-x-1/2", top: "top-0 -translate-y-1/2", bottom: "bottom-0 translate-y-1/2" }[edge],
          className,
        )}
        data-resizing={resizing}
        onPointerDown={(event) => {
          if (disabled || event.button !== 0 || !event.isPrimary || drag.current) return;
          // No text selection, and (in Chromium) no focus change: the handle takes the focus itself, unless
          // `keepFocus` leaves it where it was.
          event.preventDefault();
          const handle = event.currentTarget;
          if (!keepFocus) handle.focus();
          handle.setPointerCapture(event.pointerId);
          const { cursor, userSelect } = document.body.style;
          drag.current = {
            pointerId: event.pointerId,
            start: horizontal ? event.clientY : event.clientX,
            startSize: size,
            handle,
            restoreStyles: () => {
              document.body.style.cursor = cursor;
              document.body.style.userSelect = userSelect;
            },
          };
          document.body.style.cursor = horizontal ? "row-resize" : "col-resize";
          document.body.style.userSelect = "none";
          setResizing(true);
        }}
        onPointerMove={(event) => {
          const active = drag.current;
          if (active?.pointerId === event.pointerId) resize(active.startSize + ((horizontal ? event.clientY : event.clientX) - active.start) * outward);
        }}
        onPointerUp={(event) => {
          if (drag.current?.pointerId === event.pointerId) stopResize();
        }}
        onPointerCancel={(event) => {
          if (drag.current?.pointerId === event.pointerId) stopResize();
        }}
        onLostPointerCapture={stopResize}
        onDoubleClick={() => {
          if (!disabled) resize(defaultSize);
        }}
        onKeyDown={(event) => {
          if (disabled) return;
          const step = event.shiftKey ? 32 : 8;
          // The arrows the handle moves along: left and right, or up and down for a top or bottom edge.
          const [back, forth] = horizontal ? ["ArrowUp", "ArrowDown"] : ["ArrowLeft", "ArrowRight"];
          let next: number;
          switch (event.key) {
            case back: next = size - step * outward; break;
            case forth: next = size + step * outward; break;
            case "Home": next = min; break;
            case "End": next = max; break;
            default: return;
          }
          event.preventDefault();
          resize(next);
        }}
      />
      {/* Keep embedded editors/iframes from intercepting the resize cursor. In
          the body: a pane with paint containment would confine a fixed overlay. */}
      {resizing
        ? createPortal(<div className={cn("fixed inset-0 z-50 touch-none select-none", horizontal ? "cursor-row-resize" : "cursor-col-resize")} aria-hidden="true" />, document.body)
        : null}
    </>
  );
}
