/**
 * The branch header's views: Git, Shell, Code and Settings, on the header's right in this order.
 *
 * - On a chat, where the page beside the sidebar has room for a panel (`chat.panel`), each opens beside the chat:
 *   the open one is marked, choosing it again closes the panel, choosing another replaces it. Without the room each
 *   goes to its page, as on a phone.
 * - On the branch's own pages, Chats (n) comes first, then the same four, each going to its page; the page shown
 *   is marked. A project's page calls its list the same (ProjectHeader.tsx).
 * - Git says the branch's git state (`GitButtonState`): `↑2 ↓3 +148 −9`, a dot for what has no number, and every part
 *   of it in words in its tooltip and accessible name.
 * - In the compact bar (a phone, or a header with no room for them) they are the header menu's items, each going to
 *   its page, Git's saying the state in words.
 * - A teammate's shared session has Git and Code only (`reader`), which have no pages: its views open beside the chat
 *   where the page has room for the panel, else over the chat (the shared session's page), from the bar and the menu.
 */
import type { ReactNode } from "react";
import { ArrowDown, ArrowUp, Check, Code2, GitCompareArrows, MessagesSquare, Settings, Terminal, type LucideIcon } from "lucide-react";
import { DropdownMenuItem } from "@/components/ui/dropdown-menu";
import { useAccount } from "@/app/account-scope";
import { BRANCH_PANEL_VIEWS, CHAT_SIDE_PANEL_ID, getChatSidePanelTriggerId, TEAM_BRANCH_VIEWS, type BranchPanelView, type ChatSidePanel, type PanelPlace } from "@/app/chat/chat-side-panel";
import { readableQuery } from "@/app/replace-address";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { AppLink } from "@/app/teams/team-ui";
import { shellPageHref } from "@/project/components/shell-worker-choice";
import { cn } from "@/lib/utils";
import type { GitButtonState } from "./branch-git";

/** Which of the branch's own pages shows: the branch page (Chats) or one of its views. */
export type BranchPage = "sessions" | BranchPanelView;

/** The Code page's address names the open file (`?path=src/app.ts`), which the page selects, and any lines
 * (`&lines=12-16`) or Markdown section (`&section=links`) a link marked in it. */
export const CODE_PATH_PARAM = "path";
export const CODE_LINES_PARAM = "lines";
export const CODE_SECTION_PARAM = "section";

export const BRANCH_VIEW_NAMES: Record<BranchPanelView, string> = { git: "Git", shell: "Shell", code: "Code", settings: "Settings" };
export const BRANCH_VIEW_ICONS: Record<BranchPanelView, LucideIcon> = { git: GitCompareArrows, shell: Terminal, code: Code2, settings: Settings };

/** The branch page, `/b/<project>/<branch>`. */
export function branchPageHref(projectId: string, branchName: string): string {
  return resolveRoutePath(APP_ROUTE_PATHS.branchRoot, { projectId, branchName }) ?? "/";
}

/**
 * A view's page, at the place the address can say: the file open in Code, the section of Settings. A chat's Shell
 * shows the chat's shell (`sessionId`), as its panel does; one that names a `worker` opens the branch's shell there.
 * With `terminal`, either shows that running shell.
 */
export function branchViewHref(
  view: BranchPanelView,
  target: { projectId: string; branchName: string; sessionId?: string; worker?: string; terminal?: string; place?: PanelPlace },
): string {
  const params = { projectId: target.projectId, branchName: target.branchName };
  const path = (template: string) => resolveRoutePath(template, params) ?? "/";
  switch (view) {
    case "git":
      return path(APP_ROUTE_PATHS.branchGit);
    case "shell":
      return shellPageHref(path(APP_ROUTE_PATHS.branchShell), { session: target.sessionId, worker: target.worker, terminal: target.terminal });
    case "code": {
      const file = target.place?.path;
      const lines = target.place?.lines;
      const section = target.place?.section;
      const query = new URLSearchParams(
        file
          ? {
              [CODE_PATH_PARAM]: file,
              ...(lines ? { [CODE_LINES_PARAM]: lines } : {}),
              ...(section ? { [CODE_SECTION_PARAM]: section } : {}),
            }
          : {},
      );
      return `${path(APP_ROUTE_PATHS.branchCode)}${file ? readableQuery(query) : ""}`;
    }
    case "settings": {
      const section = target.place?.section;
      return section ? (resolveRoutePath(APP_ROUTE_PATHS.branchSettingsSection, { ...params, section }) ?? "/") : path(APP_ROUTE_PATHS.branchSettings);
    }
  }
}

/** The chat's side panel, as the header's views open it. */
export type BranchViewsPanel = { active: ChatSidePanel | null; toggle: (view: BranchPanelView, options: { focus: boolean }) => void };

export type BranchViewsProps = {
  projectId: string;
  branchName: string;
  git: GitButtonState;
  /** On a chat: its id (its Shell page shows its shell), and its side panel where the page has room for one. */
  chat?: { sessionId: string; panel: BranchViewsPanel | null };
  /** On the branch's own pages: the page shown, and how many chats are on the branch (none while they load, or where
   * only sub-agents work on it). */
  page?: { current: BranchPage; chats?: number };
  /** A teammate's shared session: only these views (Git and Code), which
   * have no pages of their own: `chat.panel` opens them, beside the chat or over it where the page has no room. */
  reader?: { views: readonly BranchPanelView[] };
};

type ViewItem = { id: BranchPage; label: string; count?: number; icon: LucideIcon; href: string };

/** The branch's views a page offers: a teammate's (`reader`), or all of them, without Settings on a team's own project,
 * whose branches have none of one member's. */
function useOfferedViews(reader: BranchViewsProps["reader"]): readonly BranchPanelView[] {
  const { team } = useAccount();
  return reader?.views ?? (team ? TEAM_BRANCH_VIEWS : BRANCH_PANEL_VIEWS);
}

function viewItems({ projectId, branchName, chat, page }: BranchViewsProps, offered: readonly BranchPanelView[]): ViewItem[] {
  const views: ViewItem[] = offered.map((view) => ({
    id: view,
    label: BRANCH_VIEW_NAMES[view],
    icon: BRANCH_VIEW_ICONS[view],
    href: branchViewHref(view, { projectId, branchName, sessionId: chat?.sessionId }),
  }));
  return page ? [{ id: "sessions", label: "Chats", count: page.chats, icon: MessagesSquare, href: branchPageHref(projectId, branchName) }, ...views] : views;
}

const itemName = (item: ViewItem, git: GitButtonState) => (item.id === "git" ? git.words : item.count !== undefined ? `${item.label} (${item.count})` : item.label);

/** The words of the git state for the phone's menu, as a sentence. */
function gitDetailWords(git: GitButtonState): string | null {
  const text = git.parts.join("; ");
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}.` : null;
}

/**
 * The Git button's face: its icon, with a grey dot when what shows may be out of date (a remote that couldn't be read,
 * changes that may be stale); then `↑n` and `↓n` in amber, as a row's marks, or `↓` alone for new commits on
 * the remote r5d couldn't count; then the synced changes in their colours. With nothing to say, the icon and "Git"
 * (`word`; the icon alone where the header is narrow). `marked`: the button's view is open or its page shows; on the
 * marked fill the numbers take the next shade of their colours (800 in the light theme, 300 in the dark), which keeps
 * them at 4.5:1 or more (amber-700 on slate-200 is 4.1:1), with the button's semibold weight and heavier strokes.
 */
export function GitButtonFace({ git, word, marked = false }: { git: GitButtonState; word: boolean; marked?: boolean }) {
  const arrows = git.ahead > 0 || git.behind > 0 || git.newCommits;
  const counted = arrows || git.changes !== null;
  return (
    <>
      <span className="relative flex shrink-0">
        <GitCompareArrows className="size-3.5" aria-hidden="true" />
        {git.dot ? <span aria-hidden="true" className="absolute -right-[3px] -top-[3px] size-[7px] rounded-full bg-slate-500 ring-[1.5px] ring-background dark:bg-slate-400" /> : null}
      </span>
      {counted ? (
        <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
          {arrows ? (
            <span className={cn("flex items-center gap-1", marked ? "text-amber-800 dark:text-amber-300" : "text-amber-700 dark:text-amber-400")}>
              {git.ahead > 0 ? (
                <span className="flex items-center">
                  <ArrowUp className="size-3 shrink-0" aria-hidden="true" />
                  {git.ahead.toLocaleString()}
                </span>
              ) : null}
              {git.behind > 0 || git.newCommits ? (
                <span className="flex items-center">
                  <ArrowDown className="size-3 shrink-0" aria-hidden="true" />
                  {git.behind > 0 ? git.behind.toLocaleString() : null}
                </span>
              ) : null}
            </span>
          ) : null}
          {git.changes ? (
            <>
              <span className={marked ? "text-emerald-800 dark:text-emerald-300" : "text-emerald-700 dark:text-emerald-400"}>+{git.changes.additions.toLocaleString()}</span>
              <span className={marked ? "text-red-800 dark:text-red-300" : "text-red-700 dark:text-red-400"}>−{git.changes.deletions.toLocaleString()}</span>
            </>
          ) : null}
        </span>
      ) : word ? (
        <span>Git</span>
      ) : null}
    </>
  );
}

/** A view's button in the segmented control; the project header's views (`src/app/project/`) have the same look. */
export const VIEW_BUTTON =
  "inline-flex cursor-pointer items-center gap-1.5 px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted/60 hover:text-foreground focus-visible:relative focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50";
/**
 * The open view's or the shown page's look: the next step of the same grey as the hover's (slate-200 over a hover of
 * slate-100 at 60% in the light theme, slate-700 in the dark), pointed at or not; the words semibold and the icons'
 * strokes heavier. Not a colour: cyan is live work. The texts on it take the next shade where theirs would fall under
 * 4.5:1 (the count and Git's numbers).
 */
export const VIEW_MARKED = "bg-slate-200 font-semibold text-foreground hover:bg-slate-200 dark:bg-slate-700 dark:hover:bg-slate-700 [&_svg]:stroke-[2.5]";

/**
 * A view's content at one width whether it is marked or not, so that marking a view moves nothing (every
 * part keeps its place): a semibold and a medium copy of it, unseen and left out of the accessibility tree, hold the
 * room of the wider of its two weights in the same cell as the content shown, which is semibold only while its view is
 * marked. Without them the marked word's bolder letters made the button about 1 px wider and moved the views before
 * it; with the semibold copy alone Git's numbers, whose medium figures are the wider, still made it 0.1 px narrower.
 */
export function SteadyWidth({ children }: { children: ReactNode }) {
  return (
    <span className="inline-grid items-center">
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 inline-flex items-center gap-1.5 font-semibold">
        {children}
      </span>
      <span aria-hidden="true" className="invisible col-start-1 row-start-1 inline-flex items-center gap-1.5 font-medium">
        {children}
      </span>
      <span className="col-start-1 row-start-1 inline-flex items-center gap-1.5">{children}</span>
    </span>
  );
}

/**
 * The views as a segmented control. `iconsOnly` where the header is narrow: each keeps its name for assistive
 * technology and as its tooltip, and Git keeps its marks and numbers.
 */
export function BranchViews({ iconsOnly = false, className, ...props }: BranchViewsProps & { iconsOnly?: boolean; className?: string }) {
  const panel = props.chat?.panel ?? null;
  const offered = useOfferedViews(props.reader);
  // A teammate's views have no pages: without a way to open them (beside the chat or over it) there are none.
  if (props.reader && !panel) return null;
  return (
    <nav aria-label="Branch views" className={cn("shrink-0", className)}>
      <ul className="flex h-7 items-stretch overflow-hidden rounded-lg border border-border">
        {viewItems(props, offered).map((item) => {
          const Icon = item.icon;
          const view = item.id === "sessions" ? null : item.id;
          const marked = panel && view ? panel.active === view : props.page?.current === item.id;
          const name = itemName(item, props.git);
          const content: ReactNode =
            item.id === "git" ? (
              <GitButtonFace git={props.git} word={!iconsOnly} marked={marked} />
            ) : (
              <>
                <Icon className="size-3.5 shrink-0" aria-hidden="true" />
                {iconsOnly ? null : <span>{item.label}</span>}
                {item.count !== undefined ? (
                  <span className={cn("font-normal tabular-nums", marked ? "text-slate-600 dark:text-slate-300" : "text-muted-foreground")}>{item.count}</span>
                ) : null}
              </>
            );
          const className = cn(VIEW_BUTTON, iconsOnly && item.id !== "git" && "px-2", marked && VIEW_MARKED);
          return (
            <li key={item.id} className="flex [&+li]:border-l [&+li]:border-border">
              {panel && view ? (
                <button
                  id={getChatSidePanelTriggerId(view)}
                  type="button"
                  aria-label={name}
                  aria-expanded={marked}
                  aria-controls={marked ? CHAT_SIDE_PANEL_ID : undefined}
                  title={name}
                  onClick={() => panel.toggle(view, { focus: true })}
                  className={className}
                >
                  <SteadyWidth>{content}</SteadyWidth>
                </button>
              ) : (
                <AppLink href={item.href} aria-current={marked ? "page" : undefined} aria-label={name} title={name} className={className}>
                  <SteadyWidth>{content}</SteadyWidth>
                </AppLink>
              )}
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/** The views as the header menu's items (the compact bar): each goes to its page, the page shown checked, and Git's
 * item says the git state in words. A teammate's have no pages: each opens its view (beside the chat, or over it where
 * the page has no room), or closes it when it shows, checked. */
export function BranchViewMenuItems(props: BranchViewsProps) {
  const offered = useOfferedViews(props.reader);
  if (props.reader) {
    const panel = props.chat?.panel ?? null;
    if (!panel) return null;
    return props.reader.views.map((view) => {
      const Icon = BRANCH_VIEW_ICONS[view];
      const shown = panel.active === view;
      const detail = view === "git" ? gitDetailWords(props.git) : null;
      return (
        <DropdownMenuItem key={view} className="cursor-pointer" aria-label={view === "git" ? props.git.words : undefined} onSelect={() => panel.toggle(view, { focus: true })}>
          <Icon className={cn(detail && "self-start mt-0.5")} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn("flex items-center gap-1.5", shown && "font-medium")}>{BRANCH_VIEW_NAMES[view]}</span>
            {detail ? <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</span> : null}
          </span>
          {shown ? <Check className="ml-auto" aria-label="Shown" /> : null}
        </DropdownMenuItem>
      );
    });
  }
  return viewItems(props, offered).map((item) => {
    const Icon = item.icon;
    const current = props.page?.current === item.id;
    const detail = item.id === "git" ? gitDetailWords(props.git) : null;
    return (
      <DropdownMenuItem key={item.id} asChild>
        <AppLink href={item.href} aria-current={current ? "page" : undefined} aria-label={item.id === "git" ? props.git.words : undefined} className="cursor-pointer">
          <Icon className={cn(detail && "self-start mt-0.5")} />
          <span className="flex min-w-0 flex-1 flex-col">
            <span className={cn("flex items-center gap-1.5", current && "font-medium")}>
              {item.label}
              {item.count !== undefined ? <span className="font-normal tabular-nums text-muted-foreground">{item.count}</span> : null}
            </span>
            {detail ? <span className="text-xs text-muted-foreground [overflow-wrap:anywhere]">{detail}</span> : null}
          </span>
          {current ? <Check className="ml-auto" aria-label="Shown" /> : null}
        </AppLink>
      </DropdownMenuItem>
    );
  });
}
