/**
 * The tab a browser tool call or its result names, as a tab link:
 * inside an opened row, the tab ID in the Tool call part and the tab in the Result part (the tab an opened tab's call
 * created included) offer Take over remotely and Bring to front, as an agent's link to the tab in a message does. The
 * chat provides how tab links render (`BrowserTabLinkContext`, `appearance` quiet: the text keeps its colour and
 * font, as a file's link in a part); a teammate's read of a shared session shows the ID as text, and so does anything
 * outside a chat. Calls and results are untrusted display data: only a value with a tab ID's shape links.
 */
import { useContext, type ReactNode } from "react";
import { BrowserTabLinkContext } from "@/components/ui/browser-tab-link-context";
import { BROWSER_TAB_LINK_PATH, isBrowserTabId } from "../../../shared/browser-tab-link";
import { isToolRecord } from "./invalid-tool";

/** A tab ID in a tool part, as a link to the tab; `children` is what it reads as, the ID by default. */
export function ToolTabLink({ tabId, children }: { tabId: string; children?: ReactNode }) {
  const TabLink = useContext(BrowserTabLinkContext);
  const text = children ?? tabId;
  if (!TabLink) return <>{text}</>;
  return (
    <TabLink tabId={tabId} href={`${BROWSER_TAB_LINK_PATH}${tabId}`} appearance="quiet">
      {text}
    </TabLink>
  );
}

/** A part's `renderValue` (`RecordFields`) that shows a `tabId` field as a link to its tab. */
export function tabIdField(key: string, value: unknown): ReactNode {
  return key === "tabId" && isBrowserTabId(value) ? <ToolTabLink tabId={value} /> : undefined;
}

/**
 * Whether a browser tool's call or result links the tab it names: not once the call closed it (browser_close_tab,
 * browser_tab_lifecycle's cleanup), which leaves nothing to bring to the front or take over.
 */
export function linksBrowserTab(name: string | undefined, output: unknown): boolean {
  if (!name?.startsWith("browser_") || name === "browser_close_tab") return false;
  return !(isToolRecord(output) && output.closed === true);
}
