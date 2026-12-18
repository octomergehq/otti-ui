import { createContext, type ComponentType, type ReactNode } from "react";

export type BrowserTabLinkProps = {
  tabId: string;
  href: string;
  children: ReactNode;
  /**
   * How the link looks: `link` (the default), a link in a message with a
   * browser-window icon; `quiet`, a link in a tool call's or result's part,
   * whose text keeps its colour and font with a quiet underline, as a file's
   * link there (tool-file-link.tsx).
   */
  appearance?: "link" | "quiet";
};

/** How a tab link renders in a chat, in Markdown and in tool parts:
 * the chat provides the component, which knows whether the transcript is
 * read-only. Elsewhere, and in web content, a tab link stays an ordinary
 * link, and a tool part's tab ID stays text. */
export const BrowserTabLinkContext = createContext<ComponentType<BrowserTabLinkProps> | null>(null);
