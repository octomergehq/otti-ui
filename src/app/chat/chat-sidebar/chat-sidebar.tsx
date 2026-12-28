/**
 * The chat's sidebar on a large desktop: full height beside the app's header at the window's right edge, like the
 * app's sidebar on the left. The 44 px strip of tabs is at the window's edge, with its fold button in a 48 px cell in
 * line with the header; the open tab's panel is to its left, one width for every tab, dragged from its left edge.
 * Folded, only the strip shows.
 *
 * The page renders it (`ProjectSessionPage`, `WorkspaceSessionPage`) and gives it the branch's views, today's
 * `BranchViewPanel`, which stay outside the chat as they were beside it. The chat (`Chat`) renders the rest into the
 * places this leaves it: the strip's tabs with their badges (`ChatSidebarStrip`) and the conversation's tabs and a
 * command's (`ChatSidebarTabs`), which need what only the chat knows. The chat's file viewer renders a file into the
 * File tab's body (`filePanel`), as it did into the side panel.
 */
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { PanelRightClose, PanelRightOpen } from "lucide-react";
import { ResizeHandle } from "@/app/components/ResizeHandle";
import { setStoredSize, useStoredSize } from "@/app/components/stored-size";
import { CHAT_SIDEBAR_STRIP_WIDTH, MIN_CHAT_WIDTH, MIN_PANEL_WIDTH, isBranchPanelView, useChatSidePanel, type BranchPanelView } from "../chat-side-panel";
import { foldSidebarShortcut } from "./shortcuts";
import type { ChatSidebarTab } from "./types";

export const CHAT_SIDEBAR_PANEL_ID = "chat-sidebar-panel";

/** A tab's button in the strip, which names the panel while its tab shows. */
export function chatSidebarTabId(tab: ChatSidebarTab): string {
  return `chat-sidebar-tab-${tab}`;
}

/** The panel's share of the page beside the app's sidebar until the reader drags it: 653 px of a 1632 px page. */
const DEFAULT_SHARE = 0.4;
const SHARE_KEY = "r5d:chat-sidebar-share";
const WIDTH_PROPERTY = "--chat-sidebar-width";

const clampShare = (share: number) => (Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : DEFAULT_SHARE);

/** The page beside the app's sidebar, measured: the panel is a share of it. Measured here, not in the side panel's
 * state, so that a window resized or an edge dragged renders the sidebar, not every reader of that state. */
function usePageWidth(page: HTMLElement | null): number {
  const [width, setWidth] = useState(() => page?.getBoundingClientRect().width ?? 0);
  useLayoutEffect(() => {
    if (!page) return;
    setWidth(page.getBoundingClientRect().width);
    const observer = new ResizeObserver(() => setWidth(page.getBoundingClientRect().width));
    observer.observe(page);
    return () => observer.disconnect();
  }, [page]);
  return width;
}

/** The chat sidebars on the page: one, or both for the moment in which one chat gives way to the next. */
let published = 0;

/**
 * What the page keeps free for the sidebar, and where the app's header ends (index.css): before the browser paints, so
 * the chat never shows under it. Every element inherits it from the root, so writing it restyles the whole app and lays
 * the page out again: it is written only when it changes, and goes with the last sidebar, not as one chat gives way to
 * the next.
 */
function usePublishedWidth(width: number) {
  useLayoutEffect(() => {
    if (!width) return;
    const { style } = document.documentElement;
    const value = `${width}px`;
    published += 1;
    if (style.getPropertyValue(WIDTH_PROPERTY) !== value) style.setProperty(WIDTH_PROPERTY, value);
    return () => {
      published -= 1;
      queueMicrotask(() => {
        if (!published) style.removeProperty(WIDTH_PROPERTY);
      });
    };
  }, [width]);
}

export function ChatSidebar({ branchView }: { branchView?: (view: BranchPanelView) => ReactNode }) {
  const { sidebar, setFilePanel, mainColumn } = useChatSidePanel();
  const pageWidth = usePageWidth(mainColumn);
  // One width for every tab: a share of the page kept in this browser, at least MIN_PANEL_WIDTH, leaving the chat
  // MIN_CHAT_WIDTH beside the panel and the strip. Switching tabs moves nothing.
  const share = clampShare(useStoredSize(SHARE_KEY) ?? DEFAULT_SHARE);
  const maxWidth = Math.max(MIN_PANEL_WIDTH, pageWidth - MIN_CHAT_WIDTH - CHAT_SIDEBAR_STRIP_WIDTH);
  const panelWidth = Math.round(Math.max(MIN_PANEL_WIDTH, Math.min(maxWidth, share * pageWidth)));
  const folded = sidebar?.folded ?? false;
  const width = sidebar ? (folded ? 0 : panelWidth) + CHAT_SIDEBAR_STRIP_WIDTH : 0;

  usePublishedWidth(width);

  // Folded from the keyboard while the focus was in the panel (⌘⌥B), the focus goes to the fold button, which opens it
  // again, rather than to the page's start with the panel.
  const foldButton = useRef<HTMLButtonElement>(null);
  const focusInPanel = useRef(false);
  useLayoutEffect(() => {
    if (!folded || !focusInPanel.current) return;
    focusInPanel.current = false;
    if (!document.activeElement || document.activeElement === document.body) foldButton.current?.focus({ preventScroll: true });
  }, [folded]);

  if (!sidebar) return null;
  const { tab } = sidebar;
  const fold = foldSidebarShortcut();
  const foldLabel = folded ? "Open the sidebar" : "Fold the sidebar";

  return (
    // Fixed to the window's edge, beside the page's scrollbar place (index.css) as the header's end is; the page keeps
    // its room (`ChatPanelRoom`), as the app's sidebar column keeps its own. Opaque: the strip's tint is drawn
    // over the page's background.
    <aside aria-label="Chat sidebar" className="fixed inset-y-0 right-[var(--scrollbar-compensation)] z-40 flex bg-background" style={{ width }}>
      {folded ? null : (
        <section
          id={CHAT_SIDEBAR_PANEL_ID}
          role="tabpanel"
          aria-labelledby={chatSidebarTabId(tab)}
          onFocusCapture={() => {
            focusInPanel.current = true;
          }}
          onBlurCapture={(event) => {
            if (!event.currentTarget.contains(event.relatedTarget)) focusInPanel.current = false;
          }}
          className="relative flex min-w-0 flex-1 flex-col border-l border-border bg-background"
        >
          {isBranchPanelView(tab) ? (
            (branchView?.(tab) ?? null)
          ) : (
            // The File tab's body is the file viewer's; the others' the chat's.
            <div key={tab === "file" ? "file" : "chat"} ref={tab === "file" ? setFilePanel : sidebar.setTabPanel} className="flex min-h-0 min-w-0 flex-1 flex-col" />
          )}
          {pageWidth > 0 ? (
            <ResizeHandle
              label="Resize the sidebar"
              controls={CHAT_SIDEBAR_PANEL_ID}
              edge="left"
              size={panelWidth}
              min={MIN_PANEL_WIDTH}
              max={maxWidth}
              defaultSize={DEFAULT_SHARE * pageWidth}
              onSizeChange={(next) => setStoredSize(SHARE_KEY, Math.round((next / pageWidth) * 10_000) / 10_000)}
              className="z-30"
            />
          ) : null}
        </section>
      )}
      <div className="flex w-11 shrink-0 flex-col border-l border-border bg-muted/55">
        <div className="flex h-12 shrink-0 items-center justify-center border-b border-border/60">
          <button
            ref={foldButton}
            type="button"
            onClick={sidebar.toggleFolded}
            aria-label={foldLabel}
            aria-expanded={!folded}
            aria-controls={folded ? undefined : CHAT_SIDEBAR_PANEL_ID}
            aria-keyshortcuts={fold.aria}
            title={`${foldLabel} (${fold.label})`}
            className="flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
          >
            {folded ? <PanelRightOpen className="size-4" aria-hidden="true" /> : <PanelRightClose className="size-4" aria-hidden="true" />}
          </button>
        </div>
        {/* The tabs, which the chat renders here with their badges (`ChatSidebarStrip`). */}
        <div ref={sidebar.setStrip} className="flex min-h-0 flex-1 flex-col" />
      </div>
    </aside>
  );
}
