/**
 * The account's active workspace remediations. Each repairs one worker's copy of the workspace and holds that worker
 * alone: its chats wait until it is done, everything else goes on. So what a page offers goes by the worker it is
 * about, never by the account. The provider reads them for every page, and the banner names them. One that no agent
 * works on needs you (`needsUser`): every place that names it says so, and leads to its chat.
 */
import { useAccount } from "@/app/account-scope";
import { cn } from "@/lib/utils";
import { Link } from "@richie-router/react";
import { AlertTriangle, ArrowRight } from "lucide-react";
import { createContext, useContext, useMemo, type ReactNode } from "react";
import { remediationNeedText, workspaceRemediationChatPath, type RemediationNeed, type RemediationNeedingUser } from "../../shared/workspace-remediation";
import { APP_ROUTE_PATHS } from "./route-paths";

export type ActiveWorkspaceRemediation = {
  id: string;
  kind: "large_diff" | "unsafe_content" | "sync_conflict";
  originWorkerLabel: string;
  originProjectId?: string | null;
  originBranchName?: string | null;
  remediationSessionId: string;
  /** Whether that worker is connected: its remediation, and its chats, wait for it otherwise. */
  workerConnected: boolean;
  /** What it needs you for while no agent works on it: until then it stands still, and its worker's chats with it. */
  needsUser?: RemediationNeed | null;
  /** What the publisher refused, in one line. */
  summary?: string | null;
};

type WorkspaceRemediations = {
  /** Newest first, at most one per worker. */
  incidents: readonly ActiveWorkspaceRemediation[];
  /** The one that repairs this worker, or null. */
  ofWorker: (label: string | null | undefined) => ActiveWorkspaceRemediation | null;
};

const NONE: WorkspaceRemediations = { incidents: [], ofWorker: () => null };
const WorkspaceRemediationContext = createContext<WorkspaceRemediations>(NONE);

const WORKSPACE_REMEDIATION_STATUS_QUERY_KEY = ["getWorkspaceRemediationStatus"] as const;

/** Why a worker is being repaired, completing "Worker x is being repaired: …". */
export function remediationCauseText(incident: Pick<ActiveWorkspaceRemediation, "kind">): string {
  switch (incident.kind) {
    case "sync_conflict":
      return "its copy of your files conflicts with another worker's";
    case "unsafe_content":
      return "it holds files that can't be synchronized";
    default:
      return "it holds a lot of new data that no project tracks";
  }
}

/** The remediation's chat, where its agent works and asks. */
export function RemediationChatLink({ remediation, className }: { remediation: Omit<RemediationNeedingUser, "needsUser">; className?: string }) {
  return (
    <a href={workspaceRemediationChatPath(remediation)} className={cn("font-medium whitespace-nowrap underline underline-offset-4", className)}>
      Open remediation chat
    </a>
  );
}

/** The remediations of the account around it: the person's own over every page, and a team's on its pages and chats. */
export function WorkspaceRemediationProvider({ enabled, children }: { enabled: boolean; children: ReactNode }) {
  const { api, key } = useAccount();
  const statusQuery = api.getWorkspaceRemediationStatus.useQuery({
    queryKey: key(WORKSPACE_REMEDIATION_STATUS_QUERY_KEY),
    queryData: {},
    enabled,
    retry: false,
    // The change feed (useUserEvents, mounted with the signed-in sidebar)
    // invalidates this when an incident starts or ends. The slow poll is a
    // safety net.
    refetchInterval: enabled ? 60_000 : false,
    refetchOnWindowFocus: true,
  });
  const incidents = statusQuery.data?.status === 200 ? statusQuery.data.payload.incidents : null;
  const value = useMemo<WorkspaceRemediations>(
    () => (incidents?.length ? { incidents, ofWorker: (label) => incidents.find((incident) => incident.originWorkerLabel === label) ?? null } : NONE),
    [incidents],
  );

  return <WorkspaceRemediationContext.Provider value={value}>{children}</WorkspaceRemediationContext.Provider>;
}

export function useWorkspaceRemediations(): WorkspaceRemediations {
  return useContext(WorkspaceRemediationContext);
}

/**
 * The workers being repaired, over every page: which ones, that only their chats wait, and each remediation's chat (on
 * a phone under the text, whose width it would take). One that no agent works on needs you, and why. One that is
 * disconnected is repaired once it is back: that, and that removing it ends the repair. A remediation isn't named over
 * its own chat: there the link would only open the page on screen, and the chat holds what the remediation is about
 * itself (its first message). `openChatId` is the chat on screen, if any.
 */
export function WorkspaceRemediationBanner({ openChatId, mobileHeaderOffsetReserved = false }: { openChatId?: string; mobileHeaderOffsetReserved?: boolean }) {
  const { incidents } = useWorkspaceRemediations();
  const shown = incidents.filter((incident) => incident.remediationSessionId !== openChatId);
  if (!shown.length) return null;
  return (
    <div role="status" className={cn("border-b border-amber-500/30 bg-amber-500/10 text-xs text-amber-900 dark:text-amber-200", !mobileHeaderOffsetReserved && "mt-12 md:mt-0")}>
      {shown.map((incident) => (
        <div key={incident.id} className="flex items-start gap-3 px-4 py-2 not-first:pt-0 md:items-center">
          <AlertTriangle aria-hidden className="h-4 w-4 shrink-0" />
          <div className="flex min-w-0 flex-1 flex-col gap-x-3 gap-y-1 md:flex-row md:items-center">
            <span className="min-w-0 flex-1">
              {incident.needsUser ? (
                <>
                  The repair of worker <b className="font-medium">{incident.originWorkerLabel}</b> needs you: {remediationNeedText(incident.needsUser)}. The chats on{" "}
                  {incident.originWorkerLabel} wait until it is done.
                </>
              ) : (
                <>
                  Worker <b className="font-medium">{incident.originWorkerLabel}</b>{" "}
                  {incident.workerConnected ? (
                    <>is being repaired: {remediationCauseText(incident)}. Only its chats wait, and they continue by themselves.</>
                  ) : (
                    <>
                      is disconnected and needs a repair: {remediationCauseText(incident)}. Only its chats wait, until it is back and repaired. If it won&apos;t
                      come back, remove it in{" "}
                      <Link to={APP_ROUTE_PATHS.settingsWorkers} className="font-medium underline underline-offset-4">
                        Settings → Workers
                      </Link>
                      .
                    </>
                  )}
                </>
              )}
              {incident.summary ? (
                <span className="hidden truncate font-mono text-[11px] md:block" title={incident.summary}>
                  Refused: {incident.summary}
                </span>
              ) : null}
            </span>
            <a href={workspaceRemediationChatPath(incident)} className="inline-flex shrink-0 items-center gap-1 self-start font-medium underline-offset-4 hover:underline md:self-auto">
              Open remediation chat
              <ArrowRight aria-hidden className="h-3.5 w-3.5" />
            </a>
          </div>
        </div>
      ))}
    </div>
  );
}
