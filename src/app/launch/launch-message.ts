import type { LaunchPayload } from "../../../shared/launch-link";
import type { WorkItem } from "../../../shared/work-items";

/**
 * The first message a launch dialog's composer starts with: the
 * link's prompt, or a request naming its work items. What the composer shows
 * is exactly what the agent receives: the user edits it, and the server sends
 * the result unchanged. Work item snapshots are not part of it; the dialog
 * offers each one to view or copy, so the user decides whether to paste it in.
 */

/** `Implement <url>` for issues and other items, `Continue work on <url>` for pull requests (by their icon). */
export function defaultLaunchPrompt(items: readonly Pick<WorkItem, "icon" | "url">[]): string {
  const join = (urls: string[]) => (urls.length < 2 ? urls.join("") : `${urls.slice(0, -1).join(", ")} and ${urls.at(-1)}`);
  const pulls = items.filter((item) => item.icon === "pull-request").map((item) => item.url);
  const others = items.filter((item) => item.icon !== "pull-request").map((item) => item.url);
  return [others.length ? `Implement ${join(others)}` : "", pulls.length ? `Continue work on ${join(pulls)}` : ""].filter(Boolean).join("\n");
}

/** A link's first message: its prompt, or the default one when it has none. */
export function launchFirstMessage(payload: Pick<LaunchPayload, "prompt" | "workItems">): string {
  return payload.prompt?.trim() || defaultLaunchPrompt(payload.workItems ?? []);
}
