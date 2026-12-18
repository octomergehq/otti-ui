import { useId, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { ResizeHandle } from "@/app/components/ResizeHandle";
import { setStoredSize, useStoredSize } from "@/app/components/stored-size";
import { cn } from "@/lib/utils";

/** Where Split puts a Markdown file's preview: beside the source, or under it in a narrow viewer. */
export type MarkdownSplitLayout = "beside" | "under";

/** The least each pane keeps of Split's room: its width beside the other, its height under it. */
const MIN_PANE: Record<MarkdownSplitLayout, number> = { beside: 160, under: 120 };
/** The source's share of the room until the reader drags the divider, and again after a double-click. */
const EVEN_SHARE = 0.5;
/** The source's share, kept in this browser for each layout (stored-size.ts): every open file follows the last choice. */
const shareKey = (layout: MarkdownSplitLayout) => `r5d:code-markdown-split:${layout}`;

/**
 * A text file's body: its editor, and a Markdown file's live preview beside or under
 * it. In Split the reader drags the divider between them (the app's ResizeHandle, on the source's edge) or moves it
 * with the keyboard, and the focus stays in the editor. The panes come in as elements, so that a drag renders this
 * alone, neither Monaco nor the preview, and the editor keeps its place whichever view shows: it never remounts.
 */
export function MarkdownSplit({
  layout,
  editorHidden,
  editor,
  preview,
}: {
  /** Split's layout, or null while a pane shows alone. */
  layout: MarkdownSplitLayout | null;
  /** Preview alone: the editor stays mounted, hidden. */
  editorHidden: boolean;
  /** What the editor's pane holds. */
  editor: ReactNode;
  /** The preview's pane, which takes the rest of the room (`flex-1`), while it shows. */
  preview: ReactNode;
}) {
  const paneId = useId();
  const rootRef = useRef<HTMLDivElement>(null);
  /** Split's room along its layout: the body's width beside, its height under (0 until it is measured). */
  const [room, setRoom] = useState(0);
  useLayoutEffect(() => {
    const element = rootRef.current;
    if (!element || !layout) return;
    const measure = () => {
      const rect = element.getBoundingClientRect();
      setRoom(layout === "beside" ? rect.width : rect.height);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [layout]);
  const stored = useStoredSize(shareKey(layout ?? "beside"));
  const share = stored !== null && stored > 0 && stored < 1 ? stored : EVEN_SHARE;
  const min = layout ? MIN_PANE[layout] : 0;
  const max = Math.max(min, room - min);
  const size = Math.round(Math.max(min, Math.min(max, share * room)));

  return (
    <div ref={rootRef} className={cn("relative flex min-h-0 min-w-0 flex-1", layout === "under" ? "flex-col" : "flex-row")}>
      <div
        id={paneId}
        className={cn(
          "relative min-h-0 min-w-0",
          !layout && "flex-1",
          layout === "beside" && "border-r border-border",
          layout === "under" && "border-b border-border",
          editorHidden && "hidden",
        )}
        // The same bounds in CSS, so that the panes have their sizes before the room is measured and follow it at once.
        style={layout ? { flex: `0 1 clamp(${min}px, ${share * 100}%, calc(100% - ${min}px))` } : undefined}
      >
        {editor}
        {layout && room > 0 ? (
          // Above the editor's scrollbar (z-index 11), under the files' drawer and its backdrop.
          <ResizeHandle
            label="Resize the source and the preview"
            controls={paneId}
            edge={layout === "beside" ? "right" : "bottom"}
            size={size}
            min={min}
            max={max}
            defaultSize={EVEN_SHARE * room}
            onSizeChange={(next) => setStoredSize(shareKey(layout), Math.round((next / room) * 10_000) / 10_000)}
            keepFocus
            className="z-20"
          />
        ) : null}
      </div>
      {preview}
    </div>
  );
}
