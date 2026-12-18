import { useMemo } from "react";
import { CircleDot, ExternalLink, GitPullRequest } from "lucide-react";
import { cn } from "@/lib/utils";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { relabelWorkItem, workItemShortLabel, type WorkItem } from "../../../shared/work-items";

/**
 * A session's links as the account's host rules label them: an item labelled only by its host and
 * path takes its host kind's label (`group/repo!12`, `!12`) once the host has one; a label its author gave stays.
 * Every place that draws a session's links reads them through this: the list's rows, the headers, team rows.
 */
export function useRelabelledWorkItems<T extends WorkItem>(items: readonly T[]): T[];
export function useRelabelledWorkItems<T extends WorkItem>(items: readonly T[] | null | undefined): T[] | undefined;
export function useRelabelledWorkItems<T extends WorkItem>(items: readonly T[] | null | undefined): T[] | undefined {
  const { kindOf } = useGitProviders();
  return useMemo(() => items?.map((item) => relabelWorkItem(item, kindOf)), [items, kindOf]);
}

/** The item's icon: an issue, a pull request, or a link (the default). */
export function WorkItemIcon({ item, className }: { item: Pick<WorkItem, "icon">; className?: string }) {
  if (item.icon === "pull-request") return <GitPullRequest className={className} aria-hidden="true" />;
  if (item.icon === "issue") return <CircleDot className={className} aria-hidden="true" />;
  return <ExternalLink className={className} aria-hidden="true" />;
}

/**
 * Links to the tracker items a session works on, drawn only from the
 * items' attributes (shared/work-items.ts). Each opens the item in a new tab.
 * `compact` shows each item's short label (`#42`, `!358`) in a bounded badge,
 * otherwise its label (`acme/api#42`); `wrap` lets sidebar badges fill
 * multiple rows. All items are shown unless a caller supplies `limit`. The
 * tooltip and assistive technology get the label and the title. An item
 * labelled only by its host and path takes its label from the account's host
 * rules once its host has a kind (`group/repo!12`, `!12`).
 */
export function WorkItemLinks({ items: given, compact = false, wrap = false, limit, className }: { items: readonly WorkItem[] | undefined; compact?: boolean; wrap?: boolean; limit?: number; className?: string }) {
  const items = useRelabelledWorkItems(given);
  if (!items?.length) return null;
  const shown = limit === undefined ? items : items.slice(0, limit);
  const hidden = items.length - shown.length;
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-1", wrap ? "flex-1 flex-wrap" : "shrink-0", compact && !wrap && "max-w-20", className)}>
      {shown.map((item) => (
        <a
          key={item.url}
          href={item.url}
          target="_blank"
          rel="noreferrer noopener"
          // Rows are links themselves: opening the tracker must not open the session.
          onClick={(event) => event.stopPropagation()}
          title={`${item.title ? `${item.title} · ` : ""}${item.label} (opens ${item.url})`}
          aria-label={`${item.label}${item.title ? `: ${item.title}` : ""} (opens in a new tab)`}
          className={cn(
            "inline-flex min-w-0 items-center gap-0.5 rounded px-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50",
            compact ? "h-5 max-w-20 gap-1 rounded-md border border-border/60 bg-muted/30 px-1.5 text-[10px] tabular-nums" : "h-7 text-xs",
          )}
        >
          <WorkItemIcon item={item} className={compact ? "size-3 shrink-0" : "size-3.5 shrink-0"} />
          <span className="truncate">{compact ? workItemShortLabel(item) : item.label}</span>
        </a>
      ))}
      {hidden > 0 ? <span className="shrink-0 text-[10px] text-muted-foreground" title={items.slice(shown.length).map((item) => item.label).join(", ")}>+{hidden}</span> : null}
    </span>
  );
}
