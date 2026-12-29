/**
 * A branch's settings: an overview and focused section pages, with the
 * same index → detail navigation as project and account settings. The
 * branch's instructions and skills moved here from the sidebar's Agents link;
 * the AI provider override was the whole page before.
 *
 * The same view is the Settings page and the Settings panel beside a chat: it lays
 * out by its own width, not the window's, so that at a panel's 360 px it has the phone's shape (the overview, a
 * section with the way back to it) and beside the chat at a wide window the page's (its sections listed beside). On a
 * phone, whose every page and modal has the way back at its top, these links up show only where it leads elsewhere.
 * In the panel (`onOpenSection`) a section opens in the panel and the chat's address keeps it, and the overview leaves
 * out its title, which the panel's head says.
 */
import { type ReactNode } from "react";
import { useDocumentTitle } from "@/app/document-title";
import { Link } from "@richie-router/react";
import { BookOpen, ChevronLeft, ChevronRight, GitBranch, LayoutGrid, Sparkles, type LucideIcon } from "lucide-react";
import { api } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { useAccount } from "@/app/account-scope";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { branchViewHref } from "@/app/branch/branch-views";
import { useBackLeadsTo } from "@/app/navigation/use-app-history";
import { useSidebarLayout } from "@/app/components/use-sidebar-layout";
import { DocsLink, ErrorState, LoadingState, TOUCH_BUTTON, type DocsTarget } from "@/app/settings/settings-ui";
import { ArchivedBranchPageNotice } from "@/app/archive/archived-branch-notices";
import { useArchivedBranch } from "@/app/archive/use-archive";
import { cn } from "@/lib/utils";
import { BranchAgentFiles } from "@/project/components/AgentFilesBrowser";
import { AiProviderOverridePanel } from "./AiProviderOverridePanel";

type SectionId = "instructions" | "ai-provider";
type Section = { id: SectionId; title: string; summary: string; description: string; icon: LucideIcon; docs?: DocsTarget };
const GROUPS: { title: string; pages: Section[] }[] = [
  {
    title: "Agents",
    pages: [
      {
        id: "instructions",
        title: "Instructions & skills",
        summary: "AGENTS.md files and skills on this branch",
        description: "What agents on this branch read. The closest AGENTS.md wins; your request always takes precedence.",
        icon: BookOpen,
        docs: { page: "platform/agent-instructions-and-skills" },
      },
      {
        id: "ai-provider",
        title: "AI provider",
        summary: "Choose a provider for your runs",
        description: "Use a branch-specific provider for your own runs on this branch.",
        icon: Sparkles,
      },
    ],
  },
];
const SECTIONS = GROUPS.flatMap((group) => group.pages);

const NAV_LINK = "flex w-full items-center gap-2.5 rounded-md px-2.5 py-2 text-left text-sm transition-colors";
const NAV_LINK_ACTIVE = "bg-muted font-medium";
const NAV_LINK_IDLE = "text-muted-foreground hover:bg-muted/60 hover:text-foreground";
/** Where the view is at least 48rem wide its sections are listed beside the open one (`@min-[48rem]/settings`, written
 * out where it applies, so that Tailwind sees it); narrower, a section has the way back to the overview instead. */
const BACK_LINK = cn(TOUCH_BUTTON, "-ml-2 inline-flex items-center gap-1 rounded-md px-2 text-sm text-muted-foreground hover:text-foreground @min-[48rem]/settings:hidden");

/**
 * A link to the overview (`section` null) or to a section: the page's address on the Settings page; in a panel
 * (`onOpen`), a button that opens it there.
 */
function SectionLink({
  projectId,
  branchName,
  section,
  onOpen,
  className,
  current,
  children,
}: {
  projectId: string;
  branchName: string;
  section: SectionId | null;
  onOpen?: (section: SectionId | null) => void;
  className: string;
  current?: boolean;
  children: ReactNode;
}) {
  if (onOpen)
    return (
      <button type="button" aria-current={current ? "page" : undefined} onClick={() => onOpen(section)} className={cn("cursor-pointer", className)}>
        {children}
      </button>
    );
  return section ? (
    <Link to={APP_ROUTE_PATHS.branchSettingsSection} params={{ projectId, branchName, section }} aria-current={current ? "page" : undefined} className={className}>
      {children}
    </Link>
  ) : (
    <Link to={APP_ROUTE_PATHS.branchSettings} params={{ projectId, branchName }} aria-current={current ? "page" : undefined} className={className}>
      {children}
    </Link>
  );
}

/** Only the open section mounts. The view scrolls in place: branch routes keep a fixed viewport, and so does a panel. */
export function BranchSettingsPage({
  projectId,
  branchName,
  section,
  onOpenSection,
  overviewHref = branchViewHref("settings", { projectId, branchName }),
}: {
  projectId: string;
  branchName: string;
  section?: string;
  /** In a panel beside a chat: opens a section, or the overview, in the panel. */
  onOpenSection?: (section: string | null) => void;
  /** The overview's address: its page's, or in a panel the chat's with it open. */
  overviewHref?: string;
}) {
  const page = SECTIONS.find((item) => item.id === section);
  const inPanel = !!onOpenSection;
  const phone = useSidebarLayout() === "phone";
  const inModal = inPanel && phone;
  const projectHref = resolveRoutePath(APP_ROUTE_PATHS.projectSettings, { projectId }) ?? "/";
  const backShown = useBackLeadsTo(section ? overviewHref : projectHref);
  const query = api.getProject.useQuery({
    queryKey: ["getProject", projectId],
    queryData: { params: { id: projectId } },
  });
  const project = query.data?.status === 200 ? query.data.payload : null;
  const { team } = useAccount();

  // The page names the tab; a panel leaves the chat's name.
  useDocumentTitle(page?.title ?? "Branch settings", { enabled: !inPanel });

  const link = { projectId, branchName, onOpen: onOpenSection };

  return (
    <div className="@container/settings min-h-0 flex-1 overflow-y-auto overscroll-contain">
      <div className="px-4 py-6 @min-[40rem]/settings:px-8 @min-[40rem]/settings:py-8">
        {query.isLoading ? (
          <LoadingState label="Loading branch settings…" />
        ) : !project ? (
          <ErrorState
            message={apiErrorMessage(query.error, "Project not found or you do not have access to it.")}
            onRetry={() => void query.refetch()}
          />
        ) : team ? (
          // No view offers it there: whoever writes in a team's chats brings their own models.
          <p className="text-sm text-muted-foreground">Branches of {team.name}'s projects have no settings.</p>
        ) : (
          <div className="mx-auto flex w-full min-w-0 max-w-6xl gap-8 [overflow-wrap:anywhere] @min-[48rem]/settings:py-2">
            <nav aria-label="Branch settings" className="sticky top-6 hidden w-48 shrink-0 self-start @min-[48rem]/settings:block @min-[64rem]/settings:w-52">
              <Link
                to={APP_ROUTE_PATHS.projectSettings}
                params={{ projectId }}
                className="mb-5 flex items-center gap-1 px-2 text-sm text-muted-foreground hover:text-foreground"
              >
                <ChevronLeft aria-hidden className="size-4" /> Project settings
              </Link>
              <p className="truncate px-2 text-sm font-semibold" title={branchName}>
                {branchName}
              </p>
              <p className="mb-4 truncate px-2 text-xs text-muted-foreground" title={project.slug}>
                {project.slug}
              </p>
              <SectionLink {...link} section={null} current={!section} className={cn("mb-5", NAV_LINK, !section ? NAV_LINK_ACTIVE : NAV_LINK_IDLE)}>
                <LayoutGrid aria-hidden className="size-4 shrink-0" /> Overview
              </SectionLink>
              <div className="space-y-5">
                {GROUPS.map((group) => (
                  <div key={group.title} className="space-y-1">
                    <p className="px-2.5 text-xs font-medium uppercase tracking-wide text-muted-foreground/80">{group.title}</p>
                    {group.pages.map((item) => (
                      <SectionLink key={item.id} {...link} section={item.id} current={page?.id === item.id} className={cn(NAV_LINK, page?.id === item.id ? NAV_LINK_ACTIVE : NAV_LINK_IDLE)}>
                        <item.icon aria-hidden className="size-4 shrink-0" />
                        <span>{item.title}</span>
                      </SectionLink>
                    ))}
                  </div>
                ))}
              </div>
            </nav>

            <main className="min-w-0 flex-1 space-y-6 pb-16 @min-[48rem]/settings:max-w-3xl">
              <header className="space-y-2">
                {backShown ? null : section ? (
                  <SectionLink {...link} section={null} className={BACK_LINK}>
                    <ChevronLeft aria-hidden className="size-4" /> Branch settings
                  </SectionLink>
                ) : (
                  <Link to={APP_ROUTE_PATHS.projectSettings} params={{ projectId }} className={BACK_LINK}>
                    {/* In a phone's modal it opens a page over the chat: a way on, not back. */}
                    {inModal ? null : <ChevronLeft aria-hidden className="size-4" />} Project settings
                    {inModal ? <ChevronRight aria-hidden className="size-4" /> : null}
                  </Link>
                )}
                {section ? (
                  <p className="truncate text-sm text-muted-foreground @min-[48rem]/settings:hidden" title={`${project.slug} · ${branchName}`}>
                    {project.slug} · {branchName}
                  </p>
                ) : null}
                {/* Beside a chat the panel's head names the view: the overview's own title would repeat it. */}
                {inPanel && !section ? null : (
                  <h1 className="text-2xl font-semibold tracking-tight">{page?.title ?? (section ? "Section not found" : "Branch settings")}</h1>
                )}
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
                ) : !section ? (
                  <p className="text-sm text-muted-foreground">Choose what you'd like to manage for this branch.</p>
                ) : null}
              </header>

              {!section ? (
                <>
                  <div className="flex min-w-0 items-center gap-3 rounded-xl border bg-card p-4">
                    <span aria-hidden className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-muted">
                      <GitBranch className="size-5" />
                    </span>
                    <div className="min-w-0">
                      <p className="break-words font-semibold">{branchName}</p>
                      <p className="break-words text-xs text-muted-foreground">Branch of {project.slug}</p>
                    </div>
                  </div>
                  <div className="space-y-6">
                    {GROUPS.map((group) => (
                      <section key={group.title} aria-label={group.title} className="space-y-2">
                        <h2 className="px-1 text-sm font-medium text-muted-foreground">{group.title}</h2>
                        <ul className="divide-y overflow-hidden rounded-xl border bg-card">
                          {group.pages.map((item) => (
                            <li key={item.id}>
                              <SectionLink
                                {...link}
                                section={item.id}
                                className="flex min-h-16 w-full min-w-0 items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none"
                              >
                                <span aria-hidden className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted">
                                  <item.icon className="size-4" />
                                </span>
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-medium">{item.title}</span>
                                  <span className="block text-xs text-muted-foreground">{item.summary}</span>
                                </span>
                                <ChevronRight aria-hidden className="size-4 shrink-0 text-muted-foreground/60" />
                              </SectionLink>
                            </li>
                          ))}
                        </ul>
                      </section>
                    ))}
                  </div>
                </>
              ) : !page ? (
                <SectionLink {...link} section={null} className="text-sm text-primary underline">
                  Back to branch settings
                </SectionLink>
              ) : (
                <div key={`${projectId}:${branchName}:${page.id}`}>
                  {page.id === "instructions" ? <BranchInstructions projectId={projectId} branchName={branchName} /> : null}
                  {page.id === "ai-provider" ? (
                    <AiProviderOverridePanel scope="branch" projectId={projectId} branchName={branchName} framed={false} />
                  ) : null}
                </div>
              )}
            </main>
          </div>
        )}
      </div>
    </div>
  );
}

/** The Instructions & skills section. An archived branch has no checkout to read them from: they are in its files,
 * readable in Code. */
function BranchInstructions({ projectId, branchName }: { projectId: string; branchName: string }) {
  const archived = useArchivedBranch(projectId, branchName);
  if (archived === undefined) return <LoadingState label="Loading instructions and skills…" />;
  if (archived) return <ArchivedBranchPageNotice projectId={projectId} branchName={branchName} branch={archived} feature="agent instructions" />;
  return <BranchAgentFiles projectId={projectId} branchName={branchName} />;
}
