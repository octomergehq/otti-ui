/**
 * The strip's tabs, top to bottom: Questions while the agent asks, the conversation's (To-dos while the user has something
 * to do in the chat, Plan while the chat shows a plan, Commands, Agents while it has sub-agents, Files, Usage, and Pinned
 * while a message is pinned), a separator, the branch's (Git, Shell, Code, Settings; a workspace chat has none, a
 * teammate's shared session Git and Code), and the closable tabs while they are open (a file, a command), each with × when
 * pointed at. Each is an icon with its name as its tooltip, the open one marked; while the sidebar is folded none is. The
 * badges say what each tab's panel would show, so the strip reports while another tab is open or the sidebar is folded:
 *
 * - Questions: how many of the agent's questions have no answer yet, in violet (`QuestionsBadge`, open-questions.tsx).
 * - To-dos: how many things the user has to do in the chat, in violet; none while all of them are snoozed.
 * - Plan: the plan's progress as a ring (green once done) (`usePlanBadge`).
 * - Commands: how many commands run, in cyan; amber with ⚠ when a stop is unconfirmed; with none running, how many are on
 *   a worker that isn't reporting, in amber (`useCommandsBadge`).
 * - Agents: how many sub-agents, cyan while one works, violet while one asks (`agentsBadgeOf`).
 * - Usage: the context's fill in percent, amber over 80% as the composer's meter (`useUsageBadge`).
 * - Pinned: how many messages are pinned.
 * - Git: what the header's Git button said (`gitButtonState`): ↑ the commits not pushed (↓ the remote's), else a dot
 *   for changes not committed or a state that may be out of date.
 *
 * Pointing at To-dos, Plan, Commands or Git shows a card that says what their badge means. A tablist: one tab stop (the open
 * tab), the arrow keys, Home and End move between the tabs, Enter or Space opens one, and Delete closes a closable one.
 * The chat renders it (`Chat`, through `ChatSidebarTabs`), since its badges need what only the chat knows.
 *
 * On a phone the same tabs are a bar along the bottom of the chat's modal (`bar`), each its icon, its badge and its name,
 * a finger wide: what was opened from the chat first (a file, a command), then the branch's Git and Code, and the rest,
 * which the bar scrolls to. It has Plan and Agents also while they are empty.
 */
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { Tooltip as TooltipPrimitive } from "radix-ui";
import { ArrowDown, ArrowUp, Bot, Check, Circle, FileImage, FileText, Files, Gauge, Inbox, ListChecks, MessageCircleQuestion, Pin, SquareChevronRight, SquareTerminal, TriangleAlert, X, type LucideIcon } from "lucide-react";
import { InlineMarkdown } from "@/components/ui/inline-markdown";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from "@/components/ui/tooltip";
import { plural, type GitButtonState } from "@/app/branch/branch-git";
import { BRANCH_VIEW_ICONS } from "@/app/branch/branch-views";
import { useBranchChats, useBranchFacts, useBranchGitView, useBranchRemote, useBranchRepositoryState } from "@/app/branch/use-branch-data";
import { TONE } from "@/app/sidebar/tones";
import { cn } from "@/lib/utils";
import { useOptionalChatSidePanel, type ChatSidebarControl, type PanelPlace } from "../chat-side-panel";
import { useShownFileName } from "../worker-file-viewer";
import { CHAT_SIDEBAR_PANEL_ID, chatSidebarTabId } from "./chat-sidebar";
import { useCommandsBadge } from "./commands-tab";
import { usePlanBadge } from "./plan-tab";
import { agentsBadgeOf, useChatSubagents } from "./tabs/use-chat-subagents";
import { CHAT_SIDEBAR_TAB_NAMES, CONVERSATION_TABS, type AgentsBadge, type ChatSidebarTab, type ClosableTab, type CommandsBadge, type PlanBadge, type QuestionsBadge, type TodosBadge, type UsageBadge } from "./types";
import { useUsageBadge } from "./usage-tab";

const CONVERSATION_ICONS: Record<(typeof CONVERSATION_TABS)[number], LucideIcon> = { todos: Inbox, plan: ListChecks, commands: SquareTerminal, agents: Bot, files: Files, usage: Gauge, pinned: Pin };
/** The Command tab's: one command, of the list Commands draws. */
const COMMAND_ICON = SquareChevronRight;
/** How many running commands Commands' card names, and to-dos To-dos'; the rest they count. */
const CARD_ROWS = 4;

/** A tab's button: 34 px, as the app's sidebar rail's are, its icon muted until pointed at. */
const TAB_BUTTON =
  "relative flex size-[34px] shrink-0 cursor-pointer items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50";
/** The open tab: lifted on the page's background, with the primary colour's bar at the strip's edge. */
const TAB_OPEN =
  "bg-background text-foreground shadow-xs ring-1 ring-border hover:bg-background before:pointer-events-none before:absolute before:inset-y-[7px] before:-left-[5px] before:w-[3px] before:rounded-r-sm before:bg-primary";

/** A badge's tones: neutral, live work (cyan), a question for the person (violet), something to look at (amber).
 * White on the 700 shades (600 for violet) keeps 4.5:1 or more at the badge's 9 px. */
const BADGE_TONES = {
  neutral: "bg-background text-muted-foreground ring-1 ring-border",
  live: "bg-cyan-700 text-white ring-[1.5px] ring-background",
  ask: "bg-violet-600 text-white ring-[1.5px] ring-background",
  warn: "bg-amber-700 text-white ring-[1.5px] ring-background",
} as const;

function Badge({ tone, children }: { tone: keyof typeof BADGE_TONES; children: ReactNode }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "absolute -bottom-0.5 -right-1 flex h-3.5 min-w-3.5 items-center justify-center gap-px rounded-full px-[3px] text-[9px] font-bold leading-none tabular-nums [&_svg]:size-2 [&_svg]:stroke-[3]",
        BADGE_TONES[tone],
      )}
    >
      {children}
    </span>
  );
}

/** The plan's progress around Plan's icon (28 px in its 34 px button). */
function ProgressRing({ done, total }: { done: number; total: number }) {
  const size = 28;
  const radius = size / 2 - 2.5;
  const circumference = 2 * Math.PI * radius;
  const complete = total > 0 && done >= total;
  const share = total > 0 ? Math.min(1, done / total) : 0;
  return (
    <svg aria-hidden="true" width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="pointer-events-none absolute inset-0 m-auto">
      <circle cx={size / 2} cy={size / 2} r={radius} fill="none" strokeWidth={2} className="stroke-border" />
      {share > 0 ? (
        <circle
          cx={size / 2}
          cy={size / 2}
          r={radius}
          fill="none"
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray={`${(share * circumference).toFixed(2)} ${circumference.toFixed(2)}`}
          transform={`rotate(-90 ${size / 2} ${size / 2})`}
          className={complete ? "stroke-emerald-500" : "stroke-primary"}
        />
      ) : null}
    </svg>
  );
}

const snoozedWords = (count: number) => `${count} snoozed`;
const todosWords = (badge: TodosBadge) => (badge ? `To-dos: ${[badge.due.length ? `${badge.due.length} to do` : null, badge.snoozed ? snoozedWords(badge.snoozed) : null].filter(Boolean).join(", ")}` : "To-dos");
const planWords = (badge: PlanBadge) => (badge ? `Plan: ${badge.done} of ${badge.total} done` : "Plan");

function commandsWords(badge: CommandsBadge): string {
  const parts = [
    badge.running.length ? `${badge.running.length} running` : null,
    badge.unresolved ? `${plural(badge.unresolved, "stop")} the worker couldn't confirm` : null,
    badge.staleText,
  ].filter(Boolean);
  return parts.length ? `Commands: ${parts.join(", ")}` : "Commands";
}

function agentsWords(badge: AgentsBadge): string {
  if (!badge) return "Agents";
  const state = badge.state === "asking" ? "one asks you" : badge.state === "working" ? "at work" : "none at work";
  return `Agents: ${plural(badge.count, "sub-agent")}, ${state}`;
}

const usageWords = (badge: UsageBadge) => (badge ? `Usage: the context is ${Math.round(badge.percent)}% full` : "Usage");

function questionsWords(badge: QuestionsBadge): string {
  if (!badge) return "Questions";
  const requests = badge.requests > 1 ? ` in ${badge.requests} requests` : "";
  return badge.remaining ? `Questions: ${badge.remaining} of ${badge.total} to answer${requests}` : `Questions: every one answered${requests}, to review and send`;
}

/** The Git button's state of the chat's branch, as the header computed it before the views became tabs; the same
 * queries, which the header keeps, so nothing more is asked. */
function useChatBranchGit(sessionId: string, projectId: string | undefined, branchName: string | undefined): GitButtonState {
  const remote = useBranchRemote(projectId);
  const { state: branch, archived, absent } = useBranchFacts(projectId, branchName);
  const sessions = useBranchChats(projectId, branchName);
  // A chat whose branch is gone has no repository state to show (as in the header).
  const repository = useBranchRepositoryState(projectId, branchName, branch.known && archived !== undefined && !absent);
  return useBranchGitView({ projectId, branchName, remote, branch, sessions, repository, preferredSessionId: sessionId }).gitButton;
}

function GitBadge({ git }: { git: GitButtonState }) {
  if (git.ahead > 0)
    return (
      <Badge tone="warn">
        <ArrowUp aria-hidden="true" />
        {git.ahead.toLocaleString()}
      </Badge>
    );
  if (git.behind > 0 || git.newCommits)
    return (
      <Badge tone="warn">
        <ArrowDown aria-hidden="true" />
        {git.behind > 0 ? git.behind.toLocaleString() : null}
      </Badge>
    );
  if (git.changes || git.dot)
    return <span aria-hidden="true" className="absolute bottom-0 right-0 size-2 rounded-full bg-slate-500 ring-[1.5px] ring-background dark:bg-slate-400" />;
  return null;
}

/** The card's lines of a branch's git state: what is counted, coloured as on the Git button, then the rest in words. */
function GitCardLines({ git }: { git: GitButtonState }) {
  const sentence = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}.`;
  // The counted parts start with their number; the rest is said in words.
  const words = git.parts.filter((part) => !/^\d/.test(part));
  const lines: ReactNode[] = [];
  if (git.ahead > 0)
    lines.push(
      <p key="ahead" className="flex items-center gap-1.5">
        <span className="flex items-center font-semibold tabular-nums text-amber-700 dark:text-amber-400">
          <ArrowUp className="size-3" aria-hidden="true" />
          {git.ahead.toLocaleString()}
        </span>
        {git.ahead === 1 ? "commit" : "commits"} not pushed
      </p>,
    );
  if (git.behind > 0)
    lines.push(
      <p key="behind" className="flex items-center gap-1.5">
        <span className="flex items-center font-semibold tabular-nums text-amber-700 dark:text-amber-400">
          <ArrowDown className="size-3" aria-hidden="true" />
          {git.behind.toLocaleString()}
        </span>
        behind the remote
      </p>,
    );
  if (git.changes)
    lines.push(
      <p key="changes" className="flex items-center gap-1.5">
        <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">+{git.changes.additions.toLocaleString()}</span>
        <span className="font-semibold tabular-nums text-red-700 dark:text-red-400">−{git.changes.deletions.toLocaleString()}</span>
        in {plural(git.changes.files, "file")}, not committed
      </p>,
    );
  for (const [index, part] of words.entries()) lines.push(<p key={`words-${index}`}>{sentence(part)}</p>);
  return lines.length ? <>{lines}</> : <p>Nothing to commit or push.</p>;
}

/**
 * A card's frame (304 px): its head, what the badge means, and what a click does. A tooltip's content,
 * not a hover card's: it says what the tab's badge means and holds nothing to act on, and a hover card's trigger
 * cancels a touch, which would leave the tab untappable on a touch screen.
 */
function TabCard({ icon: Icon, title, meta, footer, children }: { icon: LucideIcon; title: string; meta?: ReactNode; footer: string; children: ReactNode }) {
  return (
    <TooltipPrimitive.Portal>
      <TooltipPrimitive.Content
        side="left"
        align="start"
        sideOffset={10}
        collisionPadding={8}
        className="z-50 flex w-[304px] origin-(--radix-tooltip-content-transform-origin) flex-col gap-2 rounded-md border bg-popover p-3 text-xs text-muted-foreground shadow-md animate-in fade-in-0 zoom-in-95 data-[side=left]:slide-in-from-right-2 data-[state=closed]:animate-out data-[state=closed]:fade-out-0 data-[state=closed]:zoom-out-95"
      >
        <div className="flex min-w-0 items-center gap-1.5">
          <Icon className="size-3.5 shrink-0 text-foreground" aria-hidden="true" />
          <span className="font-semibold text-foreground">{title}</span>
          {meta ? <span className="ml-auto min-w-0 truncate tabular-nums">{meta}</span> : null}
        </div>
        <div className="flex flex-col gap-1">{children}</div>
        <p className="border-t border-border/60 pt-1.5 text-[11px]">{footer}</p>
      </TooltipPrimitive.Content>
    </TooltipPrimitive.Portal>
  );
}

/** The name of the File tab's file: the one the chat's file viewer shows, else the one its address names. */
function fileTabName(shown: string | null, place: PanelPlace | null): string {
  if (shown) return shown;
  const path = place?.artifact ?? place?.path ?? "";
  return path.split("/").filter(Boolean).at(-1) ?? CHAT_SIDEBAR_TAB_NAMES.file;
}

const IMAGE_FILE = /\.(png|jpe?g|gif|webp|avif|svg|bmp|ico)$/i;

type StripTabProps = {
  tab: ChatSidebarTab;
  /** Its name, its tooltip. */
  name: string;
  /** Its name and what its badge says, for assistive technology. */
  label: string;
  open: boolean;
  /** The tab stop of the strip: the open tab's, else the first tab's. */
  focusable: boolean;
  onSelect: (tab: ChatSidebarTab) => void;
  /** A closable tab's ×, and its Delete key. */
  onClose?: () => void;
  /** Pointing at it shows this card instead of its name. */
  card?: ReactNode;
  children: ReactNode;
};

function StripTab({ tab, name, label, open, focusable, onSelect, onClose, card, children }: StripTabProps) {
  const button = (
    <button
      type="button"
      role="tab"
      id={chatSidebarTabId(tab)}
      aria-selected={open}
      aria-controls={open ? CHAT_SIDEBAR_PANEL_ID : undefined}
      aria-label={label}
      aria-keyshortcuts={onClose ? "Delete" : undefined}
      tabIndex={focusable ? 0 : -1}
      onClick={() => onSelect(tab)}
      onKeyDown={
        onClose
          ? (event) => {
              if (event.key !== "Delete" && event.key !== "Backspace") return;
              event.preventDefault();
              onClose();
            }
          : undefined
      }
      className={cn(TAB_BUTTON, open && TAB_OPEN)}
    >
      {children}
    </button>
  );
  // Pointed at (or reached from the keyboard), its name, or its card; a click closes either.
  const trigger = (
    <Tooltip>
      <TooltipTrigger asChild>{button}</TooltipTrigger>
      {card ?? (
        <TooltipContent side="left" sideOffset={10}>
          {name}
        </TooltipContent>
      )}
    </Tooltip>
  );
  if (!onClose) return trigger;
  return (
    <div className="group relative">
      {trigger}
      {/* For a pointer; the keyboard closes it with Delete, or with the Close in its panel's head. */}
      <button
        type="button"
        tabIndex={-1}
        aria-hidden="true"
        title={`Close ${name}`}
        onClick={onClose}
        className="absolute -right-1 -top-1 hidden size-3.5 cursor-pointer items-center justify-center rounded-full bg-background text-muted-foreground shadow-xs ring-1 ring-border hover:text-foreground group-hover:flex"
      >
        <X className="size-2 stroke-[3]" />
      </button>
    </div>
  );
}

const Separator = () => <span aria-hidden="true" className="my-1 h-px w-5 shrink-0 bg-border" />;

/** A tab of the modal's bar on a phone: its icon with its badge over its name. */
function BarTab({ tab, name, label, open, focusable, onSelect, children }: Omit<StripTabProps, "onClose" | "card">) {
  const ref = useRef<HTMLButtonElement>(null);
  // The tab shown is in view, also when it came with what was just opened.
  useEffect(() => {
    if (open) ref.current?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [open]);
  return (
    <button
      ref={ref}
      type="button"
      role="tab"
      id={chatSidebarTabId(tab)}
      aria-selected={open}
      aria-controls={open ? CHAT_SIDEBAR_PANEL_ID : undefined}
      aria-label={label}
      tabIndex={focusable ? 0 : -1}
      onClick={() => onSelect(tab)}
      className={cn(
        "flex h-full min-w-[3.6rem] max-w-28 shrink-0 grow cursor-pointer flex-col items-center justify-center gap-1 px-1.5 text-[10.5px] font-medium text-muted-foreground transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50 [&_svg]:size-5",
        open && "font-semibold text-foreground",
      )}
    >
      <span className="relative flex size-6 items-center justify-center">{children}</span>
      <span className="max-w-full truncate">{name}</span>
    </button>
  );
}

/** The modal's bar: it scrolls sideways, and fades out where more tabs follow. */
function TabBar({ children }: { children: ReactNode }) {
  const bar = useRef<HTMLDivElement>(null);
  const [more, setMore] = useState({ before: false, after: false });
  const measure = useCallback(() => {
    const element = bar.current;
    if (!element) return;
    const before = element.scrollLeft > 4;
    const after = element.scrollLeft + element.clientWidth < element.scrollWidth - 4;
    setMore((current) => (current.before === before && current.after === after ? current : { before, after }));
  }, []);
  // The tabs change with what is open: measured with every render, and as the phone turns.
  useLayoutEffect(measure);
  useEffect(() => {
    const observer = new ResizeObserver(measure);
    if (bar.current) observer.observe(bar.current);
    return () => observer.disconnect();
  }, [measure]);
  const fade = `linear-gradient(to right, ${more.before ? "transparent, #000 1.75rem" : "#000"}, ${more.after ? "#000 calc(100% - 1.75rem), transparent" : "#000"})`;
  return (
    <div
      ref={bar}
      role="tablist"
      aria-orientation="horizontal"
      aria-label="The chat's panel"
      onKeyDown={moveFocus}
      onScroll={measure}
      style={more.before || more.after ? { maskImage: fade, WebkitMaskImage: fade } : undefined}
      className="flex h-14 min-w-0 scroll-px-8 overflow-x-auto overflow-y-hidden overscroll-x-contain px-1 scrollbar-none"
    >
      {children}
    </div>
  );
}

/** The bar's order on a phone: what the chat's links open first. */
const BAR_ORDER: readonly ChatSidebarTab[] = ["file", "command", "git", "code", "shell", "todos", "plan", "commands", "agents", "files", "usage", "pinned", "settings"];

/** The arrow keys, Home and End move between the tabs; the tab to open is chosen with Enter or Space. */
function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
  const tabs = [...event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')];
  const index = tabs.findIndex((tab) => tab === document.activeElement);
  if (index < 0) return;
  const [after, before] = event.currentTarget.getAttribute("aria-orientation") === "vertical" ? ["ArrowDown", "ArrowUp"] : ["ArrowRight", "ArrowLeft"];
  const next =
    event.key === after ? (index + 1) % tabs.length : event.key === before ? (index - 1 + tabs.length) % tabs.length : event.key === "Home" ? 0 : event.key === "End" ? tabs.length - 1 : -1;
  if (next < 0) return;
  event.preventDefault();
  tabs[next]?.focus();
}

/** Tells the sidebar which of Plan and Agents have nothing to show, before it is painted, and that the chat has gone
 * when it goes (`reportEmptyTabs`). */
function useReportedEmptyTabs(noPlan: boolean, noAgents: boolean) {
  const reportEmptyTabs = useOptionalChatSidePanel()?.reportEmptyTabs;
  useLayoutEffect(() => {
    reportEmptyTabs?.([...(noPlan ? ["plan" as const] : []), ...(noAgents ? ["agents" as const] : [])]);
  }, [noAgents, noPlan, reportEmptyTabs]);
  useLayoutEffect(() => () => reportEmptyTabs?.(null), [reportEmptyTabs]);
}

export function ChatSidebarStrip({
  sidebar,
  bar = false,
  sessionId,
  team = null,
  teamGit = null,
  projectId,
  branchName,
  planPath,
  agentRunning,
  questions = null,
  todos = null,
}: {
  sidebar: ChatSidebarControl;
  /** The bar of the chat's modal on a phone, instead of the strip at a wide window's edge. */
  bar?: boolean;
  sessionId: string;
  /** A teammate reads the shared session through `team`: the badges read what the team reads. Null or absent for the
   * owner. */
  team?: string | null;
  /** A teammate's Git badge and card: the shared session's branch as the team reads it; null while unknown. */
  teamGit?: GitButtonState | null;
  projectId: string | undefined;
  branchName: string | undefined;
  planPath: string | null;
  /** The agent works now: Plan's card names the task it works on, else the next one. */
  agentRunning: boolean;
  /** The agent's open questions, which Questions counts. */
  questions?: QuestionsBadge;
  /** What the user has to do in the chat, which To-dos counts. */
  todos?: TodosBadge;
}) {
  const plan = usePlanBadge({ sessionId, team, planPath, agentRunning });
  const commands = useCommandsBadge({ sessionId, team });
  const family = useChatSubagents({ sessionId, team });
  const agents = useMemo(() => agentsBadgeOf(family.subagents), [family.subagents]);
  const usage = useUsageBadge({ sessionId });
  // Plan and Agents are empty without a plan and without sub-agents (one a teammate can't read counts). While the
  // sub-agents are still read, Agents is not known to be empty, and is in the strip only as the sidebar's tab.
  const hasPlan = planPath !== null;
  const hasAgents = family.subagents.length > 0 || family.unreadable > 0;
  useReportedEmptyTabs(!hasPlan, !hasAgents && !family.loading);
  // The owner's branch, from the queries the header keeps; a teammate's comes from the team's read of it (`teamGit`).
  const ownGit = team === null && sidebar.branchTabs.includes("git");
  const ownerGit = useChatBranchGit(sessionId, ownGit ? projectId : undefined, ownGit ? branchName : undefined);
  const git = team === null ? ownerGit : teamGit;
  // A recorded file (Files) or one on this device has no place in the address: the viewer names it.
  const shownFile = useShownFileName();
  const { tab: shown, folded, selectTab, closeTab } = sidebar;
  const isOpen = (tab: ChatSidebarTab) => !folded && shown === tab;
  const footer = (tab: ChatSidebarTab) => (isOpen(tab) ? "Click to fold the sidebar" : `Click to open ${CHAT_SIDEBAR_TAB_NAMES[tab]}`);
  const closable: { tab: ClosableTab; name: string; icon: LucideIcon }[] = [];
  if (sidebar.file) {
    const name = fileTabName(shownFile, sidebar.file);
    closable.push({ tab: "file", name, icon: IMAGE_FILE.test(name) ? FileImage : FileText });
  }
  if (sidebar.command) closable.push({ tab: "command", name: CHAT_SIDEBAR_TAB_NAMES.command, icon: COMMAND_ICON });
  const tabProps = (tab: ChatSidebarTab, name: string, label: string) => ({
    tab,
    name,
    label,
    open: isOpen(tab),
    focusable: shown === tab,
    onSelect: selectTab,
  });
  const running = commands.running;

  // Each tab's icon with its badge, and what pointing at it shows, in the strip as in the bar.
  type Item = { tab: ChatSidebarTab; name: string; label: string; face: ReactNode; card?: ReactNode; onClose?: () => void };
  const items: Item[] = [
    ...(sidebar.questions
      ? [
          {
            tab: "questions" as const,
            name: CHAT_SIDEBAR_TAB_NAMES.questions,
            label: questionsWords(questions),
            face: (
              <>
                <MessageCircleQuestion className="size-4" aria-hidden="true" />
                {questions ? <Badge tone="ask">{questions.remaining ? questions.remaining : <Check aria-hidden="true" />}</Badge> : null}
              </>
            ),
          },
        ]
      : []),
    ...(sidebar.todos
      ? [
          {
            tab: "todos" as const,
            name: CHAT_SIDEBAR_TAB_NAMES.todos,
            label: todosWords(todos),
            face: (
              <>
                <CONVERSATION_ICONS.todos className="size-4" aria-hidden="true" />
                {todos?.due.length ? <Badge tone="ask">{todos.due.length}</Badge> : null}
              </>
            ),
            card: (
              <TabCard icon={CONVERSATION_ICONS.todos} title={CHAT_SIDEBAR_TAB_NAMES.todos} meta={todos?.snoozed ? snoozedWords(todos.snoozed) : undefined} footer={footer("todos")}>
                {todos?.due.length ? (
                  <ul className="flex flex-col gap-1">
                    {todos.due.slice(0, CARD_ROWS).map((text, index) => (
                      <li key={index} className="flex min-w-0 items-center gap-1.5">
                        <Circle className={cn("size-3 shrink-0", TONE.ask)} aria-hidden="true" />
                        <span className="min-w-0 truncate text-foreground">
                          <InlineMarkdown text={text} />
                        </span>
                      </li>
                    ))}
                    {todos.due.length > CARD_ROWS ? <li className="pl-[18px]">and {todos.due.length - CARD_ROWS} more</li> : null}
                  </ul>
                ) : (
                  <p>Nothing to do now.</p>
                )}
              </TabCard>
            ),
          },
        ]
      : []),
    ...(bar || hasPlan
      ? [
          {
            tab: "plan" as const,
            name: CHAT_SIDEBAR_TAB_NAMES.plan,
            label: planWords(plan),
            face: plan ? (
              <>
                <ProgressRing done={plan.done} total={plan.total} />
                <CONVERSATION_ICONS.plan className={bar ? "!size-3.5" : "size-[13px]"} aria-hidden="true" />
              </>
            ) : (
              <CONVERSATION_ICONS.plan className="size-4" aria-hidden="true" />
            ),
            // No card for a plan that doesn't render (yet): the tooltip is just "Plan", and the tab says why.
            card: plan ? (
              <TabCard icon={CONVERSATION_ICONS.plan} title="Plan" meta={`${plan.done}/${plan.total}`} footer={footer("plan")}>
                <p className="line-clamp-2 font-medium text-foreground [overflow-wrap:anywhere]">{plan.name}</p>
                <div className="h-1 overflow-hidden rounded-full bg-muted" aria-hidden="true">
                  <div className={cn("h-full rounded-full", plan.done >= plan.total ? "bg-emerald-500" : "bg-primary")} style={{ width: `${plan.total ? Math.min(100, (plan.done / plan.total) * 100) : 0}%` }} />
                </div>
                {plan.current ? (
                  <p className="flex min-w-0 items-baseline gap-1.5">
                    <span className={cn("shrink-0", agentRunning && TONE.liveText)}>{agentRunning ? "Now" : "Next"}</span>
                    <span className="min-w-0 truncate text-foreground">{plan.current}</span>
                  </p>
                ) : (
                  <p>Every task is done.</p>
                )}
              </TabCard>
            ) : undefined,
          },
        ]
      : []),
    {
      tab: "commands",
      name: CHAT_SIDEBAR_TAB_NAMES.commands,
      label: commandsWords(commands),
      face: (
        <>
          <CONVERSATION_ICONS.commands className="size-4" aria-hidden="true" />
          {commands.unresolved ? (
            <Badge tone="warn">
              <TriangleAlert aria-hidden="true" />
            </Badge>
          ) : running.length ? (
            <Badge tone="live">{running.length}</Badge>
          ) : commands.stale ? (
            <Badge tone="warn">{commands.stale}</Badge>
          ) : null}
        </>
      ),
      card: (
        <TabCard icon={CONVERSATION_ICONS.commands} title="Commands" meta={running.length ? `${running.length} running` : undefined} footer={footer("commands")}>
          {running.length ? (
            <ul className="flex flex-col gap-1">
              {running.slice(0, CARD_ROWS).map((title, index) => (
                <li key={index} className="flex min-w-0 items-center gap-1.5">
                  <span className="size-1.5 shrink-0 rounded-full bg-cyan-500" aria-hidden="true" />
                  <span className={cn("min-w-0 truncate text-foreground", title.isCommand && "font-mono text-[11px]")}>{title.text}</span>
                </li>
              ))}
              {running.length > CARD_ROWS ? <li className="pl-3">and {running.length - CARD_ROWS} more</li> : null}
            </ul>
          ) : (
            <p>{commands.stale ? "No commands known to run." : "No commands running."}</p>
          )}
          {commands.unresolved ? (
            <p className="text-amber-700 dark:text-amber-400">
              {plural(commands.unresolved, "stop")} the worker couldn't confirm
            </p>
          ) : null}
          {commands.staleText ? <p className={TONE.warn}>{commands.staleText}</p> : null}
        </TabCard>
      ),
    },
    ...(bar || hasAgents || shown === "agents"
      ? [
          {
            tab: "agents" as const,
            name: CHAT_SIDEBAR_TAB_NAMES.agents,
            label: agentsWords(agents),
            face: (
              <>
                <CONVERSATION_ICONS.agents className="size-4" aria-hidden="true" />
                {agents ? <Badge tone={agents.state === "asking" ? "ask" : agents.state === "working" ? "live" : "neutral"}>{agents.count}</Badge> : null}
              </>
            ),
          },
        ]
      : []),
    {
      tab: "files",
      name: CHAT_SIDEBAR_TAB_NAMES.files,
      label: CHAT_SIDEBAR_TAB_NAMES.files,
      face: <CONVERSATION_ICONS.files className="size-4" aria-hidden="true" />,
    },
    {
      tab: "usage",
      name: CHAT_SIDEBAR_TAB_NAMES.usage,
      label: usageWords(usage),
      face: (
        <>
          <CONVERSATION_ICONS.usage className="size-4" aria-hidden="true" />
          {usage ? <Badge tone={usage.percent > 80 ? "warn" : "neutral"}>{Math.round(usage.percent)}</Badge> : null}
        </>
      ),
    },
    ...(sidebar.pins.length
      ? [
          {
            tab: "pinned" as const,
            name: CHAT_SIDEBAR_TAB_NAMES.pinned,
            label: `Pinned: ${plural(sidebar.pins.length, "message")}`,
            face: (
              <>
                <CONVERSATION_ICONS.pinned className="size-4" aria-hidden="true" />
                <Badge tone="neutral">{sidebar.pins.length}</Badge>
              </>
            ),
          },
        ]
      : []),
    ...sidebar.branchTabs.map((view) => {
      const Icon = BRANCH_VIEW_ICONS[view];
      const name = CHAT_SIDEBAR_TAB_NAMES[view];
      return {
        tab: view,
        name,
        label: view === "git" && git ? git.words : name,
        face: (
          <>
            <Icon className="size-4" aria-hidden="true" />
            {view === "git" && git ? <GitBadge git={git} /> : null}
          </>
        ),
        card:
          view === "git" ? (
            <TabCard icon={Icon} title="Git" meta={branchName ? <span className="font-mono text-[11px]">{branchName}</span> : undefined} footer={footer("git")}>
              {git ? <GitCardLines git={git} /> : <p>Reading the branch's state…</p>}
            </TabCard>
          ) : undefined,
      };
    }),
    ...closable.map(({ tab, name, icon: Icon }) => ({
      tab,
      name,
      label: name,
      face: <Icon className="size-4" aria-hidden="true" />,
      onClose: () => closeTab(tab),
    })),
  ];
  const known = new Map(items.map((item) => [item.tab, item]));

  if (bar)
    return (
      <TabBar>
        {BAR_ORDER.map((tab) => {
          const item = known.get(tab);
          return item ? (
            <BarTab key={tab} {...tabProps(tab, item.name, item.label)}>
              {item.face}
            </BarTab>
          ) : null;
        })}
      </TabBar>
    );

  const strip = (tab: ChatSidebarTab) => {
    const item = known.get(tab);
    return item ? (
      <StripTab key={tab} {...tabProps(tab, item.name, item.label)} card={item.card} onClose={item.onClose}>
        {item.face}
      </StripTab>
    ) : null;
  };
  return (
    <TooltipProvider delayDuration={300} skipDelayDuration={100}>
      <div role="tablist" aria-orientation="vertical" aria-label="Sidebar tabs" onKeyDown={moveFocus} className="flex min-h-0 flex-1 flex-col items-center gap-1 overflow-y-auto overscroll-contain py-2">
        {strip("questions")}
        {CONVERSATION_TABS.map(strip)}
        {sidebar.branchTabs.length ? (
          <>
            <Separator />
            {sidebar.branchTabs.map(strip)}
          </>
        ) : null}
        {closable.length ? (
          <>
            <Separator />
            {closable.map(({ tab }) => strip(tab))}
          </>
        ) : null}
      </div>
    </TooltipProvider>
  );
}
