/**
 * A project's line in the Projects tab: 32 px (44 on a phone), its name in 12.5 px, when it was last active and, in its
 * last place, what it holds of the user's own work: a question, then work, then something unseen. A project not active
 * this week has the lighter name. A click opens the project's page at Sessions; the line is marked while a page of the
 * project shows.
 *
 * On hover (and while the keyboard is on it or its menu is open) `+`, New chat in the project, and `⋯`, its menu, take
 * the line's end: the time gives way and the mark steps aside past them, as an open project's team chip does in the
 * list. On a phone both buttons always show and every mark stands past them. A right-click opens the menu
 * too.
 *
 * The menu: New chat; New session on ▸ (the project's five latest branches, each opening New Chat with the project and
 * that branch chosen; the five newest branches only on its remote and not merged, each started: added to r5d under its
 * name, then New Chat opens on it; All n branches…, On a new branch…); New branch…; Sessions, Manage in All
 * sessions (All sessions with the project's chip), Branches, Settings; then the project's own actions
 * (project-actions.tsx: Mark all as seen while one of its sessions is unseen, Pin or Unpin, Share…; Archive project…,
 * Delete project…). No manual order: the tab orders projects by itself.
 */
import { useEffect, useRef, useState } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { GitBranch, GitBranchPlus, ListTree, Loader2, LoaderCircle, MessageCircleQuestion, MessageSquarePlus, MessagesSquare, MoreHorizontal, Plus, Settings, TriangleAlert } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { NewBranchDialog } from "@/app/components/new-branch-dialog";
import { useOpenNewChat } from "@/app/chat/new-chat-selection";
import { useProjectMenu } from "@/app/project/project-actions";
import { projectTableHref } from "@/app/sessions/table-link";
import { BranchName } from "./BranchName";
import { MenuButton, MenuCaption, MenuItem, MenuSeparator, MenuSub, RowMenu, useRowMenu } from "./menu";
import { projectAge, projectAgeWords, projectMark, type Found, type Hit, type TabProject } from "./projects-model";
import { HOVER_BUTTON, Mark, ROW_FRAME, ROW_HEIGHT, RowName, roomStyle } from "./row-parts";
import { QUIET_TEXT, SELECTED_ROW, TONE } from "./tones";
import { useRemoteBranchAdd, useRemoteBranchRead, useRemoteBranches } from "@/app/branch/remote-branches-data";

/** When the project was last active: a column ending 30 px from the line's end, before the mark's place. */
const WHEN = { right: 30, width: 40 } as const;
/** The name's room: the time's column and 8 px; while the buttons show, theirs, and the mark's beside them. */
const ROOM = WHEN.right + WHEN.width + 8;
const HOVER_ROOM = { mark: 76, none: 56 } as const;
/** While the two buttons show, the mark steps from its place (10 px from the end) past them (54 px). */
const MARK_STEP = "md:group-hover/row:[--mark-step:44px] md:group-focus-visible/row:[--mark-step:44px] md:group-data-[menu=open]/row:[--mark-step:44px]";
/** On a phone both buttons always show: the time and the mark keep their places past them. */
const PHONE_BUTTONS = "max-md:[--row-menu:62px]";
/** How many branches New session on ▸ offers by name. */
const LATEST_BRANCHES = 5;

const MARK_WORDS = {
  archiving: "its branches are being archived",
  asking: "a session asks for your answer",
  working: "work in progress",
  unseen: "something you haven't seen",
} as const;

/** What the line shows in its last place (`projectMark`). */
function LineMark({ mark }: { mark: keyof typeof MARK_WORDS }) {
  switch (mark) {
    case "archiving":
      return <LoaderCircle className={cn("size-3 animate-spin", TONE.dim)} aria-hidden="true" />;
    case "asking":
      return <MessageCircleQuestion className={cn("size-3", TONE.ask)} aria-hidden="true" />;
    case "working":
      return <LoaderCircle className={cn("size-3 animate-spin", TONE.live)} aria-hidden="true" />;
    case "unseen":
      return <span aria-hidden="true" className="size-1.5 rounded-full bg-cyan-600 dark:bg-cyan-400" />;
  }
}

/** A text with the part a search found set apart: that part in bold, the rest a shade lighter. */
function Marked({ text, hit, rest }: { text: string; hit: Hit; rest: string }) {
  return (
    <>
      <span className={rest}>{text.slice(0, hit.start)}</span>
      <b className="font-bold text-foreground">{text.slice(hit.start, hit.end)}</b>
      <span className={rest}>{text.slice(hit.end)}</span>
    </>
  );
}

/** A project's name as a search found it: the part found in it set apart, or, found in its repository's name alone, the
 * name with the repository's after it, so the line says why it is there. */
export function FoundName({ label, found }: { label: string; found: Found }) {
  if (found.in === "name") return <Marked text={label} hit={found.hit} rest={TONE.t2} />;
  return (
    <>
      <span className={TONE.t2}>{label}</span>
      <span className={cn("font-normal", QUIET_TEXT)}>
        {" · "}
        <Marked text={found.repository} hit={found.hit} rest={QUIET_TEXT} />
      </span>
    </>
  );
}

export function ProjectLine({
  project,
  label,
  found,
  calm,
  pinned,
  selected,
  unseen,
  now,
  rowKey,
  tabStop,
  onFocusRow,
  onNavigate,
}: {
  project: TabProject;
  /** Its name (`projectDisplayName`). */
  label: string;
  /** What a search found of it. */
  found: Found | null;
  /** Not active this week: the lighter name. */
  calm: boolean;
  pinned: boolean;
  /** A page of the project shows. */
  selected: boolean;
  /** Whether the unseen mark may show (`projectMark`). */
  unseen: boolean;
  now: Date;
  rowKey: string;
  tabStop: boolean;
  onFocusRow: (key: string) => void;
  /** Called before the line navigates: the phone's sidebar closes. */
  onNavigate: () => void;
}) {
  const openNewChat = useOpenNewChat();
  const link = useRef<HTMLAnchorElement>(null);
  const element = useRef<HTMLDivElement>(null);
  // Its menu mounts only while it shows (`useRowMenu`): the tab's lines hold no sheet or menu hooks until then.
  const menu = useRowMenu(element);
  const mark = projectMark(project, unseen);
  const age = projectAge(project.updatedAt, now);
  const newChat = () => {
    onNavigate();
    openNewChat({ projectId: project.id, branchName: "" });
  };
  return (
    <div
      ref={element}
      role="treeitem"
      aria-level={1}
      aria-selected={selected}
      aria-label={[label, pinned ? "pinned" : null, projectAgeWords(project.updatedAt, now), mark ? MARK_WORDS[mark] : null].filter(Boolean).join(", ")}
      tabIndex={tabStop ? 0 : -1}
      data-list-row=""
      data-row-key={rowKey}
      data-selected={selected || undefined}
      data-menu={menu.open ? "open" : undefined}
      className={cn(ROW_FRAME, ROW_HEIGHT.session, PHONE_BUTTONS, selected && SELECTED_ROW)}
      style={roomStyle(ROOM, mark ? HOVER_ROOM.mark : HOVER_ROOM.none)}
      onFocus={() => onFocusRow(rowKey)}
      onContextMenu={(event) => {
        event.preventDefault();
        menu.onOpenChange(true);
      }}
      onKeyDown={(event) => {
        if (event.target !== event.currentTarget) return;
        if (event.key === "Enter") {
          event.preventDefault();
          link.current?.click();
        } else if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
          event.preventDefault();
          menu.onOpenChange(true);
        }
      }}
    >
      {/* The whole line is a link to the project's page, at its Sessions, so it opens in another tab as links do. */}
      <Link
        ref={link}
        to={APP_ROUTE_PATHS.projectSessions}
        params={{ projectId: project.id }}
        tabIndex={-1}
        aria-hidden="true"
        draggable={false}
        aria-current={selected ? "page" : undefined}
        onClick={() => onNavigate()}
        className="absolute inset-0 rounded-md"
      />
      <RowName className={cn("text-[12.5px] font-medium", selected || !calm ? TONE.t1 : TONE.t2)}>
        {found ? <FoundName label={label} found={found} /> : label}
      </RowName>
      {age ? (
        <Mark place={WHEN} align="end" last>
          <span className={cn("list-caps text-[10.5px] tabular-nums", QUIET_TEXT)}>{age}</span>
        </Mark>
      ) : null}
      {mark ? (
        <span
          aria-hidden="true"
          className={cn("pointer-events-none absolute top-1/2 z-[1] flex size-4 -translate-y-1/2 items-center justify-center", MARK_STEP)}
          style={{ right: "calc(10px + var(--row-menu, 0px) + var(--mark-step, 0px))" }}
        >
          <LineMark mark={mark} />
        </span>
      ) : null}
      <button
        type="button"
        tabIndex={-1}
        aria-label={`New chat in ${label}`}
        title="New chat"
        onClick={(event) => {
          event.stopPropagation();
          newChat();
        }}
        className={cn(HOVER_BUTTON, "right-[30px] max-md:right-[38px]")}
      >
        <Plus />
      </button>
      {menu.mounted ? (
        <ProjectLineMenu project={project} label={label} open={menu.open} onOpenChange={menu.onOpenChange} onActiveChange={menu.setActive} onNewChat={newChat} onNavigate={onNavigate} now={now} />
      ) : (
        <MenuButton label={`Project actions for ${label}`} title="Project actions" onOpen={() => menu.onOpenChange(true)} className="right-2" />
      )}
    </div>
  );
}

/** A branch's latest activity: its latest session's, else its creation. */
const branchActivity = (branch: { lastSessionAt: string | null; createdAt: string }) => branch.lastSessionAt ?? branch.createdAt;

function ProjectLineMenu({
  project,
  label,
  open,
  onOpenChange,
  onActiveChange,
  onNewChat,
  onNavigate,
  now,
}: {
  project: TabProject;
  label: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** It holds something open (itself, a dialog, a branch being created): its line keeps it mounted meanwhile. */
  onActiveChange: (active: boolean) => void;
  onNewChat: () => void;
  onNavigate: () => void;
  now: Date;
}) {
  const navigate = useNavigate();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const blocked = canonicalMutationsDisabled ? (disabledReason ?? "The workspace is being repaired.") : null;
  const archiving = project.archive?.status === "pending" ? "Its branches are being archived." : null;
  const [branchDialog, setBranchDialog] = useState(false);
  // New branch… keeps its dialog mounted while it creates, also once closed (new-branch-dialog.tsx).
  const [creatingBranch, setCreatingBranch] = useState(false);
  // Mark all as seen, Pin, Share…, Archive project… and Delete project…, with their dialogs: the project's own actions (project-actions.tsx).
  const projectMenu = useProjectMenu({ project, label });
  const openNewChat = useOpenNewChat();
  const active = open || branchDialog || creatingBranch || projectMenu.active;
  useEffect(() => {
    onActiveChange(active);
  }, [active, onActiveChange]);
  useEffect(() => () => onActiveChange(false), [onActiveChange]);
  // The branches are read when the menu opens (the change feed's `branches` family keeps them fresh after that).
  const branchesQuery = api.getProjectBranches.useQuery({ queryKey: ["getProjectBranches", project.id], queryData: { params: { projectId: project.id } }, enabled: open });
  const branches = branchesQuery.data?.status === 200 ? branchesQuery.data.payload.branches.filter((branch) => branch.lifecycle === "live") : undefined;
  const latest = branches ? [...branches].sort((left, right) => Date.parse(branchActivity(right)) - Date.parse(branchActivity(left))).slice(0, LATEST_BRANCHES) : [];
  // Only on <remote>: the remote's newest branches not merged that r5d has none of, read while the menu is open (once
  // the project's remote is connected: useRemoteBranchRead). Each adds its branch and opens a chat on it, with toasts,
  // as the menu closes when one is chosen.
  const flow = useRemoteBranchAdd();
  const remoteList = useRemoteBranches(project.id, { filter: "not_merged", limit: LATEST_BRANCHES, enabled: open && !archiving });
  const remote = remoteList.data?.status === 200 ? remoteList.data.payload : undefined;
  useRemoteBranchRead(project.id, open && !archiving);
  const go = (to: typeof APP_ROUTE_PATHS.projectBranches | typeof APP_ROUTE_PATHS.projectSessions | typeof APP_ROUTE_PATHS.projectSettings, hash?: string) => {
    onNavigate();
    navigate({ to, params: { projectId: project.id }, ...(hash ? { hash } : {}) });
  };
  return (
    <>
      <RowMenu
        open={open}
        onOpenChange={onOpenChange}
        label={`Actions for ${label}`}
        trigger={
          <button
            type="button"
            tabIndex={-1}
            aria-label={`Project actions for ${label}`}
            title="Project actions"
            data-row-menu-button=""
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            className={cn(HOVER_BUTTON, "right-2")}
          >
            <MoreHorizontal />
          </button>
        }
      >
        <MenuItem icon={<Plus />} onSelect={onNewChat}>
          New chat
        </MenuItem>
        {archiving ? (
          <MenuItem icon={<MessageSquarePlus />} reason={archiving}>
            New session on
          </MenuItem>
        ) : (
          <MenuSub icon={<MessageSquarePlus />} label="New session on">
            <MenuCaption>Latest branches</MenuCaption>
            {branches === undefined ? (
              branchesQuery.isError ? (
                <MenuItem icon={<TriangleAlert />} disabled>
                  Could not read the branches
                </MenuItem>
              ) : (
                <MenuItem icon={<Loader2 className="animate-spin" />} disabled>
                  Reading the branches…
                </MenuItem>
              )
            ) : latest.length === 0 ? (
              <MenuItem icon={<GitBranch />} disabled>
                No branches yet
              </MenuItem>
            ) : (
              latest.map((branch) => (
                <MenuItem
                  key={branch.id}
                  icon={<GitBranch className={TONE.dim} />}
                  reason={blocked}
                  onSelect={() => {
                    onNavigate();
                    openNewChat({ projectId: project.id, branchName: branch.branchName });
                  }}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <BranchName name={branch.branchName} className="min-w-0 flex-1 text-xs" />
                    <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">{projectAge(branchActivity(branch), now)}</span>
                  </span>
                </MenuItem>
              ))
            )}
            {remote?.remote && (remote.branches.length || remote.reading || remote.error) ? (
              <>
                <MenuCaption>Only on {remote.remote.name}</MenuCaption>
                {remote.branches.length ? (
                  remote.branches.map((branch) => {
                    const state = flow.stateOf(project.id, branch.name);
                    const adding = state?.phase === "adding" ? `${branch.name} is being added to ${PRODUCT_NAME}.` : null;
                    return (
                      <MenuItem
                        key={`remote:${branch.name}`}
                        icon={<GitBranch className={TONE.dim} />}
                        reason={blocked ?? adding}
                        onSelect={() => {
                          onNavigate();
                          flow.start({ projectId: project.id, branchName: branch.name, source: { type: "remote", branchName: branch.name } }, { session: true, announce: true });
                        }}
                      >
                        <span className="flex min-w-0 items-center gap-3">
                          <BranchName name={branch.name} className="min-w-0 flex-1 text-xs" />
                          <span className="shrink-0 text-[11px] text-muted-foreground tabular-nums">
                            {[branch.review?.label, branch.commit?.date ? projectAge(branch.commit.date, now) : null].filter(Boolean).join(" · ")}
                          </span>
                        </span>
                      </MenuItem>
                    );
                  })
                ) : remote.reading ? (
                  <MenuItem icon={<Loader2 className="animate-spin" />} disabled>
                    Reading from {remote.remote.name}…
                  </MenuItem>
                ) : (
                  <MenuItem icon={<TriangleAlert />} disabled>
                    Couldn't read {remote.remote.name}
                  </MenuItem>
                )}
                {remote.counts.notMerged > remote.branches.length ? (
                  <MenuItem icon={<GitBranch />} onSelect={() => go(APP_ROUTE_PATHS.projectBranches, "remote")}>
                    All {remote.counts.notMerged} on {remote.remote.name}…
                  </MenuItem>
                ) : null}
              </>
            ) : null}
            <MenuSeparator />
            <MenuItem icon={<GitBranch />} onSelect={() => go(APP_ROUTE_PATHS.projectBranches)}>
              {branches && branches.length > 1 ? `All ${branches.length} branches…` : "All branches…"}
            </MenuItem>
            <MenuItem icon={<GitBranchPlus />} reason={blocked} onSelect={() => setBranchDialog(true)}>
              On a new branch…
            </MenuItem>
          </MenuSub>
        )}
        <MenuItem icon={<GitBranchPlus />} reason={blocked ?? archiving} onSelect={() => setBranchDialog(true)}>
          New branch…
        </MenuItem>
        <MenuSeparator />
        <MenuItem icon={<MessagesSquare />} onSelect={() => go(APP_ROUTE_PATHS.projectSessions)}>
          Sessions
        </MenuItem>
        <MenuItem icon={<ListTree />} href={projectTableHref(project.id)} onSelect={onNavigate}>
          Manage in All sessions
        </MenuItem>
        <MenuItem icon={<GitBranch />} onSelect={() => go(APP_ROUTE_PATHS.projectBranches)}>
          <span className="flex items-center gap-3">
            <span className="min-w-0 flex-1">Branches</span>
            {branches ? <span className="text-xs text-muted-foreground tabular-nums">{branches.length}</span> : null}
          </span>
        </MenuItem>
        <MenuItem icon={<Settings />} onSelect={() => go(APP_ROUTE_PATHS.projectSettings)}>
          Settings
        </MenuItem>
        {/* Otti Desktop: the project's folder on this computer, with a folder for each branch. */}
        {projectMenu.local}
        <MenuSeparator />
        {projectMenu.items}
      </RowMenu>
      {branchDialog || creatingBranch ? (
        <NewBranchDialog
          projectId={project.id}
          open={branchDialog}
          onOpenChange={setBranchDialog}
          onBusyChange={setCreatingBranch}
          onBranchCreated={() => {
            void queryClient.invalidateQueries({ queryKey: ["getProjectBranches", project.id] });
            void queryClient.invalidateQueries({ queryKey: ["getRecentChats"] });
          }}
        />
      ) : null}
      {projectMenu.dialogs}
    </>
  );
}
