import { PanelRight } from "lucide-react";
import { TOP_BAR_ICON_BUTTON } from "@/app/components/MobileChatHeader";
import { useChatModal } from "../chat-side-panel";

/** In the chat's header on a phone, before its menu: opens the chat's modal (`ChatSidebarModal`) at the tab used last. */
export function ChatModalButton() {
  const modal = useChatModal();
  if (!modal) return null;
  // Where the chat has no branch to show: one without a project, or a published one without its code.
  const label = modal.branchTabs.includes("code") ? "Files, code, Git and more" : "Files, commands and more";
  return (
    <button type="button" onClick={modal.show} className={TOP_BAR_ICON_BUTTON} aria-haspopup="dialog" aria-expanded={modal.open} aria-label={label} title={label}>
      <PanelRight className="size-5" aria-hidden="true" />
    </button>
  );
}
