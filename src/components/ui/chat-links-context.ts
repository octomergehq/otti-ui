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
export type ComputerScreenLinkProps = { computer: string; children: ReactNode };

/** How a chat renders the links to what its owner has open elsewhere, in
 * Markdown and in tool parts: a tab of their browser, the screen of one of
 * their computers. The chat provides the components, which know whether the
 * transcript is read-only. Elsewhere, and in web content, these stay ordinary
 * links, and a tool part's tab ID stays text. */
export type ChatLinks = { BrowserTab: ComponentType<BrowserTabLinkProps>; ComputerScreen: ComponentType<ComputerScreenLinkProps> };
export const ChatLinksContext = createContext<ChatLinks | null>(null);
