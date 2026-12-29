/**
 * A team project's `+`: New chat in a repository the user reads teammates'
 * sessions on and has no project for. A session of the user's starts in a project of theirs, so the dialog first adds
 * the repository as one, as the launch dialog adds a link's: `resolveLaunchRemote` looks the repository up among the
 * user's projects and their git providers, and offers it from the user's GitHub (imported under a suggested name;
 * Connect GitHub first when they haven't) or as an HTTPS or SSH remote with its setup (`AddCandidateProject`); New
 * project has the other ways. Once its repository is imported, New Chat opens with the project chosen, and the team
 * project's group in the sidebar becomes the project's, in its place, with the teammates' sessions in it. A project of
 * the user's that has the repository already (an archived one, or one the list doesn't show yet) is offered instead,
 * and a teammate's project without a remote can't be added: the dialog says so.
 *
 * It lives in the app's shell (TeamProjectDialogHost), not in the row that opens it, which leaves the list as soon as
 * the project exists.
 */
import { useCallback, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { ArchiveRestore, Loader2, Plus } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { chooseNewChatSelection } from "@/app/chat/new-chat-selection";
import { useProjectCreation } from "@/app/project-creation";
import { carrySidebarPosition, projectOrderScope } from "@/app/components/SidebarOrdering";
import { folderOfProjectNow, refreshProjectFolders } from "@/app/folders/folders";
import { AddCandidateProject } from "@/app/git-providers/remote-candidate";
import type { AddedProject } from "@/app/git-providers/add-remote-project";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { gitProviderPieces } from "@/app/git-providers/registry";
import { teamProjectGroupKey, teamRepositoryLabel, teamRepositoryRemoteUrl } from "../../../shared/teams";
import { PRODUCT_NAME } from "@/app/product-name";

export type TeamProjectDialogRequest = {
  /** The team project's repository key: its identifying remote, or `~owner/project` for a project without one. */
  repositoryKey: string;
  /** The name its row shows. */
  label: string;
  /** The names of the teams that list its sessions. */
  teams: readonly string[];
};

type DialogState = { id: number; request: TeamProjectDialogRequest; open: boolean } | null;
let dialog: DialogState = null;
let serial = 0;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((listener) => listener());
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
const snapshot = () => dialog;

/** Opens the dialog for a team project; one at a time, each request a fresh one. */
export function openTeamProjectDialog(request: TeamProjectDialogRequest) {
  dialog = { id: ++serial, request, open: true };
  emit();
}

function closeTeamProjectDialog(id: number) {
  if (dialog?.id !== id || !dialog.open) return;
  dialog = { ...dialog, open: false };
  emit();
  // It goes once its closing animation ran.
  window.setTimeout(() => {
    if (dialog?.id !== id || dialog.open) return;
    dialog = null;
    emit();
  }, 300);
}

/** Mounted once in the app's shell, inside the providers its dialog uses (project creation, the archive dialogs). */
export function TeamProjectDialogHost() {
  const current = useSyncExternalStore(subscribe, snapshot, snapshot);
  if (!current) return null;
  const { id } = current;
  return <TeamProjectDialog key={id} request={current.request} open={current.open} onClose={() => closeTeamProjectDialog(id)} />;
}

/** `Acme's`, `Acme's and Beta's`. */
function possessive(names: readonly string[]): string {
  const owned = names.map((name) => `${name}'s`);
  return owned.length > 1 ? `${owned.slice(0, -1).join(", ")} and ${owned.at(-1)}` : (owned[0] ?? "your teammates'");
}

function TeamProjectDialog({ request, open, onClose }: { request: TeamProjectDialogRequest; open: boolean; onClose: () => void }) {
  const navigate = useNavigate();
  const openArchiveDialog = useArchiveDialogs();
  const { jobs, dismiss } = useProjectCreation();
  const repository = teamRepositoryLabel(request.repositoryKey);
  const url = teamRepositoryRemoteUrl(request.repositoryKey);
  const resolve = api.resolveLaunchRemote.useQuery({
    queryKey: ["resolveLaunchRemote", url ?? ""],
    queryData: { query: { url: url ?? "" } },
    enabled: Boolean(url),
    retry: false,
    // What the user has and can see changes: a project added or archived since, access granted on GitHub.
    staleTime: 0,
  });
  const resolved = resolve.data?.status === 200 ? resolve.data.payload : null;
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  // The user's own: a team's own projects have names of their own.
  const projects = useMemo(() => (projectsQuery.data?.status === 200 ? projectsQuery.data.payload.filter((project) => !project.team) : []), [projectsQuery.data]);
  const takenSlugs = useMemo(() => projects.map((project) => project.slug), [projects]);
  const existing = resolved?.project ?? null;
  const archived = Boolean(existing && projects.find((project) => project.id === existing.id)?.archive);
  // The provider with repositories that serves the repository's host (GitHub's github.com), when the user hasn't
  // connected to it: it can't look the repository up ("Reconnect GitHub…"), and connecting is what to do.
  const { providers, connected } = useGitProviders();
  const host = url ? request.repositoryKey.slice(0, request.repositoryKey.indexOf("/")) : null;
  const unconnected = host ? ((providers ?? []).find((provider) => provider.host === host && provider.repositories && provider.connects && !connected(provider.id)) ?? null) : null;
  const Connect = unconnected ? gitProviderPieces(unconnected.id).Connect : undefined;

  const latest = useRef({ navigate, jobs, dismiss, onClose, repositoryKey: request.repositoryKey });
  latest.current = { navigate, jobs, dismiss, onClose, repositoryKey: request.repositoryKey };
  const started = useRef(false);
  /** New Chat in the project, chosen, as the `+` of a project of the user's opens it. `added`: the dialog added the
   * project, which takes the team project's place in a list ordered by hand, as its group takes the team project's and its
   * folder is that one's. */
  const startChat = useCallback((project: AddedProject, added = true) => {
    if (started.current) return;
    started.current = true;
    const { navigate, jobs, dismiss, onClose, repositoryKey } = latest.current;
    if (added) {
      const group = teamProjectGroupKey(repositoryKey);
      const folder = folderOfProjectNow(group) ?? folderOfProjectNow(project.id);
      void carrySidebarPosition(projectOrderScope(folder), group, project.id).catch(console.error);
      void refreshProjectFolders();
    }
    void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
    // New Chat shows the project: its creation's notice has nothing more to say.
    const job = jobs.find((item) => item.status === "ready" && item.projectId === project.id);
    if (job) dismiss(job.id);
    chooseNewChatSelection({ projectId: project.id, branchName: "" });
    onClose();
    void navigate({ to: APP_ROUTE_PATHS.newChat });
  }, []);

  const name = <span className="font-medium text-foreground">{request.label}</span>;
  // Once the form added the project, its setup says what follows: the other ways to add it no longer apply.
  const [added, setAdded] = useState(false);
  const onCreated = useCallback(() => setAdded(true), []);
  const repo = <span className="break-all font-mono text-xs text-foreground">{repository}</span>;
  const owner = request.repositoryKey.startsWith("~") ? (request.repositoryKey.slice(1).split("/")[0] ?? null) : null;
  return (
    <Dialog open={open} onOpenChange={(next) => (next ? undefined : onClose())}>
      <DialogContent className="max-h-[90dvh] max-w-lg overflow-y-auto">
        <DialogHeader>
          <DialogTitle>New chat in {request.label}</DialogTitle>
          <DialogDescription>
            {!url ? (
              <>
                {name} is {owner ? `${owner}'s` : "a teammate's"} project without a remote: its code is only in that project in {PRODUCT_NAME}, so you can&apos;t
                add it to your projects. Ask {owner ?? "them"} to connect a remote to it in its settings; then you can add the repository here and start chats on it.
              </>
            ) : existing ? (
              archived ? (
                <>Your project {existing.slug}, which you archived, has {repo}. Unarchive it to start chats there.</>
              ) : (
                <>
                  You have {repo} as a project already: {existing.slug}.
                  {existing.connected ? null : " Its remote isn't connected yet: New chat shows how its setup stands."}
                </>
              )
            ) : (
              <>
                To start a chat on {repo}, add it as a project of yours. New chat then opens in the project, and {possessive(request.teams)} chats on the
                repository show there, with yours.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {!url ? null : resolve.isLoading ? (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            Looking for {repository}…
          </p>
        ) : resolve.error ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">{apiErrorMessage(resolve.error, "The repository could not be looked up.")}</p>
            <Button size="sm" variant="outline" onClick={() => void resolve.refetch()}>Retry</Button>
          </div>
        ) : existing ? (
          archived ? (
            <Button size="sm" className="w-fit" onClick={() => {
              onClose();
              openArchiveDialog({ kind: "unarchive-project", project: { id: existing.id, slug: existing.slug } });
            }}>
              <ArchiveRestore className="mr-1 size-4" />
              Unarchive {existing.slug}…
            </Button>
          ) : (
            <Button size="sm" className="w-fit" onClick={() => startChat(existing, false)}>
              <Plus className="mr-1 size-4" />
              New chat in {existing.slug}
            </Button>
          )
        ) : resolved ? (
          <div className="space-y-3">
            {unconnected && !resolved.candidate ? (
              <div className="space-y-2 rounded-md border border-dashed p-3">
                <p className="text-sm">
                  Connect {unconnected.name} first: {PRODUCT_NAME} adds the repository from your {unconnected.name} account. You come back to this page;
                  then use <span className="font-medium">+</span> again.
                </p>
                {Connect ? <Connect returnTo={location.pathname + location.search} quiet /> : null}
              </div>
            ) : resolved.candidateError ? (
              <p role="alert" className="text-sm text-destructive">{resolved.candidateError}</p>
            ) : null}
            {resolved.candidate ? (
              <AddCandidateProject candidate={resolved.candidate} takenSlugs={takenSlugs} idPrefix="team-project" afterwards="New chat opens in it" onAdded={startChat} onCreated={onCreated} />
            ) : null}
            {added ? null : (
              <p className="text-xs text-muted-foreground">
                Or add it another way, with the remote you use, on{" "}
                <Link to={APP_ROUTE_PATHS.newProject} className="font-medium text-foreground underline" onClick={onClose}>New project</Link>.
              </p>
            )}
          </div>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={onClose}>{url && !existing ? "Cancel" : "Close"}</Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
