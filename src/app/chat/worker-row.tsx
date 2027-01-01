/**
 * One machine as the worker menu shows it (WorkerSelector), and as the "Add
 * a worker or remote" dialog previews the machine it connected: a status dot,
 * the label (a remote's access level as a badge after it, such as
 * "Restricted"), the owner's description, a word only for an
 * exceptional state, and the machine's stats on one line: the account's
 * agents running there (a worker's only), its slots in use, and CPU, memory
 * and disk as meters. Hovering the stats shows their exact numbers, which
 * also names each icon; screen readers get the same numbers as text. At its
 * end, the row's actions: the menus put the link to a shell there and the
 * machine's settings cog.
 *
 * A green dot on a row you can pick means it is ready: there is no word for
 * that. Words are for what is not: something it holds isn't published (amber:
 * it takes work all the same; the tooltip and its settings say why and what
 * helps), being repaired (amber: chats on it wait until that is done, and none
 * moves there meanwhile), not responding (amber, still selectable), not taking
 * work (red: its keeper doesn't answer, so nothing sent to it starts), update
 * required (red), starting or disconnected (grey).
 */
import { Fragment, type ReactElement, type ReactNode } from "react";
import { Bot, Check, Cpu, HardDrive, Loader2, MemoryStick, MousePointerClick, Settings, SquareTerminal, type LucideIcon } from "lucide-react";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { cn } from "@/lib/utils";
import { branchViewHref } from "@/app/branch/branch-views";
import { ComputerScreenMark } from "@/app/computers/computer-screen-link";
import { KeptAwakeMark } from "@/app/components/KeepAwakeField";
import { AppLink, InfoPopover } from "@/app/teams/team-ui";
import { remoteAccessLevelOf } from "@/app/components/machine-settings/remote-access";
import { notTakingWorkExplanation, refusedSummary, refusedText, SCREEN_MARK_TEXT, workerSelectable, workerStatusText, type PromptWorker } from "./worker-selection";
import { workerStatNotes, workerStats, workerStatsText, type SlotKind, type WorkerStat } from "./worker-capacity-text";

/** Where a worker stands for the menu: `ready`, `attention` (something it
 * holds can't be published until its owner does something), `repair` (a
 * workspace remediation repairs it) and `stale` (not responding) can be
 * picked, though no chat moves to one being repaired; `stalled` (connected but taking no
 * work), `starting` (connected, preparing its workspace), `update` (below the
 * server's declared minimum) and `offline` cannot. */
export type WorkerRowState = "ready" | "attention" | "repair" | "stale" | "stalled" | "starting" | "update" | "offline";

export function workerRowState(worker: PromptWorker): WorkerRowState {
  if (worker.live) return worker.updateRequired ? "update" : worker.notTakingWork ? "stalled" : worker.liveness === "stale" ? "stale" : worker.remediation ? "repair" : worker.refusals?.length ? "attention" : "ready";
  return worker.socketConnected ? "starting" : "offline";
}

const STATE_ORDER: Record<WorkerRowState, number> = { ready: 0, attention: 0, repair: 1, stale: 2, stalled: 3, starting: 4, update: 5, offline: 6 };

/** The menu's order: the rows you can pick, then being repaired and not
 * responding (both still selectable), not taking work, starting, update
 * required and disconnected; alphabetical within each. */
export function compareWorkerRows(left: PromptWorker, right: PromptWorker): number {
  return STATE_ORDER[workerRowState(left)] - STATE_ORDER[workerRowState(right)] || left.label.localeCompare(right.label);
}

const DOT: Record<WorkerRowState, string> = {
  ready: "bg-emerald-500",
  attention: "bg-amber-500",
  repair: "bg-amber-500",
  stale: "bg-amber-500",
  stalled: "bg-destructive",
  starting: "bg-transparent ring-[1.5px] ring-inset ring-muted-foreground/60",
  update: "bg-destructive",
  offline: "bg-muted-foreground/45",
};

const WARNING = "text-amber-700 dark:text-amber-400";

/** The word under the label, or none for a machine that is simply ready. A shell opens on a worker being repaired as
 * on any other; a chat there waits. */
function statusNote(worker: PromptWorker, state: WorkerRowState, slots: SlotKind): { text: string; className: string } | null {
  if (state === "ready") return null;
  if (state === "attention") return { text: refusedSummary(worker.refusals ?? []) ?? workerStatusText(worker), className: `${WARNING} line-clamp-3` };
  const text = state === "update" ? `${workerStatusText(worker)} · ${worker.updateRequired}`
    : state === "repair" && slots === "commands" ? `${workerStatusText(worker)}: chats on it wait until that is done`
    : workerStatusText(worker);
  return {
    text,
    className: state === "update" || state === "stalled" ? "text-destructive" : state === "stale" || state === "repair" ? WARNING : "text-muted-foreground",
  };
}

/** A remote's access level as a small badge after its name, when its level has one (remote-access.ts): “Full access”,
 * “Secrets” or “Restricted”, with its icon and its level's tone. */
export function RemoteAccessBadge({ access, className }: { access: string | null | undefined; className?: string }) {
  const level = remoteAccessLevelOf(access);
  if (!level?.badge) return null;
  const Icon = level.icon;
  return (
    <span
      title={level.description}
      className={cn(
        "inline-flex shrink-0 items-center gap-[3px] rounded-full px-1.5 py-px text-[10.5px] font-medium leading-[14px]",
        level.badgeTone === "warn"
          ? "bg-amber-500/15 text-amber-700 dark:text-amber-400"
          : level.badgeTone === "info"
            ? "bg-sky-500/15 text-sky-700 dark:text-sky-400"
            : "bg-muted-foreground/15 text-muted-foreground",
        className,
      )}
    >
      <Icon aria-hidden className="size-2.5" />
      {level.badge}
    </span>
  );
}

/** Says what a machine is, after its name: "Worker" or "Remote". */
export function MachineKindMark({ children, title }: { children: ReactNode; title?: string }) {
  return (
    <span title={title} className="inline-flex shrink-0 items-center rounded-full bg-muted-foreground/15 px-1.5 py-px text-[10.5px] font-medium leading-[14px] text-muted-foreground">
      {children}
    </span>
  );
}

/** What a worker is and what a remote is, behind an info button beside the word. A menu that shows remotes has it once. */
export function WorkerOrRemoteInfo({ className }: { className?: string }) {
  return (
    <InfoPopover label="Worker or remote?" className={cn("-my-1 size-5 [&_svg]:size-3.5", className)}>
      <p>
        <b className="font-medium text-foreground">Worker:</b> your chats run on it, and it keeps your projects.
      </p>
      <p className="mt-1.5">
        <b className="font-medium text-foreground">Remote:</b> agents in those chats can also run commands on it. It keeps no projects, so a chat can't run on it.
      </p>
    </InfoPopover>
  );
}

/** Marks a worker whose screen agents can see and use: one that runs in a macOS VM. In a menu the way to that screen
 * stands for it (`MachineScreenLink`). */
function ScreenMark() {
  return (
    <span role="img" aria-label={SCREEN_MARK_TEXT} title={SCREEN_MARK_TEXT} className="inline-flex shrink-0 text-muted-foreground">
      <MousePointerClick aria-hidden className="size-3.5" />
    </span>
  );
}

const STAT_ICONS: Record<WorkerStat["key"], LucideIcon> = { agents: Bot, slots: SquareTerminal, cpu: Cpu, memory: MemoryStick, disk: HardDrive };

/** A share of a total as a small bar: CPU, memory and disk. Above 100 %
 * (CPU work waiting for a CPU) it is full. */
function Meter({ percent, warn }: { percent: number; warn: boolean }) {
  // A little of a small share stays visible, so 2 % doesn't look like nothing.
  const width = percent <= 0 ? 0 : Math.min(100, Math.max(8, percent));
  return (
    <span className="inline-block h-1 w-[22px] overflow-hidden rounded-full bg-muted-foreground/20">
      <span className={cn("block h-full rounded-full", warn ? "bg-amber-500" : "bg-muted-foreground/85")} style={{ width: `${width}%` }} />
    </span>
  );
}

/** The stats line: icons with counts and meters, the exact numbers on hover.
 * Shared by every row that shows a machine's stats (workers and remotes):
 * without `agents` in `stats` (a remote runs no conversation) it starts with
 * the slots. `lead`: what the tooltip says first, such as how agents use a
 * remote. Needs a TooltipProvider above it. */
export function WorkerStatsLine({ worker, stats, slots, dim = false, lead }: { worker: PromptWorker; stats: WorkerStat[]; slots: SlotKind; dim?: boolean; lead?: ReactNode }) {
  const notes = workerStatNotes(worker, slots);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span className="mt-px flex flex-wrap gap-x-[11px] gap-y-0.5 text-[11px] leading-[15px] text-muted-foreground tabular-nums">
          {stats.map((stat) => {
            const Icon = STAT_ICONS[stat.key];
            return (
              <span
                key={stat.key}
                aria-hidden
                className={cn("inline-flex items-center gap-[3px] whitespace-nowrap", dim && "opacity-55", stat.warn && "font-medium text-amber-700 dark:text-amber-400")}
              >
                <Icon className={cn("size-3 shrink-0", stat.warn ? "opacity-100" : "opacity-70")} />
                {stat.key === "agents" ? stat.count : stat.key === "slots" ? `${stat.used}/${stat.total}` : <Meter percent={stat.percent} warn={stat.warn} />}
              </span>
            );
          })}
          {/* The meters carry no value on their own: the same numbers as text. */}
          <span className="sr-only">{workerStatsText(stats)}</span>
        </span>
      </TooltipTrigger>
      <TooltipContent side="right" align="center" sideOffset={12} className="max-w-[min(26rem,calc(100vw-2rem))] px-3 pb-2.5 pt-[9px] text-left text-xs leading-4 text-pretty">
        <p className="mb-1.5 flex flex-wrap items-baseline gap-x-1.5 font-semibold">
          <span className="min-w-0 break-all">{worker.label}</span>
          {worker.remote || worker.reportAge ? (
            <span className="text-[11px] font-normal opacity-60">{[worker.remote ? "remote" : null, worker.reportAge ? `reported ${worker.reportAge}` : null].filter(Boolean).join(" · ")}</span>
          ) : null}
        </p>
        {lead ? <p className="mb-2 max-w-[22rem] text-[11.5px] leading-[16px] opacity-90">{lead}</p> : null}
        <div className="grid grid-cols-[14px_auto_minmax(0,auto)] items-center gap-x-2 gap-y-1">
          {stats.map((stat) => {
            const Icon = STAT_ICONS[stat.key];
            return (
              <Fragment key={stat.key}>
                <Icon aria-hidden className="size-[13px] opacity-75" />
                <span className="whitespace-nowrap opacity-65">{stat.label}</span>
                <span className={cn("tabular-nums", stat.warn && "font-medium text-amber-400 dark:text-amber-700")}>{stat.text}</span>
              </Fragment>
            );
          })}
        </div>
        {notes.map((note) => (
          <p key={note} className="mt-2 max-w-[22rem] text-[11px] leading-[15px] opacity-70">
            {note}
          </p>
        ))}
      </TooltipContent>
    </Tooltip>
  );
}

/** A row action's look: shown while the row is hovered or holds keyboard
 * focus, and always where the pointer is coarse (a touch screen has no hover),
 * with a larger target than it looks. */
export const MACHINE_ROW_ACTION = cn(
  "relative grid size-6 shrink-0 place-items-center rounded-md text-muted-foreground outline-none transition-[opacity,color,background-color] hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/50",
  "opacity-0 group-hover/row:opacity-100 group-has-[:focus-visible]/row:opacity-100 focus-visible:opacity-100",
  "[@media(pointer:coarse)]:opacity-100 [@media(pointer:coarse)]:before:absolute [@media(pointer:coarse)]:before:-inset-2 [@media(pointer:coarse)]:before:content-['']",
);

/** The branch whose Shell page a menu's rows open. */
export interface ShellBranch {
  projectId: string;
  branchName: string;
}

/**
 * The link to a branch's Shell page with its shell on this machine, for a
 * row's `actions`, before the cog. It never selects the row.
 */
export function MachineShellLink({ label, branch, onNavigate }: { label: string; branch: ShellBranch; onNavigate: () => void }) {
  const name = `Open a shell on ${label}`;
  return (
    <AppLink
      href={branchViewHref("shell", { ...branch, worker: label })}
      aria-label={name}
      title={`${name} (branch ${branch.branchName})`}
      onClick={onNavigate}
      // Its larger touch target ends where the cog's box starts, and lies over the cog's.
      className={cn(MACHINE_ROW_ACTION, "z-10 [@media(pointer:coarse)]:before:right-0")}
    >
      <SquareTerminal aria-hidden className="size-3.5" />
    </AppLink>
  );
}

/** The mark of a worker with a screen as the way to it, for a row's `actions`: it always shows, since it also says that
 * agents can use the screen. It never selects the row. */
export function MachineScreenLink({ computer, onNavigate }: { computer: string; onNavigate: () => void }) {
  return (
    // Its larger touch target ends where the next action's box starts.
    <ComputerScreenMark computer={computer} onNavigate={onNavigate} className={cn(MACHINE_ROW_ACTION, "z-10 opacity-100 [@media(pointer:coarse)]:before:right-0")}>
      <MousePointerClick aria-hidden className="size-3.5" />
    </ComputerScreenMark>
  );
}

/** The cog that opens a machine's settings, for a row's `actions`. It never selects the row. */
export function MachineSettingsButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={`Settings of ${label}`}
      title={`Settings of ${label}`}
      onClick={onClick}
      className={MACHINE_ROW_ACTION}
    >
      <Settings aria-hidden className="size-3.5" />
    </button>
  );
}

/**
 * What the desktop app adds to the row of its own worker on this computer
 * (this-computers-worker.tsx). `says`: what it says of that worker while it
 * doesn't simply run, in place of what the server knows of it (`busy`: it
 * starts or stops now; `error`: it didn't start; `title`: the whole of it).
 * `mark`: whether it is a worker or a remote, in place of a remote's access
 * level. `control`: its Start or Stop, which always shows at the row's end.
 * `under`: what stands under the row: what Stop asks first, or where the
 * projects go before the first start.
 */
export interface OwnRow {
  says: { text: string; tone: "muted" | "error"; busy: boolean; title?: string } | null;
  mark: ReactNode;
  control: ReactNode;
  under: ReactNode;
}

/**
 * A machine's row. `agents`: the account's agents running on it, null while
 * unknown or where it runs none (a remote, a shell). `slots`: the slots it
 * shows, command slots where a conversation picks its worker, terminals on
 * the Shell page. With `onSelect` the row is a button, highlighted on hover;
 * without, it only shows the machine (the Add dialog's preview, a remote a
 * chat can't run on, which `note` then explains in the stats' tooltip, or a
 * menu open while its worker can't change). Either way it is checked when
 * `selected`. `actions` (at most three) sit at its end, after the check
 * mark and outside the row's button, so using them never selects the row.
 * `labelNote`: a few muted words after the label, such as "· this computer".
 * `screenLinked`: one of the actions leads to the worker's screen, so no mark says that it has one.
 * `statusText`: what the row says of a machine that isn't connected instead of
 * "Disconnected", such as why it will be soon.
 * `refusal`: why it can't be picked in this menu though it could be in
 * another (`workerMoveRefusal`), in place of its status.
 * `own`: this computer's own worker, inside the desktop app.
 * Needs a TooltipProvider above it.
 */
export function WorkerRow({
  worker,
  slots,
  agents,
  selected = false,
  onSelect,
  actions = [],
  note,
  labelNote,
  screenLinked = false,
  statusText,
  refusal,
  own,
}: {
  worker: PromptWorker;
  slots: SlotKind;
  agents: number | null;
  selected?: boolean;
  onSelect?: () => void;
  actions?: ReactElement[];
  note?: ReactNode;
  labelNote?: ReactNode;
  screenLinked?: boolean;
  statusText?: string | null;
  refusal?: string | null;
  own?: OwnRow;
}) {
  const says = own?.says;
  const state = workerRowState(worker);
  const status = says ? { text: says.text, className: says.tone === "error" ? "line-clamp-3 text-destructive" : "text-muted-foreground" }
    : refusal ? { text: refusal, className: WARNING }
    : statusText && state === "offline" ? { text: statusText, className: "text-muted-foreground" } : statusNote(worker, state, slots);
  // Stats only while it reports them: connected, and not below the minimum.
  const stats = state === "ready" || state === "attention" || state === "repair" || state === "stale" || state === "stalled" ? workerStats(worker, slots, agents) : [];
  const selectable = !!onSelect && workerSelectable(worker) && !refusal;
  // Why this menu can't pick it is the line to read: the rest of the row fades, not that.
  const fade = !!onSelect && !!refusal ? "opacity-50" : undefined;
  const checked = selected;
  const check = checked ? <Check aria-hidden className={cn("size-3.5 shrink-0 text-primary", !selectable && "opacity-50")} /> : null;
  // The check and the actions sit over the row's top right, beside the label, so the lines under it keep the row's width.
  // A control takes their place: the check goes before it, and the actions under it. It and they cover the text's right
  // end then, so the description and the status stop before them.
  const trailing = own?.control ? (
    <>
      <span className="absolute right-1.5 top-1 z-10 flex items-center gap-1.5">
        {check}
        {own.control}
      </span>
      {actions.length ? <span className="absolute right-1 top-[25px] flex items-center">{actions}</span> : null}
    </>
  ) : checked || actions.length ? (
    <span className="absolute right-1.5 top-[3px] z-10 flex items-center gap-1">
      {check}
      {actions.length ? <span className="flex items-center">{actions}</span> : null}
    </span>
  ) : null;
  const reserve = own?.control ? (checked ? "pr-[86px]" : "pr-16") : [checked ? "pr-4" : "", checked ? "pr-11" : "pr-7", checked ? "pr-17" : "pr-12", checked ? "pr-23" : "pr-18"][Math.min(actions.length, 3)];
  const clearOfControl = own?.control ? "pr-16" : undefined;
  const body = (
    <>
      {says?.busy ? (
        <span aria-hidden className="mt-1 grid size-2 shrink-0 place-items-center">
          <Loader2 className="size-2.5 animate-spin text-muted-foreground" />
        </span>
      ) : (
        <span aria-hidden className={cn("mt-1 size-2 shrink-0 rounded-full", says?.tone === "error" ? "bg-destructive" : DOT[state], fade)} />
      )}
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        {/* The note and the badge go under a label they don't fit beside, rather than cutting the label short. */}
        <span className={cn("flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5", reserve, fade)}>
          <span className="truncate text-[12.5px] font-medium leading-4">{worker.label}</span>
          {labelNote ? <span className="shrink-0 text-[11px] leading-4 text-muted-foreground">{labelNote}</span> : null}
          {own?.mark ?? (worker.remote ? <RemoteAccessBadge access={worker.remoteAccess} /> : null)}
          {worker.computers?.length && !screenLinked ? <ScreenMark /> : null}
          {worker.keptAwake ? <KeptAwakeMark /> : null}
        </span>
        {worker.description ? <span className={cn("line-clamp-2 break-words text-[11px] leading-[14px] text-muted-foreground", clearOfControl, fade)}>{worker.description}</span> : null}
        {status ? (
          <span title={says?.title} className={cn("line-clamp-2 break-words text-[11px] leading-[14px]", clearOfControl, status.className)}>
            {status.text}
          </span>
        ) : null}
        {stats.length ? <WorkerStatsLine worker={worker} stats={stats} slots={slots} dim={state === "stale" || state === "stalled" || !!fade} lead={note} /> : null}
      </span>
    </>
  );
  const main = "flex min-w-0 flex-1 items-start gap-2.5 rounded-md px-2.5 pb-2 pt-[7px] text-left";
  const withUnder = (row: ReactElement) =>
    own?.under ? (
      <div className={cn("rounded-md", checked && "bg-muted")}>
        {row}
        {own.under}
      </div>
    ) : (
      row
    );
  if (!onSelect)
    return withUnder(
      <div className={cn("group/row relative flex w-full min-w-0 items-start rounded-md", checked && "bg-muted")}>
        <div className={main}>{body}</div>
        {trailing}
      </div>,
    );
  return withUnder(
    <div className={cn("group/row relative flex w-full min-w-0 items-start rounded-md transition-colors", checked ? "bg-muted" : selectable && "hover:bg-muted/50")}>
      <button
        type="button"
        disabled={!selectable}
        aria-pressed={selected}
        // A worker below the declared minimum, or one that takes no work, is listed with why, but cannot be chosen.
        // One that can't publish something says why, and what helps, in its settings too.
        title={state === "update" ? `${worker.label} needs an update: ${worker.updateRequired}`
          : state === "stalled" && worker.notTakingWork ? notTakingWorkExplanation(worker.label, worker.notTakingWork)
          : refusal ?? (state === "attention" ? worker.refusals?.map((refused) => `${refusedText(refused)}. ${refused.message}`).join("\n") : undefined)}
        onClick={onSelect}
        className={cn(
          main,
          "outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring/50",
          // What a machine is doing meanwhile stays easier to read than that it is gone.
          !selectable && cn("cursor-not-allowed", fade || says ? null : statusText && state === "offline" ? "[&>*]:opacity-75" : "[&>*]:opacity-50"),
        )}
      >
        {body}
      </button>
      {trailing}
    </div>,
  );
}
