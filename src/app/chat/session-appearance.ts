import { GitCompareArrows, MessageSquare, type LucideIcon } from "lucide-react";

import { getChatSessionKind, type ChatSessionDisplayInput, type ChatSessionKind } from "../../../shared/chat-session-display";

interface SessionAppearance {
  icon: LucideIcon;
  colorClass: string;
}

const CHAT_SESSION_APPEARANCES: Record<ChatSessionKind, SessionAppearance> = {
  workspace_remediation: { icon: GitCompareArrows, colorClass: "text-orange-500" },
  chat: { icon: MessageSquare, colorClass: "text-muted-foreground/80" },
};

export function getChatSessionAppearance(input: Pick<ChatSessionDisplayInput, "fixedMode">): SessionAppearance & { kind: ChatSessionKind } {
  const kind = getChatSessionKind(input);
  return { kind, ...CHAT_SESSION_APPEARANCES[kind] };
}
