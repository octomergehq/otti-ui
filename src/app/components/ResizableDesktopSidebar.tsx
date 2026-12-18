import { useId, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ResizeHandle } from "./ResizeHandle";
import { DEFAULT_SIDEBAR_WIDTH, MIN_SIDEBAR_WIDTH } from "./sidebar-width";

export interface SidebarWidthProps {
  width: number;
  maxWidth: number;
  onWidthChange: (width: number) => void;
}

export function ResizableDesktopSidebar({ width, maxWidth, onWidthChange, hidden = false, children }: SidebarWidthProps & { hidden?: boolean; children: ReactNode }) {
  const contentId = useId();
  // The column is fixed to the window; the page's row keeps its room. Sticky in that row, it went wherever the
  // row ended: while a chat scrolled to its end over transcript rows not measured yet, which reached past the row for
  // a moment, it was carried up off the screen (recorded in production: 1,083 px, for 136 ms), and the sidebar went
  // blank.
  return (
    <div data-sidebar-desktop hidden={hidden} className={cn("shrink-0", hidden ? "hidden" : "block")} style={{ width }}>
      <div className="fixed inset-y-0 left-0 z-40" style={{ width }}>
        <div id={contentId} className="h-full min-w-0">{children}</div>
        {/* A collapsed column stays mounted but hidden: that ends a drag, as do blur and unmount. */}
        <ResizeHandle
          label="Resize sidebar"
          controls={contentId}
          edge="right"
          size={width}
          min={MIN_SIDEBAR_WIDTH}
          max={maxWidth}
          defaultSize={DEFAULT_SIDEBAR_WIDTH}
          onSizeChange={onWidthChange}
          disabled={hidden}
          className="z-40"
        />
      </div>
    </div>
  );
}
