/**
 * The chat's sidebar on a large desktop: one sidebar, full height beside the top bar, with a
 * strip of tabs at the window's edge and the open tab's panel to its left. Its tabs are the agent's open questions
 * (Questions, there only while the agent asks), the conversation's (To-dos, Plan, Commands, Agents, Files, Usage, and
 * Pinned; To-dos only while the user has something to do in the chat, Plan while it shows a plan, Agents while it has
 * sub-agents, Pinned while a message is pinned), its branch's (today's Git, Shell, Code and Settings views, unchanged) and
 * two closable ones (a file opened from the chat, a command expanded from Commands).
 */
import type { BranchPanelView } from "../chat-side-panel";

/** The agent's open questions: in the strip only while the agent asks (open-questions.tsx). */
export type QuestionsTab = "questions";
/** The conversation's tabs. To-dos, Plan, Agents and Pinned are in the strip only while the conversation has something to
 * do for its user, shows a plan, has sub-agents or has pinned messages. */
export type ConversationTab = "todos" | "plan" | "commands" | "agents" | "files" | "usage" | "pinned";
/** The branch's tabs: today's views of the branch. */
export type BranchTab = BranchPanelView;
/** Opened from the chat or from Commands, and closed with their ×. */
export type ClosableTab = "file" | "command";
export type ChatSidebarTab = QuestionsTab | ConversationTab | BranchTab | ClosableTab;

export const CONVERSATION_TABS: readonly ConversationTab[] = ["todos", "plan", "commands", "agents", "files", "usage", "pinned"];
export const CLOSABLE_TABS: readonly ClosableTab[] = ["file", "command"];

export function isConversationTab(tab: string): tab is ConversationTab {
  return (CONVERSATION_TABS as readonly string[]).includes(tab);
}

export function isClosableTab(tab: string): tab is ClosableTab {
  return (CLOSABLE_TABS as readonly string[]).includes(tab);
}

/** Each tab's name: its tooltip in the strip, and what assistive technology calls it. */
export const CHAT_SIDEBAR_TAB_NAMES: Record<ChatSidebarTab, string> = {
  questions: "Questions",
  todos: "To-dos",
  plan: "Plan",
  commands: "Commands",
  agents: "Agents",
  files: "Files",
  usage: "Usage",
  pinned: "Pinned",
  git: "Git",
  shell: "Shell",
  code: "Code",
  settings: "Settings",
  file: "File",
  command: "Command",
};

/** What To-dos' place in the strip says: what the user has to do in the chat now, and how much of it they snoozed; null without
 * any. */
export type TodosBadge = { due: readonly string[]; snoozed: number } | null;

/** What Plan's place in the strip says: the shown plan's name, progress and current task; null without a renderable
 * plan. */
export type PlanBadge = { name: string; done: number; total: number; current: string | null } | null;

/** What Commands' place in the strip says: the running commands of the chat and its sub-agents. */
export type CommandsBadge = {
  /** What each running command is called, the newest first: its description, else its command line (`isCommand`). */
  running: { text: string; isCommand: boolean }[];
  /** Running commands whose stop the worker could not confirm. */
  unresolved: number;
  /** Commands whose worker isn't reporting (stale-run.tsx), which are not among `running`: how many, and in words; null
   * for none. */
  stale: number;
  staleText: string | null;
};

/** What Agents' place in the strip says; null without sub-agents. `asking`: one waits for the person's answer. */
export type AgentsBadge = { count: number; state: "asking" | "working" | "idle" } | null;

/** What Usage's place in the strip says: the context window's fill; null before a request measured it. */
export type UsageBadge = { percent: number } | null;

/** What Questions' place in the strip says: how many of the open requests' questions have no answer yet, of how many,
 * in how many requests; null while the agent asks nothing, and then the strip has no Questions. */
export type QuestionsBadge = { remaining: number; total: number; requests: number } | null;
