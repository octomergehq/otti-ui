import { api } from "@/api/client";
import { useLocation, useParams } from "@richie-router/react";
import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { Onboarding } from "@/app/chat/onboarding";
import { chatSessionQueryOptions } from "@/app/chat/chat-session-registry";
import { RepositoryDiffPanel } from "@/app/chat/repository-diff-panel";
import { BranchSettingsPage as BranchSettingsView } from "@/app/components/BranchSettingsPage";
import { addressWith, replaceAddress, usePageLocation } from "@/app/replace-address";
import { BranchCodeViewer, type CodePlace } from "@/project/components/BranchCodeViewer";
import { AgentFilesBrowser } from "@/project/components/AgentFilesBrowser";
import { ShellLoading } from "@/project/components/ShellNotice";
import { ShellView } from "@/project/components/ShellView";
import { BranchWorkerGate, ShellPageFrame } from "@/project/components/BranchWorkerGate";
import { linkedShellSession, linkedShellTerminal, SHELL_SESSION_PARAM, SHELL_TERMINAL_PARAM } from "@/project/components/shell-worker-choice";
import { ArchivedBranchPageNotice } from "@/app/archive/archived-branch-notices";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { AbsentBranchNotice } from "@/app/branch/AbsentBranchNotice";
import { BranchPage } from "@/app/branch/BranchPage";
import { CODE_LINES_PARAM, CODE_PATH_PARAM, CODE_SECTION_PARAM } from "@/app/branch/branch-views";
import { codeAddressPath, formatCodeLines, parseCodeLines } from "@/app/chat/code-links";
import { useAbsentBranch, useBranchSessions } from "@/app/branch/use-branch-data";
import { RouteLoadingFallback } from "@/routes/-layouts";
import { useDocumentTitle } from "@/app/document-title";

function BranchAuthGate({ children }: { children: ReactNode }) {
  const getCurrentUserQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  const isLoggedIn = getCurrentUserQuery.data?.status === 200;

  if (!isLoggedIn) {
    return (
      <div className="w-full h-[100dvh] flex flex-col pt-16">
        <Onboarding
          prompt=""
          onSuccess={() => {
            getCurrentUserQuery.refetch();
          }}
        />
      </div>
    );
  }

  return <>{children}</>;
}

export function SkillsPage() {
  useDocumentTitle("Skills");
  return <BranchAuthGate><AgentFilesBrowser /></BranchAuthGate>;
}

/** The branch page: the branch's overview, where the header's Chats (n) leads. */
export function BranchOverviewPage() {
  const params = useParams() as { projectId: string; branchName: string };
  // The branch page is the branch's own: it names the tab.
  useDocumentTitle(params.branchName);
  return (
    <BranchAuthGate>
      <BranchPage key={`${params.projectId}:${params.branchName}`} projectId={params.projectId} branchName={params.branchName} />
    </BranchAuthGate>
  );
}

export function BranchCodePage() {
  const params = useParams() as { projectId: string; branchName: string };
  useDocumentTitle("Code");
  // A branch the project doesn't have has no files to read.
  const absent = useAbsentBranch(params.projectId, params.branchName);
  // The address names the open file (`?path=`) and the lines a link marked (`&lines=`), so that a chat's Code panel
  // expands to them, and Back and a reload return to them; choosing another file replaces them, without a history entry.
  const searchStr = useLocation().searchStr;
  const path = useMemo(() => new URLSearchParams(searchStr).get(CODE_PATH_PARAM), [searchStr]);
  const lines = useMemo(() => parseCodeLines(new URLSearchParams(searchStr).get(CODE_LINES_PARAM)), [searchStr]);
  const anchor = useMemo(() => new URLSearchParams(searchStr).get(CODE_SECTION_PARAM)?.trim() || null, [searchStr]);
  const onPlaceChange = useCallback(
    (next: CodePlace) =>
      replaceAddress(
        addressWith({
          [CODE_PATH_PARAM]: codeAddressPath(next.path),
          [CODE_LINES_PARAM]: next.lines ? formatCodeLines(next.lines) : null,
          [CODE_SECTION_PARAM]: next.anchor ?? null,
        }),
      ),
    [],
  );

  return (
    <BranchAuthGate>
      {/* Under the branch header, the viewer takes the rest of the page. */}
      <div className="flex min-h-0 flex-1 flex-col">
        {absent === undefined ? (
          <RouteLoadingFallback />
        ) : absent ? (
          <AbsentBranchNotice projectId={params.projectId} branchName={params.branchName} feature="files" />
        ) : (
          <BranchCodeViewer projectId={params.projectId} branchName={params.branchName} path={path} lines={lines} anchor={anchor} onPlaceChange={onPlaceChange} />
        )}
      </div>
    </BranchAuthGate>
  );
}

/**
 * The chat a Shell page's address names (`?session=`: a chat's Shell link, and its terminal's Expand), whose shell the
 * page then attaches on the chat's worker, as the chat's panel does. Only a chat of the user's own on this project
 * and branch: for any other id (an address edited by hand) the parameter is dropped and the page opens its own
 * shell, as without it. `loading` while the branch's sessions and the chat are read, so that no shell opens first.
 */
function useChatShell(projectId: string, branchName: string): { status: "none" } | { status: "loading" } | { status: "ready"; sessionId: string; workerLabel: string } {
  const searchStr = useLocation().searchStr;
  const linked = useMemo(() => linkedShellSession(searchStr), [searchStr]);
  const sessions = useBranchSessions(projectId, branchName);
  const own = !linked ? false : sessions.loaded ? sessions.own.some((chat) => chat.id === linked) : undefined;
  const chatQuery = api.getChatSession.useQuery(chatSessionQueryOptions(linked ?? "", { enabled: own === true }));
  const chat = chatQuery.data?.status === 200 ? chatQuery.data.payload : undefined;
  const valid =
    own === true && chat?.target.type === "project" && chat.target.projectId === projectId && chat.target.branchName === branchName && !!chat.workerLabel;
  const settled = own === false || (own === true && (chat !== undefined || chatQuery.isError));
  useEffect(() => {
    if (linked && settled && !valid) replaceAddress(addressWith({ [SHELL_SESSION_PARAM]: null }));
  }, [linked, settled, valid]);
  if (!linked) return { status: "none" };
  if (!settled) return { status: "loading" };
  return valid && chat?.workerLabel ? { status: "ready", sessionId: linked, workerLabel: chat.workerLabel } : { status: "none" };
}

/** Once the page shows the running shell its address names, the address stops naming it. */
const forgetLinkedTerminal = () => replaceAddress(addressWith({ [SHELL_TERMINAL_PARAM]: null }));

export function BranchShellPage() {
  const params = useParams() as { projectId: string; branchName: string };
  const linkedTerminal = linkedShellTerminal(usePageLocation()?.searchStr ?? "");
  // An archived branch has no checkout on any worker, so no shell, and nor has
  // a branch the project doesn't have; no terminal starts before the branch
  // list and the archive say which it is.
  const archived = useArchivedBranch(params.projectId, params.branchName);
  const absent = useAbsentBranch(params.projectId, params.branchName);
  const chatShell = useChatShell(params.projectId, params.branchName);
  useDocumentTitle("Shell");

  if (archived === undefined || absent === undefined || chatShell.status === "loading")
    return (
      <BranchAuthGate>
        <ShellPageFrame>
          <ShellLoading />
        </ShellPageFrame>
      </BranchAuthGate>
    );
  if (archived)
    return (
      <BranchAuthGate>
        <ArchivedBranchPageNotice projectId={params.projectId} branchName={params.branchName} branch={archived} feature="Shell" />
      </BranchAuthGate>
    );
  if (absent)
    return (
      <BranchAuthGate>
        <AbsentBranchNotice projectId={params.projectId} branchName={params.branchName} feature="shell" />
      </BranchAuthGate>
    );
  const chat = chatShell.status === "ready" ? chatShell : null;
  return (
    <BranchAuthGate>
      {/* Keyed by the branch: another branch's Shell page starts from its own choice, not this one's. */}
      <BranchWorkerGate
        key={JSON.stringify([params.projectId, params.branchName])}
        projectId={params.projectId}
        branchName={params.branchName}
        linkedWorker={chat?.workerLabel}
        // Another worker chosen: the page's own shell there, and the address stops naming the chat.
        onSelected={(label) => {
          if (chat && label !== chat.workerLabel) replaceAddress(addressWith({ [SHELL_SESSION_PARAM]: null }));
        }}
      >
        {(workerLabel) => {
          const sessionId = chat && workerLabel === chat.workerLabel ? chat.sessionId : undefined;
          return (
            <ShellView
              key={sessionId ?? ""}
              projectId={params.projectId}
              branchName={params.branchName}
              workerLabel={workerLabel}
              sessionId={sessionId}
              terminalId={linkedTerminal}
              onTerminalTaken={forgetLinkedTerminal}
            />
          );
        }}
      </BranchWorkerGate>
    </BranchAuthGate>
  );
}

export function BranchGitPage() {
  const params = useParams() as { projectId: string; branchName: string };
  useDocumentTitle("Git");
  // An archived branch's history and archived changes are read-only: no Commit, Push or Pull. A branch the project
  // doesn't have has neither.
  const archived = useArchivedBranch(params.projectId, params.branchName);
  const absent = useAbsentBranch(params.projectId, params.branchName);

  return (
    <BranchAuthGate>
      <main aria-label="Git status" className="flex h-full min-h-0 w-full flex-1 flex-col overflow-hidden">
        {archived === undefined || absent === undefined ? (
          <RouteLoadingFallback />
        ) : absent ? (
          <AbsentBranchNotice projectId={params.projectId} branchName={params.branchName} feature="git history or changes" />
        ) : (
          <RepositoryDiffPanel projectId={params.projectId} branchName={params.branchName} readOnly={!!archived} />
        )}
      </main>
    </BranchAuthGate>
  );
}

/** The branch's settings: an overview, or the section `$section` names. */
export function BranchSettingsPage() {
  const params = useParams() as { projectId: string; branchName: string; section?: string };
  // Until the view comes, which names its section.
  useDocumentTitle("Branch settings");
  const absent = useAbsentBranch(params.projectId, params.branchName);

  return (
    <BranchAuthGate>
      {absent === undefined ? (
        <RouteLoadingFallback />
      ) : absent ? (
        <AbsentBranchNotice projectId={params.projectId} branchName={params.branchName} feature="settings" />
      ) : (
        <BranchSettingsView projectId={params.projectId} branchName={params.branchName} section={params.section} />
      )}
    </BranchAuthGate>
  );
}
