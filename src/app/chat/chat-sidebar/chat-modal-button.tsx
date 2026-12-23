import { PanelRight } from "lucide-react";
import { TOP_BAR_ICON_BUTTON } from "@/app/components/MobileChatHeader";
import { useChatModal } from "../chat-side-panel";

/** In the chat's header on a phone, before its menu: opens the chat's modal (`ChatSidebarModal`) at the tab used last. */
export function ChatModalButton() {
  const modal = useChatModal();
  if (!modal) return null;
  return (
    <button type="button" onClick={modal.show} className={TOP_BAR_ICON_BUTTON} aria-haspopup="dialog" aria-expanded={modal.open} aria-label="Files, code, Git and more" title="Files, code, Git and more">
      <PanelRight className="size-5" aria-hidden="true" />
    </button>
  );
}
