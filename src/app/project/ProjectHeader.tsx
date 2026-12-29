/**
 * The project's header: one header over the project's pages, Chats,
 * Branches and Settings, in the branch header's style (`src/app/branch/BranchHeader.tsx`): 48 px, beside the sidebar
 * on wide screens and across the top on a phone, mounted by `ProductNavbar` as the branch header is.
 *
 * | Part | What it shows |
 * | --- | --- |
 * | Title | the project's name (`projectDisplayName`) |
 * | Under it | its remote, as host and path (a link to the repository's page where the host's is known), or "No remote"; who reads it ("shared with Acme") |
 * | Right | the views, Chats (where the page opens, as a branch's header has its Chats first), Branches (n) and Settings, as one segmented control; New chat (the New chat page with the project chosen); the menu |
 *
 * The menu has the project's own actions (`useProjectMenu`: Mark all as seen while one of its sessions is unseen, Pin
 * or Unpin, Change icon…, Share…, Archive project…, Delete project…; an archived project's Unarchive project… and Delete project…).
 * Where the header is narrow it folds as the branch header does (`useHeaderFold`): the views show their icons, New
 * chat loses its word, and last the header takes the phone's shape: the name, its line and the menu, which then starts
 * with the views and New chat.
 */
import { useState, type ReactNode } from "react";
import { useLocation } from "@richie-router/react";
import { Check, EllipsisVertical, GitBranch, MessagesSquare, Plus, Settings, type LucideIcon } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import { isArchivedProject } from "@/app/archive/archive-model";
import { HEADER_CHIP, HEADER_CHIP_NEUTRAL } from "@/app/branch/header-chips";
import { SteadyWidth, VIEW_BUTTON, VIEW_MARKED } from "@/app/branch/branch-views";
import { useProject } from "@/app/branch/use-branch-data";
import { HEADER_FOLD, useHeaderFold } from "@/app/branch/use-header-fold";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { APP_ROUTE_PATHS, isRoutePathActive, resolveRoutePath } from "@/app/route-paths";
import { useProjectBranches } from "@/app/sidebar/branch-state";
import { MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { AppLink } from "@/app/teams/team-ui";
import { useProjectMenu, type ProjectMenuTarget } from "./project-actions";
import { projectReadersWords, useProjectReaders, useProjectRemote, type ProjectRemote } from "./project-data";

/** The project's views: its Chats (on every branch, the latest first; the page `/project/<id>` opens), its Branches
 * and its Settings. */
export type ProjectView = "sessions" | "branches" | "settings";

const VIEW_PATHS = {
  sessions: APP_ROUTE_PATHS.projectSessions,
  branches: APP_ROUTE_PATHS.projectBranches,
  settings: APP_ROUTE_PATHS.projectSettings,
} as const satisfies Record<ProjectView, string>;

/** Which of the project's views shows: Settings on its index and its sections, Branches on its page, else Chats. */
export function useProjectView(projectId: string): ProjectView {
  const { pathname } = useLocation();
  if (isRoutePathActive(pathname, APP_ROUTE_PATHS.projectSettings, { projectId }, { fuzzy: true })) return "settings";
  return isRoutePathActive(pathname, APP_ROUTE_PATHS.projectBranches, { projectId }) ? "branches" : "sessions";
}

/** The project's page at a view: `/project/<id>/sessions`, its canonical address, `/project/<id>/branches` or
 * `/project/<id>/settings`. */
export function projectViewHref(projectId: string, view: ProjectView = "sessions"): string {
  return resolveRoutePath(VIEW_PATHS[view], { projectId }) ?? "/";
}

type ViewItem = { id: ProjectView; label: string; count?: number; icon: LucideIcon; href: string };

/** `settings`: whether the user sets the project up: on a team's own, only its admins do. */
function viewItems(projectId: string, branchCount: number | undefined, settings: boolean): ViewItem[] {
  const items: ViewItem[] = [
    { id: "sessions", label: "Chats", icon: MessagesSquare, href: projectViewHref(projectId, "sessions") },
    { id: "branches", label: "Branches", count: branchCount, icon: GitBranch, href: projectViewHref(projectId, "branches") },
    { id: "settings", label: "Settings", icon: Settings, href: projectViewHref(projectId, "settings") },
  ];
  return settings ? items : items.filter((item) => item.id !== "settings");
}

const itemName = (item: ViewItem) => (item.count !== undefined ? `${item.label} (${item.count})` : item.label);

/**
 * The views as the branch header's segmented control (`BranchViews`), each going to its page and the one shown marked.
 * `iconsOnly` where the header is narrow: each keeps its name as its tooltip and accessible name, Branches its count.
 */
function ProjectViews({ projectId, current, branchCount, settings, iconsOnly }: { projectId: string; current: ProjectView; branchCount: number | undefined; settings: boolean; iconsOnly: boolean }) {
  return (
    <nav aria-label="Project views" className="shrink-0">
      <ul className="flex h-7 items-stretch overflow-hidden rounded-lg border border-border">
        {viewItems(projectId, branchCount, settings).map((item) => {
          const Icon = item.icon;
          const marked = current === item.id;
          return (
            <li key={item.id} className="flex [&+li]:border-l [&+li]:border-border">
              <AppLink href={item.href} aria-current={marked ? "page" : undefined} aria-label={itemName(item)} title={itemName(item)} className={cn(VIEW_BUTTON, iconsOnly && "px-2", marked && VIEW_MARKED)}>
                <SteadyWidth>
                  <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                  {iconsOnly ? null : <span>{item.label}</span>}
                  {item.count !== undefined ? (
                    <span className={cn("font-normal tabular-nums", marked ? "text-slate-600 dark:text-slate-300" : "text-muted-foreground")}>{item.count}</span>
                  ) : null}
                </SteadyWidth>
              </AppLink>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The views as the menu's items where the header has no room for them (the phone's shape): the one shown checked. */
function ProjectViewMenuItems({ projectId, current, branchCount, settings }: { projectId: string; current: ProjectView; branchCount: number | undefined; settings: boolean }) {
  return viewItems(projectId, branchCount, settings).map((item) => {
    const Icon = item.icon;
    const shown = current === item.id;
    return (
      <DropdownMenuItem key={item.id} asChild>
        <AppLink href={item.href} aria-current={shown ? "page" : undefined} className="cursor-pointer">
          <Icon />
          <span className={cn("flex min-w-0 flex-1 items-center gap-1.5", shown && "font-medium")}>
            {item.label}
            {item.count !== undefined ? <span className="font-normal tabular-nums text-muted-foreground">{item.count}</span> : null}
          </span>
          {shown ? <Check className="ml-auto" aria-label="Shown" /> : null}
        </AppLink>
      </DropdownMenuItem>
    );
  });
}

type NewChat = { onOpen: () => void; disabledReason?: string };

function NewChatButton({ newChat, short, projectName }: { newChat: NewChat; short: boolean; projectName: string }) {
  const label = `New chat in ${projectName}`;
  return (
    <button
      type="button"
      onClick={newChat.onOpen}
      disabled={!!newChat.disabledReason}
      aria-label={short ? label : undefined}
      title={newChat.disabledReason ?? label}
      className={cn(HEADER_CHIP, HEADER_CHIP_NEUTRAL, "h-7 cursor-pointer text-xs disabled:cursor-not-allowed disabled:opacity-50", short ? "w-7 justify-center px-0" : "px-2.5")}
    >
      <Plus aria-hidden="true" />
      {short ? null : <span>New chat</span>}
    </button>
  );
}

/**
 * The header's menu: where the header has no room for them (`compact`), the views and New chat first; then the
 * project's actions. Each bar renders its own, as the branch header's do; its dialogs stay outside the menu.
 */
function ProjectHeaderMenu({
  project,
  label,
  compact,
  views,
  newChat,
  sharing,
}: {
  project: ProjectMenuTarget;
  label: string;
  compact: boolean;
  views: ReactNode;
  newChat: NewChat;
  /** Who reads it, said under Share… in the phone's shape, whose line may be cut. */
  sharing?: string;
}) {
  const [open, setOpen] = useState(false);
  // Who reads the project, under Share…: the header's line may cut it short, and the phone's shape doesn't show it.
  const menu = useProjectMenu({ project, label, shareHint: sharing });
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={setOpen}
        label={`Actions for project ${label}`}
        sheet={false}
        trigger={
          <button
            type="button"
            aria-label={`Project actions for ${label}`}
            title="Project actions"
            className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-full transition-colors hover:bg-muted/80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
          >
            <EllipsisVertical className="size-5" />
          </button>
        }
      >
        {compact ? (
          <>
            {views}
            <MenuSeparator />
            <MenuItem icon={<Plus />} reason={newChat.disabledReason} onSelect={newChat.onOpen}>
              New chat
            </MenuItem>
            <MenuSeparator />
          </>
        ) : null}
        {/* The desktop app: the project's folder on this computer. */}
        {menu.local ? (
          <>
            {menu.local}
            <MenuSeparator />
          </>
        ) : null}
        {menu.items}
      </RowMenu>
      {menu.dialogs}
    </>
  );
}

/**
 * The line under the name: the remote, then who reads the project. The remote keeps its whole width while the line has
 * room for it (it doesn't shrink, and is cut only at the line's width); who reads it takes what is left and gives way
 * first, its separator with it. The remote counts as a title line for the header's folding (`data-header-line`), so
 * that the header folds its parts before it cuts the remote short (up to the title's room, `HEADER_TITLE_MIN`). The
 * phone's shape leaves who reads it to the menu, under Share…, as the branch header leaves its Shared mark (`readers`
 * null).
 */
function ContextLine({ remote, readers }: { remote: ProjectRemote; readers: { short: string; long: string } | null }) {
  return (
    <span className="flex min-w-0 max-w-full items-center overflow-x-clip">
      {remote.kind === "loading" ? (
        <span aria-hidden="true">{"\u00a0"}</span>
      ) : remote.kind === "none" ? (
        <span className="shrink-0">No remote</span>
      ) : remote.webUrl ? (
        <a
          data-header-line=""
          href={remote.webUrl}
          target="_blank"
          rel="noreferrer noopener"
          title={`${remote.identity}: open the repository`}
          className="max-w-full shrink-0 truncate rounded-sm hover:text-foreground hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
        >
          {remote.identity}
        </a>
      ) : (
        <span data-header-line="" className="max-w-full shrink-0 truncate" title={remote.url}>
          {remote.identity}
        </span>
      )}
      {readers ? (
        <span className="flex min-w-0 items-center gap-1 overflow-hidden pl-1">
          <span aria-hidden="true" className="shrink-0">
            ·
          </span>
          <span className="min-w-0 truncate" title={readers.long}>
            {readers.short}
          </span>
        </span>
      ) : null}
    </span>
  );
}

function TitleBlock({ name, context, tooltip, compact }: { name: string; context: ReactNode; tooltip: string; compact: boolean }) {
  return (
    <div className="min-w-0 overflow-x-clip text-left" title={tooltip}>
      <p data-header-line="" className={cn("truncate font-semibold tracking-tight text-foreground", compact ? "text-base leading-5" : "text-sm leading-4")}>
        {name}
      </p>
      <div className={cn("flex min-w-0 items-center gap-1 overflow-x-clip text-muted-foreground", compact ? "text-sm leading-4" : "text-xs leading-4")}>{context}</div>
    </div>
  );
}

export function ProjectPageHeader({ projectId, leading }: { projectId: string; leading: ReactNode }) {
  const openNewChat = useOpenNewChat();
  const view = useProjectView(projectId);
  const project = useProject(projectId);
  const remote = useProjectRemote(projectId);
  // A team's own project is the whole team's: its line names the team, and nobody else reads it.
  const team = project?.project.team ?? null;
  const shared = projectReadersWords(useProjectReaders(projectId));
  const readers = team ? { short: `${team.name}'s own`, long: `Everyone in ${team.name} works in its chats.` } : shared;
  const settings = !team || team.role === "admin";
  const branchesQuery = useProjectBranches(projectId);
  const name = project?.name ?? "Project";
  const archived = !!project && isArchivedProject(project.project);
  // How many live branches the project has: none for an archived project, whose branches are put away, so no count.
  const branchCount = branchesQuery.data?.status === 200 && !archived ? branchesQuery.data.payload.branches.length : undefined;
  const newChat: NewChat = {
    // The New chat page, with the project chosen and its branch left to the page (the primary branch), as the list's `+` does.
    onOpen: () => openNewChat({ projectId, branchName: "" }),
    disabledReason: archived ? "An archived project takes no new chats. Unarchive it first." : undefined,
  };
  const contextText = [remote.kind === "remote" ? remote.identity : remote.kind === "none" ? "No remote" : null, readers?.short].filter(Boolean).join(" · ");
  // The tooltip names the project's slug too where it isn't its name: references and r5dctl use the slug.
  const slug = project?.project.slug;
  const tooltip = [slug && slug !== name ? `${name} (${slug})` : name, contextText].filter(Boolean).join(" — ");
  const context = <ContextLine remote={remote} readers={readers} />;
  // The phone's shape says who reads the project under Share… in its menu, not on the line.
  const compactContext = <ContextLine remote={remote} readers={null} />;
  const fold = useHeaderFold(JSON.stringify([name, contextText, branchCount ?? null, view, archived, settings]));
  const level = fold.level;
  const target: ProjectMenuTarget | null = project ? { id: projectId, slug: project.project.slug, archive: project.project.archive, team } : null;
  const views = <ProjectViewMenuItems projectId={projectId} current={view} branchCount={branchCount} settings={settings} />;
  const menu = (compact: boolean) =>
    target ? <ProjectHeaderMenu project={target} label={name} compact={compact} views={views} newChat={newChat} sharing={readers?.long} /> : <div className="size-9 shrink-0" aria-hidden="true" />;

  return (
    <>
      {/* The phone's shape, as the branch header's compact bar: the way back, the name and its line, the menu. */}
      <div className="pointer-events-auto absolute inset-x-0 top-0 grid h-12 grid-cols-[minmax(2.25rem,auto)_minmax(0,1fr)_auto] items-center gap-2 border-b border-border/60 bg-background px-3 pr-[calc(0.75rem+var(--scrollbar-compensation))] shadow-xs md:hidden">
        {leading}
        <TitleBlock name={name} context={compactContext} tooltip={tooltip} compact />
        <div className="-mr-1 flex shrink-0 items-center gap-1">{menu(true)}</div>
      </div>
      <div
        ref={fold.ref}
        className="pointer-events-auto absolute right-0 top-0 hidden h-12 min-w-0 items-center gap-2 border-b border-border/60 bg-background/95 px-4 pr-[calc(1rem+var(--scrollbar-compensation))] shadow-xs backdrop-blur-xl md:left-[var(--app-sidebar-width)] md:flex"
      >
        {level >= HEADER_FOLD.compact ? (
          <>
            <div data-header-part="title" className="min-w-0 flex-1 overflow-x-clip">
              <TitleBlock name={name} context={compactContext} tooltip={tooltip} compact={false} />
            </div>
            <div data-header-part="fixed" className="-mr-1 flex shrink-0 items-center">
              {menu(true)}
            </div>
          </>
        ) : (
          <>
            <div data-header-part="title" className="min-w-0 shrink overflow-x-clip">
              <TitleBlock name={name} context={context} tooltip={tooltip} compact={false} />
            </div>
            <div data-header-part="fixed" className="ml-auto flex shrink-0 items-center gap-2">
              <ProjectViews projectId={projectId} current={view} branchCount={branchCount} settings={settings} iconsOnly={level >= HEADER_FOLD.viewIcons} />
              <NewChatButton newChat={newChat} short={level >= HEADER_FOLD.wordsShort} projectName={name} />
              <div className="-mr-1 flex shrink-0 items-center">{menu(false)}</div>
            </div>
          </>
        )}
      </div>
    </>
  );
}
