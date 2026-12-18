import { api } from "@/api/client";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { cn } from "@/lib/utils";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";

export type ActiveWorkspaceRemediation = {
  id: string;
  kind: "large_diff" | "unsafe_content" | "sync_conflict";
  originWorkerLabel: string;
  originProjectId?: string | null;
  originBranchName?: string | null;
  remediationSessionId: string;
  status: "remediating" | "waiting_for_worker" | "resolved" | "confirmed" | "reset";
  /** What the publisher refused, in one line. */
  summary?: string | null;
};

type WorkspaceRemediationContextValue = {
  incident: ActiveWorkspaceRemediation | null;
  canonicalMutationsDisabled: boolean;
  disabledReason: string | undefined;
};

const WorkspaceRemediationContext = createContext<WorkspaceRemediationContextValue>({
  incident: null,
  canonicalMutationsDisabled: false,
  disabledReason: undefined,
});

export const WORKSPACE_REMEDIATION_STATUS_QUERY_KEY = ["getWorkspaceRemediationStatus"] as const;
export const WORKSPACE_REMEDIATION_DISABLED_REASON =
  "Canonical workspace changes are paused while the large-diff remediation task runs.";
export const WORKSPACE_REMEDIATION_RECOVERY_DISABLED_REASON =
  "Canonical workspace changes remain paused while sessions recover from large-diff remediation.";
export const WORKSPACE_UNSAFE_CONTENT_DISABLED_REASON =
  "Canonical workspace changes are paused while the unsafe-file remediation task runs.";
export const WORKSPACE_UNSAFE_CONTENT_RECOVERY_DISABLED_REASON =
  "Canonical workspace changes remain paused while sessions recover from unsafe-file remediation.";
export const WORKSPACE_SYNC_CONFLICT_DISABLED_REASON =
  "Canonical workspace changes are paused while a synchronization conflict remediation task runs.";
export const WORKSPACE_SYNC_CONFLICT_RECOVERY_DISABLED_REASON =
  "Canonical workspace changes remain paused while sessions recover from synchronization conflict remediation.";

function workspaceRemediationDisabledReason(incident: ActiveWorkspaceRemediation | null): string | undefined {
  if (!incident) return undefined;
  const recovering = incident.status !== "remediating" && incident.status !== "waiting_for_worker";
  if (incident.kind === "sync_conflict") {
    return recovering ? WORKSPACE_SYNC_CONFLICT_RECOVERY_DISABLED_REASON : WORKSPACE_SYNC_CONFLICT_DISABLED_REASON;
  }
  if (incident.kind === "unsafe_content") {
    return recovering ? WORKSPACE_UNSAFE_CONTENT_RECOVERY_DISABLED_REASON : WORKSPACE_UNSAFE_CONTENT_DISABLED_REASON;
  }
  return recovering ? WORKSPACE_REMEDIATION_RECOVERY_DISABLED_REASON : WORKSPACE_REMEDIATION_DISABLED_REASON;
}

export function isInitialWorkspaceRemediationStatusFailure(readFailed: boolean, hasCachedData: boolean): boolean {
  return readFailed && !hasCachedData;
}

export function getWorkspaceRemediationUiState(
  incident: ActiveWorkspaceRemediation | null | undefined,
  initialStatusReadFailed = false,
): WorkspaceRemediationContextValue {
  const activeIncident = initialStatusReadFailed ? null : (incident ?? null);
  return {
    incident: activeIncident,
    canonicalMutationsDisabled: activeIncident !== null,
    disabledReason: workspaceRemediationDisabledReason(activeIncident),
  };
}

export function workspaceRemediationTaskHref(
  remediationSessionId: string,
  originProjectId?: string | null,
  originBranchName?: string | null,
): string {
  if (originProjectId && originBranchName) {
    return (
      resolveRoutePath(APP_ROUTE_PATHS.branchChat, {
        projectId: originProjectId,
        branchName: originBranchName,
        sessionId: remediationSessionId,
      }) ??
      `/b/${encodeURIComponent(originProjectId)}/${encodeURIComponent(originBranchName)}/chat/${encodeURIComponent(remediationSessionId)}`
    );
  }
  return (
    resolveRoutePath(APP_ROUTE_PATHS.workspaceChat, { sessionId: remediationSessionId }) ??
    `/workspace/chat/${encodeURIComponent(remediationSessionId)}`
  );
}

export function WorkspaceRemediationProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const statusQuery = api.getWorkspaceRemediationStatus.useQuery({
    queryKey: [...WORKSPACE_REMEDIATION_STATUS_QUERY_KEY],
    queryData: {},
    enabled,
    retry: false,
    // The change feed (useUserEvents, mounted with the signed-in sidebar)
    // invalidates this when an incident starts or settles. The slow poll is a
    // safety net for the gate on canonical workspace changes.
    refetchInterval: enabled ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
  const incident = statusQuery.data?.status === 200 ? statusQuery.data.payload.incident : null;
  const initialStatusReadFailed = isInitialWorkspaceRemediationStatusFailure(statusQuery.isError, statusQuery.data !== undefined);
  const value = useMemo<WorkspaceRemediationContextValue>(
    () => getWorkspaceRemediationUiState(incident, initialStatusReadFailed),
    [incident, initialStatusReadFailed],
  );

  return <WorkspaceRemediationContext.Provider value={value}>{children}</WorkspaceRemediationContext.Provider>;
}

export function useWorkspaceRemediation(): WorkspaceRemediationContextValue {
  return useContext(WorkspaceRemediationContext);
}

/**
 * The active incident's banner over every page, except over that incident's own remediation chat: there its one
 * action, Open remediation task, would only open the page on screen, and the chat holds the incident's evidence itself
 * (its first message). Every other chat shows it, an earlier incident's remediation chat included. `openChatId` is the
 * chat on screen, if any.
 */
export function WorkspaceRemediationBanner({ openChatId, mobileHeaderOffsetReserved = false }: { openChatId?: string; mobileHeaderOffsetReserved?: boolean }) {
  const { incident } = useWorkspaceRemediation();
  const ownChat = !!incident && !!openChatId && incident.remediationSessionId === openChatId;
  return <WorkspaceRemediationNotice incident={ownChat ? null : incident} mobileHeaderOffsetReserved={mobileHeaderOffsetReserved} />;
}

export function WorkspaceRemediationNotice({
  incident,
  mobileHeaderOffsetReserved = false,
}: {
  incident: ActiveWorkspaceRemediation | null;
  mobileHeaderOffsetReserved?: boolean;
}) {
  if (!incident) return null;
  const recovering = incident.status === "resolved" || incident.status === "confirmed" || incident.status === "reset";
  const incidentDescription =
    incident.kind === "sync_conflict"
      ? "synchronization conflict remediation"
      : incident.kind === "unsafe_content"
        ? "unsafe-file remediation"
        : "large-diff remediation";

  return (
    <div
      role="status"
      className={cn(
        "flex flex-wrap items-center gap-x-3 gap-y-1 border-b border-amber-500/30 bg-amber-500/10 px-4 py-2 text-xs text-amber-900 dark:text-amber-200",
        !mobileHeaderOffsetReserved && "mt-12 md:mt-0",
      )}
    >
      <AlertTriangle className="h-4 w-4 shrink-0" />
      <span className="min-w-0 flex-1">
        {recovering
          ? `Canonical workspace changes remain paused while sessions recover from ${incidentDescription}. Chats and messages remain available.`
          : `Canonical workspace changes are paused while ${incident.kind === "unsafe_content" ? "an" : "a"} ${incidentDescription} task runs on worker ${incident.originWorkerLabel}. Chats and messages remain available.`}
        {incident.summary ? <span className="block truncate font-mono text-[11px]" title={incident.summary}>Refused: {incident.summary}</span> : null}
      </span>
      <a
        href={workspaceRemediationTaskHref(incident.remediationSessionId, incident.originProjectId, incident.originBranchName)}
        className="inline-flex shrink-0 items-center gap-1 font-medium underline-offset-4 hover:underline"
      >
        Open remediation task
        <ArrowRight className="h-3.5 w-3.5" />
      </a>
    </div>
  );
}
