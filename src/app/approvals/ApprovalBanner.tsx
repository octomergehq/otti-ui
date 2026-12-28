/**
 * The line on every page while requests wait for the account's owner: the oldest one, and how many more, until they
 * decide it on its page. On a chat, whose page scrolls, it sticks under the header (below a maintenance notice) and
 * publishes its height for what else sticks there (index.css), as whoever follows a chat reads its end.
 */
import { useLayoutEffect, useRef } from "react";
import { useLocation } from "@richie-router/react";
import { ArrowRight, ShieldQuestion } from "lucide-react";
import { AppLink } from "@/app/teams/team-ui";
import { cn } from "@/lib/utils";
import { approvalPath } from "../../../shared/approvals";
import { useWaitingApprovals } from "./approvals";

const HEIGHT = "--sticky-approval-height";

export function ApprovalBanner({ enabled, sticky = false }: { enabled: boolean; sticky?: boolean }) {
  const { pathname } = useLocation();
  const [first, ...more] = useWaitingApprovals(enabled).filter((approval) => pathname !== approvalPath(approval.id));
  const line = useRef<HTMLDivElement>(null);
  const sticks = sticky && first !== undefined;
  useLayoutEffect(() => {
    const element = line.current;
    if (!sticks || !element) return;
    const root = document.documentElement;
    const publish = () => root.style.setProperty(HEIGHT, `${element.getBoundingClientRect().height}px`);
    publish();
    const observer = new ResizeObserver(publish);
    observer.observe(element);
    return () => {
      observer.disconnect();
      root.style.removeProperty(HEIGHT);
    };
  }, [sticks]);
  if (!first) return null;
  return (
    <div ref={line} data-page-cover={sticky ? "top" : undefined} className={cn("bg-background", sticky && "sticky top-[calc(3rem+var(--sticky-maintenance-height))] z-30")}>
      <div role="status" className="flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200">
        <ShieldQuestion aria-hidden className="h-4 w-4 shrink-0" />
        <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">
          {first.asker} asks to {first.what}.{more.length ? ` ${more.length} more ${more.length === 1 ? "request waits" : "requests wait"}.` : ""}
        </span>
        <AppLink href={approvalPath(first.id)} className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-4 hover:underline">
          Review
          <ArrowRight aria-hidden className="h-3.5 w-3.5" />
        </AppLink>
      </div>
    </div>
  );
}
