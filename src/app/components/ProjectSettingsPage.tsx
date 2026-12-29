import { useDocumentTitle } from "@/app/document-title";
import { Link } from "@richie-router/react";
import { ChevronLeft, ChevronRight, FileLock2, GitBranch, GitCommitHorizontal, KeyRound, Link2, Pencil, Sparkles, type LucideIcon } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { useBackLeadsTo } from "@/app/navigation/use-app-history";
import { DocsLink, ErrorState, LoadingState, SettingsCard, TOUCH_BUTTON, type DocsTarget } from "@/app/settings/settings-ui";
import { cn } from "@/lib/utils";
import { EnvSettingsPanel } from "@/project/components/EnvSettingsPanel";
import { AiProviderOverridePanel } from "./AiProviderOverridePanel";
import { LaunchDefaultsSettings, ProjectRenameSettings, RepositorySettingsPanel } from "./ProjectSettingsPanels";
import { gitProviderDescriptor, useGitProviders } from "@/app/git-providers/git-providers";
import { ProjectGitSettings } from "./ProjectGitSettings";
import { formatGitIdentity } from "./GitIdentitySettings";
import { ProjectInstructionsPanel } from "./ProjectInstructionsPanel";
import { useAccount } from "@/app/account-scope";

type SectionId = "instructions" | "ai-provider" | "launch-links" | "general" | "repository" | "git-identity" | "environment";
type Section = { id: SectionId; title: string; summary: string; description: string; icon: LucideIcon; docs?: DocsTarget };
const GROUPS: { title: string; pages: Section[] }[] = [
  {
    title: "Agents",
    pages: [
      {
        id: "instructions",
        title: "Instructions",
        summary: "Private AGENTS.md",
        description: "A private AGENTS.md for every chat in this project: what its agents need but its repository must not hold. It is never committed.",
        icon: FileLock2,
        docs: { page: "platform/agent-instructions-and-skills", anchor: "private-project-instructions" },
      },
      {
        id: "ai-provider",
        title: "AI provider",
        summary: "Choose a provider for your runs",
        description: "Use a project-specific provider for your own runs in this project.",
        icon: Sparkles,
      },
      {
        id: "launch-links",
        title: "Launch links",
        summary: "Default model and worker",
        description: "Choose defaults for launch links that don't specify a model or worker.",
        icon: Link2,
        docs: { page: "platform/launch-links" },
      },
    ],
  },
  {
    title: "Project",
    pages: [
      {
        id: "general",
        title: "General",
        summary: "Rename project and checkout path",
        description: "Change this project's name, and its checkout folder on every worker.",
        icon: Pencil,
      },
      {
        id: "repository",
        title: "Repository",
        summary: "Connect and manage a Git remote",
        description: "Connect a remote for Pull, Push and reviews.",
        icon: GitBranch,
        docs: { page: "platform/git-remotes", anchor: "project-settings" },
      },
      {
        id: "git-identity",
        title: "Git identity",
        summary: "Your account's identity",
        description: "Choose who this project's commits are authored and committed by, and whom they credit.",
        icon: GitCommitHorizontal,
        docs: { page: "platform/shell-environment", anchor: "git-identity-and-attribution" },
      },
      {
        id: "environment",
        title: "Environment variables",
        summary: "Shared configuration and secrets",
        description: "Shared securely by every branch and chat in this project.",
        icon: KeyRound,
        docs: { page: "platform/shell-environment", anchor: "project-environment-variables" },
      },
    ],
  },
];
const SECTIONS = GROUPS.flatMap((group) => group.pages);
/** What a team's own project has of them, for its admins: whoever writes in its chats brings their own models and their
 * own name on the commits. */
const TEAM_SECTIONS: readonly SectionId[] = ["general", "repository", "environment"];
const TEAM_GROUPS = GROUPS.map((group) => ({ ...group, pages: group.pages.filter((page) => TEAM_SECTIONS.includes(page.id)) })).filter((group) => group.pages.length);

/**
 * The project's Settings: under the project's header, whose Settings view it is, the
 * index of the sections, and a section's page with the way back to the index (the same index → detail navigation as
 * account settings), which a phone leaves out where the header's leads there; only the open panel mounts. It scrolls in
 * its own scroller under the header.
 */
export function ProjectSettingsPage({ projectId, section }: { projectId: string; section?: string }) {
  const { team } = useAccount();
  const groups = team ? TEAM_GROUPS : GROUPS;
  const page = SECTIONS.find((item) => item.id === section && groups.some((group) => group.pages.includes(item)));
  const query = api.getProject.useQuery({
    queryKey: ["getProject", projectId],
    queryData: { params: { id: projectId } },
  });
  const project = query.data?.status === 200 ? query.data.payload : null;
  const providers = useGitProviders();

  useDocumentTitle(page?.title ?? "Project settings");
  const backShown = useBackLeadsTo(resolveRoutePath(APP_ROUTE_PATHS.projectSettings, { projectId }) ?? "/");

  const body = () => {
    if (query.isLoading) return <LoadingState label="Loading project settings…" />;
    if (!project)
      return (
        <ErrorState
          message={apiErrorMessage(query.error, "Project not found or you do not have access to it.")}
          onRetry={() => void query.refetch()}
        />
      );
    if (team && team.role !== "admin") return <p className="text-sm text-muted-foreground">An admin of {team.name} sets up this project.</p>;
    const summary = (item: Section) => {
      if (item.id === "general") return project.slug;
      if (item.id === "git-identity") return project.gitIdentity ? formatGitIdentity(project.gitIdentity) : item.summary;
      if (item.id === "repository") {
        const remote = project.repositoryConnectionSummary;
        const provider = remote.connected && remote.provider ? gitProviderDescriptor(providers, remote.provider) : null;
        return provider ? `${provider.remoteNoun} connected` : remote.connected ? "Remote connected" : item.summary;
      }
      return item.summary;
    };
    // The index: the header names the project and marks Settings, so its heading is for assistive technology.
    if (!section)
      return (
        <>
          <h1 id="project-settings-heading" className="sr-only">
            Project settings
          </h1>
          {groups.map((group) => (
            <section key={group.title} aria-label={group.title} className="space-y-2">
              <h2 className="px-1 text-sm font-medium text-muted-foreground">{group.title}</h2>
              <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                {group.pages.map((item) => (
                  <li key={item.id}>
                    <Link
                      to={APP_ROUTE_PATHS.projectSettingsSection}
                      params={{ projectId, section: item.id }}
                      className="flex min-h-16 min-w-0 items-center gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                    >
                      <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                        <item.icon className="size-4" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-sm font-medium">{item.title}</span>
                        <span className="block text-xs text-muted-foreground">{summary(item)}</span>
                      </span>
                      <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </>
      );
    // A section: the way back to the index, its title and what it is for, then its panel.
    return (
      <>
        <header className="space-y-2">
          {backShown ? null : (
            <Link
              to={APP_ROUTE_PATHS.projectSettings}
              params={{ projectId }}
              className={cn(TOUCH_BUTTON, "-ml-2 inline-flex items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground")}
            >
              <ChevronLeft aria-hidden className="size-4" /> Settings
            </Link>
          )}
          <h1 id="project-settings-heading" className="text-2xl font-semibold tracking-tight">
            {page?.title ?? "Section not found"}
          </h1>
          {page ? (
            <p className="text-sm text-muted-foreground">
              {page.description}
              {page.docs ? (
                <>
                  {" "}
                  <DocsLink {...page.docs} topic={page.title} />
                </>
              ) : null}
            </p>
          ) : null}
        </header>
        {page ? (
          <div key={`${projectId}:${page.id}`}>
            {page.id === "instructions" ? <ProjectInstructionsPanel project={{ id: String(project.id), slug: project.slug }} /> : null}
            {page.id === "ai-provider" ? <AiProviderOverridePanel scope="project" projectId={projectId} framed={false} /> : null}
            {page.id === "general" ? (
              <SettingsCard>
                <ProjectRenameSettings project={project} />
              </SettingsCard>
            ) : null}
            {page.id === "repository" ? <RepositorySettingsPanel projectId={projectId} /> : null}
            {page.id === "git-identity" ? <ProjectGitSettings project={project} /> : null}
            {page.id === "launch-links" ? <LaunchDefaultsSettings project={project} /> : null}
            {page.id === "environment" ? <EnvSettingsPanel projectId={projectId} /> : null}
          </div>
        ) : null}
      </>
    );
  };

  return (
    <main className="min-h-0 flex-1 overflow-y-auto overscroll-contain" aria-labelledby="project-settings-heading">
      <div className="mx-auto w-full min-w-0 max-w-3xl space-y-6 px-4 pt-6 pb-16 [overflow-wrap:anywhere] sm:px-8 sm:pt-8">{body()}</div>
    </main>
  );
}
