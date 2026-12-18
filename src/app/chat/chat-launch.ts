import { workItemsOf, type WorkItem } from "../../../shared/work-items";
import { SHARE_SCOPES, type ShareScope } from "../../../shared/teams";

/**
 * What a launch link adds to the chat it starts: the tracker items the chat works on and a
 * read-only share with one of the user's teams (its slug). The launch dialog hands them to New Chat's first-message
 * queue with its message (new-chat-queue.ts), whose `session` step creates the chat with them (`createProjectSession`'s
 * `launch`: the chat is named after its items and shared before its first message). A message moved back to New Chat's
 * drafts keeps them in its draft's target (draft-storage.ts), and New Chat sends them with it again.
 */
export type ChatLaunch = { workItems: WorkItem[]; share?: { team: string; scope: ShareScope } };

/** What a share of each scope makes readable, as the launch dialog offers it and New Chat names a draft's share. */
export const SHARE_SCOPE_LABELS: Record<ShareScope, string> = { session: "This session", branch: "All sessions on the branch", project: "All sessions in the project" };

/** A stored launch, validated: its valid work items and its share; null for anything else. */
export function chatLaunchOf(value: unknown): ChatLaunch | null {
  if (!value || typeof value !== "object") return null;
  const record = value as Record<string, unknown>;
  if (!Array.isArray(record.workItems)) return null;
  const share = record.share as Record<string, unknown> | undefined;
  const validShare = !!share && typeof share === "object" && typeof share.team === "string" && !!share.team && SHARE_SCOPES.includes(share.scope as ShareScope);
  return {
    workItems: workItemsOf(record.workItems),
    ...(validShare ? { share: { team: share.team as string, scope: share.scope as ShareScope } } : {}),
  };
}

/** A launch as one comparable string ("" for none), whatever order its fields were written in. */
export function chatLaunchKey(launch: ChatLaunch | null | undefined): string {
  if (!launch) return "";
  return JSON.stringify([launch.workItems.map((item) => [item.url, item.label, item.shortLabel ?? null, item.title ?? null, item.icon ?? null]), launch.share ? [launch.share.team, launch.share.scope] : null]);
}
