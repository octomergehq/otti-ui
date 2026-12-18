import { useEffect, useRef, useState, type ReactNode } from "react";
import { ResizeHandle } from "@/app/components/ResizeHandle";
import { setStoredSize, useStoredSize } from "@/app/components/stored-size";
import { CHAT_SIDE_PANEL_ID, MIN_CHAT_WIDTH, MIN_PANEL_WIDTH, useChatSidePanel, type ChatSidePanel } from "./chat-side-panel";

/** The panel's share of the page beside the app's sidebar until the reader drags it. */
const DEFAULT_SHARE = 0.5;

const clampShare = (share: number) => (Number.isFinite(share) ? Math.max(0, Math.min(1, share)) : DEFAULT_SHARE);

/**
 * The chat's side panel (a view of the branch, or a previewed file) beside the chat, as wide as the reader drags its
 * left edge. Its width is a share of the page, kept per view in this browser, so it follows the window; the
 * panel is at least MIN_PANEL_WIDTH wide and the chat keeps MIN_CHAT_WIDTH. Render it only where the page has room for
 * both (`activePanel`); place it in the chat page's row, after the chat. It sticks under the app's header and the notice
 * stuck under it (`--sticky-notice-height`, index.css), and fills the window below them.
 */
export function ChatSidePanelAside({ panel, label, children }: { panel: ChatSidePanel; label: string; children: ReactNode }) {
  const storageKey = `r5d:chat-side-panel-share:${panel}`;
  const asideRef = useRef<HTMLElement>(null);
  const [pageWidth, setPageWidth] = useState(0);
  useEffect(() => {
    const page = asideRef.current?.parentElement;
    if (!page) return;
    const observer = new ResizeObserver(([entry]) => setPageWidth(entry?.contentRect.width ?? 0));
    observer.observe(page);
    return () => observer.disconnect();
  }, []);
  const share = clampShare(useStoredSize(storageKey) ?? DEFAULT_SHARE);
  const maxWidth = Math.max(MIN_PANEL_WIDTH, pageWidth - MIN_CHAT_WIDTH);
  const width = Math.round(Math.max(MIN_PANEL_WIDTH, Math.min(maxWidth, share * pageWidth)));
  return (
    <aside
      ref={asideRef}
      id={CHAT_SIDE_PANEL_ID}
      aria-label={label}
      className="sticky top-[calc(3rem+var(--sticky-notice-height))] flex h-[calc(100dvh-3rem-var(--sticky-notice-height))] min-w-0 shrink-0 flex-col border-l border-border bg-background"
      // The same bounds in CSS, so the panel has its width before the page is measured.
      style={{ width: `clamp(${MIN_PANEL_WIDTH}px, ${share * 100}%, calc(100% - ${MIN_CHAT_WIDTH}px))` }}
    >
      {children}
      {pageWidth > 0 ? (
        <ResizeHandle
          label="Resize the side panel"
          controls={CHAT_SIDE_PANEL_ID}
          edge="left"
          size={width}
          min={MIN_PANEL_WIDTH}
          max={maxWidth}
          defaultSize={DEFAULT_SHARE * pageWidth}
          onSizeChange={(next) => setStoredSize(storageKey, Math.round((next / pageWidth) * 10_000) / 10_000)}
          className="z-30"
        />
      ) : null}
    </aside>
  );
}

/**
 * The file panel: the chat's file viewer, which lives with the chat's
 * messages, renders the previewed file into its body while it is open.
 */
export function ChatFilePanelAside() {
  const { setFilePanel } = useChatSidePanel();
  return (
    <ChatSidePanelAside panel="file" label="File preview panel">
      <div ref={setFilePanel} className="flex min-h-0 min-w-0 flex-1 flex-col" />
    </ChatSidePanelAside>
  );
}
