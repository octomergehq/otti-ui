import { WORKSPACE_REMEDIATION_MODE, chatModeOf, isWorkspaceRemediationMode } from "./workspace-remediation";

// Recorded modes are display data: one that no longer exists (Plan mode,
// since removed) is titleized like any other unknown value.
const CHAT_MODE_LABELS = {
  agent: "Agent",
  workspace_remediation: "Workspace Remediation",
} as const;

export type ChatSessionKind = typeof WORKSPACE_REMEDIATION_MODE | "chat";

export interface ChatSessionDisplayInput {
  id?: string | null;
  name?: string | null;
  fixedMode?: string | null;
  updatedAt?: string | null;
}

function titleizeEnum(value: string): string {
  return value
    .trim()
    .replace(/[_-]+/g, " ")
    .toLowerCase()
    .replace(/\b\w/g, (char) => char.toUpperCase());
}

function joinPrefixAndTarget(prefix: string, target: string): string {
  const trimmedTarget = target.trim();
  return trimmedTarget ? `${prefix} ${trimmedTarget}` : prefix;
}

export function formatChatModeLabel(fixedMode: string): string {
  const mode = chatModeOf(fixedMode.trim().toLowerCase());
  if (mode) return CHAT_MODE_LABELS[mode];
  return titleizeEnum(fixedMode);
}

export function formatModeSessionName(fixedMode: string, target: string): string {
  return joinPrefixAndTarget(formatChatModeLabel(fixedMode), target);
}

export function normalizeGeneratedSessionName(name: string): string {
  const trimmedName = name.trim();
  if (!trimmedName) {
    return "";
  }

  const legacyModeMatch = /^(plan|agent|large_diff_remediation):\s*(.+)$/i.exec(trimmedName);
  if (legacyModeMatch?.[1] && legacyModeMatch[2]) {
    return formatModeSessionName(legacyModeMatch[1].toLowerCase(), legacyModeMatch[2]);
  }

  return trimmedName;
}

export function getDisplayChatSessionName(input: ChatSessionDisplayInput): string {
  const normalizedName = input.name?.trim() ? normalizeGeneratedSessionName(input.name) : "";
  if (normalizedName) {
    return normalizedName;
  }

  if (input.fixedMode) {
    return formatChatModeLabel(input.fixedMode);
  }

  const updatedAt = input.updatedAt ? new Date(input.updatedAt) : null;
  if (updatedAt && !Number.isNaN(updatedAt.getTime())) {
    return `Chat from ${updatedAt.toLocaleString()}`;
  }

  return input.id ? `Chat ${input.id.slice(0, 8)}` : "Chat";
}

export function getChatSessionKind(input: Pick<ChatSessionDisplayInput, "fixedMode">): ChatSessionKind {
  return isWorkspaceRemediationMode(input.fixedMode) ? WORKSPACE_REMEDIATION_MODE : "chat";
}
