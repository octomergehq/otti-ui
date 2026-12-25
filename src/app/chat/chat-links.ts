/** The links of a chat to what its owner has open elsewhere (`ChatLinksContext`). */
import { BrowserTabLink } from "@/app/browser/browser-tab-link";
import { ComputerScreenLink } from "@/app/computers/computer-screen-link";
import type { ChatLinks } from "@/components/ui/chat-links-context";

export const CHAT_LINKS: ChatLinks = { BrowserTab: BrowserTabLink, ComputerScreen: ComputerScreenLink };
