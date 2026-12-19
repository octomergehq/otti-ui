/**
 * The plan a session's agent shows the user, as the workspace's synchronized copy of the file it named with show_plan:
 * the owner's read, a teammate's through the team (read again every few seconds, since the owner's change feed doesn't
 * reach teammates), or anyone's of a published conversation. The plan banner above the composer (plan-banner.tsx) and
 * the sidebar's Plan tab (chat-sidebar/plan-tab.tsx, also the banner's dialog) both read it here.
 */
import { api } from "@/api/client";
import { useMemo } from "react";

import { validatePlan, type Plan } from "../../../shared/plan-parser";
import { isPublicReadTeam } from "../../../shared/public-sessions";
import { planDisplayName, PlanViewerModal } from "./plan";

/** How often a teammate's banner reads the plan again: the owner's change feed, which refreshes the owner's,
 * doesn't reach teammates. More often while the agent works on it. */
const TEAM_PLAN_REFRESH_MS = { running: 10_000, idle: 60_000 };

const PLAN_LOAD_ERROR = "The plan could not be loaded. It reloads with the next workspace sync.";

/** The plan a session shows: the owner's read, or a teammate's through the team, or anyone's of a published
 * conversation (`PUBLIC_READ_TEAM`), which names no plan that isn't one of the conversation's
 * own files. Without a path nothing is read. */
export function useSessionPlanView(sessionId: string, path: string | null, team: string | null, agentRunning: boolean) {
  const publicRead = isPublicReadTeam(team);
  const own = api.getSessionPlan.useQuery({
    queryKey: ["getSessionPlan", sessionId, path],
    queryData: { params: { sessionId } },
    enabled: team === null && path !== null,
  });
  const shared = api.getTeamSessionPlan.useQuery({
    queryKey: ["getTeamSessionPlan", team, sessionId, path],
    queryData: { params: { team: team ?? "", sessionId } },
    enabled: team !== null && !publicRead && path !== null,
    refetchInterval: agentRunning ? TEAM_PLAN_REFRESH_MS.running : TEAM_PLAN_REFRESH_MS.idle,
    retry: false,
  });
  const published = api.getPublicSessionPlan.useQuery({
    queryKey: ["getPublicSessionPlan", sessionId, path],
    queryData: { params: { sessionId } },
    enabled: publicRead && path !== null,
    refetchInterval: agentRunning ? TEAM_PLAN_REFRESH_MS.running : TEAM_PLAN_REFRESH_MS.idle,
    retry: false,
  });
  return publicRead ? published : team === null ? own : shared;
}

/** The shown plan as the banner reads it (`useShownPlan`). */
export type ShownPlan = {
  query: ReturnType<typeof useSessionPlanView>;
  /** The synchronized file of the path shown now: null until the read catches up with a new path. */
  current: { content?: string } | null;
  /** The plan, when its file renders as one. */
  plan: Plan | null;
  /** Its title, else its file's name. */
  name: string;
  /** Why the file is not a plan. */
  issues: string[];
  /** A teammate's read: the plan is outside the conversation's own files. */
  notShared: boolean;
  /** Not renderable yet: the workspace hasn't synchronized the file. */
  waiting: boolean;
  /** Why it doesn't render (yet), in one line; meaningful while `plan` is null. */
  message: string;
};

/**
 * The plan the session shows, as the workspace's synchronized copy of its file: the plan when it renders as
 * one, else why not, in the words the banner uses (loading, waiting for the workspace to sync, can't show it, not
 * shared). The composer's banner and the large desktop's Plan tab (and its badge) both show it.
 */
export function useShownPlan({ sessionId, team = null, path, agentRunning }: { sessionId: string; team?: string | null; path: string | null; agentRunning: boolean }): ShownPlan {
  const query = useSessionPlanView(sessionId, path, team, agentRunning);
  const view = query.data?.status === 200 ? query.data.payload : null;
  // The session's shown path can move on before this query catches up.
  const current = view && path !== null && view.path === path ? view : null;
  // A teammate's read names no plan outside the conversation's own files.
  const notShared = team !== null && view !== null && view.path === null && view.state === "none";
  const validation = useMemo(() => (current?.state === "ready" && current.content ? validatePlan(current.content) : null), [current]);
  const plan: Plan | null = validation?.ok ? validation.plan : null;
  const issues = current?.state === "invalid" ? (current.issues ?? []) : validation && !validation.ok ? validation.issues.map((issue) => issue.message) : [];
  const waiting = !notShared && (!current || current.state === "waiting" || current.state === "none");
  const message = query.isPending
    ? "Loading the plan…"
    : query.isError
      ? PLAN_LOAD_ERROR
      : notShared
        ? "Not shared: this plan is outside the conversation's own files."
        : waiting
          ? "Waiting for the workspace to sync the plan (usually within seconds of a change)."
          : `Can't show this plan: ${issues[0] ?? "the file is not a plan"}${issues.length > 1 ? ` (+${issues.length - 1} more)` : ""}`;
  return { query, current, plan, name: planDisplayName(path ?? "", plan?.title), issues, notShared, waiting, message };
}

/** The shown plan's file in the plan viewer, as the banner and the sidebar's Plan open it. */
export function ShownPlanViewer({ shown, path, open, onOpenChange }: { shown: ShownPlan; path: string; open: boolean; onOpenChange: (open: boolean) => void }) {
  return (
    <PlanViewerModal
      open={open}
      onOpenChange={onOpenChange}
      path={path}
      title={shown.plan?.title}
      content={shown.current?.content}
      issues={shown.issues}
      isLoading={shown.query.isPending}
      error={shown.query.isError ? PLAN_LOAD_ERROR : undefined}
    />
  );
}
