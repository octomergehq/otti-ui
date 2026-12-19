/**
 * Settings → Usage: what the account holds and
 * runs against its limits, each with the share of the limit it takes and
 * where the limit comes from (its plan, an administrator, the default):
 *
 * - the storage, where the workspace and the conversations share it: what
 *   each holds of the plan's limit, warned of from 80% and full at 100%, when
 *   agents take no new work;
 * - the synchronized workspace's files, storage (where it holds its limit
 *   alone) and checkouts, each file counted once where storage has measured
 *   the account, with what every branch's copy comes to beside them;
 * - what uses the workspace: each project, opened to its branches (largest
 *   first, each with what it adds, with Archive… for a branch no worker needs
 *   any more), and the account's own files;
 * - what the conversations hold: their
 *   transcripts and stored media, and the largest ones, to open or delete;
 * - the archive quota, which archived branches count toward instead (what
 *   only they keep, where storage has measured the account);
 * - the agents that run at once.
 *
 * The totals refresh every 10 seconds while the page is open; the breakdown
 * whenever the workspace changes (a new snapshot), the largest conversations
 * whenever their total does and every 30 seconds.
 */
import { useEffect, useId, useState, type ReactNode } from "react";
import { Link, useNavigate } from "@richie-router/react";
import { keepPreviousData } from "@tanstack/react-query";
import { Archive, ArrowUpRight, BarChart3, ChevronRight, FolderOpen, Loader2, Trash2 } from "lucide-react";
import { api, queryClient } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { Callout } from "@/app/onboarding/onboarding-ui";
import { useArchiveDialogs } from "@/app/archive/archive-dialogs";
import { countBranches, countFiles, formatSize, isIdleBranch, IDLE_SUGGESTION_DAYS } from "@/app/archive/archive-model";
import { usePrimaryBranch, useProjectBranchList } from "@/app/archive/use-archive";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { getChatSessionHref, navigateToChatSession } from "@/app/chat/session-navigation";
import { forgetDeletedChat } from "@/app/chat/chat-session-registry";
import { markNewChatsDeleted } from "@/app/chat/new-chat-queue";
import { DeleteChatProcesses, refreshChatLists } from "@/app/components/ChatActionsMenu";
import { useSidebarPins } from "@/app/components/sidebar-pins";
import type { ProjectUsageView, StorageView, UsageByProjectView, UsageConversationsView, UsageView } from "../../../../contract";
import { BRANCH_ADDS_SENTENCE, COUNTED_ONCE_SENTENCE } from "@ricsam/r5d-api/workspace-counting";
import {
  branchUsageRows,
  countedOnce,
  everyCopy,
  formatCount,
  limitSourceLabel,
  percentText,
  storageTone,
  usagePercent,
  usageTone,
  workspaceFullest,
  type UsageTone,
} from "../usage-model";
import {
  EmptyState,
  ErrorState,
  formatDateTime,
  formatRelativeTime,
  LoadingState,
  RowMenu,
  SettingsCard,
  SettingsPage,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
} from "../settings-ui";
import { PRODUCT_NAME } from "@/app/product-name";

const BAR_TONES: Record<UsageTone, string> = { normal: "bg-primary", near: "bg-amber-500", full: "bg-destructive" };
const PERCENT_TONES: Record<UsageTone, string> = {
  normal: "text-foreground",
  near: "text-amber-700 dark:text-amber-300",
  full: "text-destructive",
};
/** Branches a project shows before Show all. */
const BRANCHES_SHOWN = 10;

/** A bar of `percent` (past 100 it stays full), with a sliver for a little in use. */
function MeterBar({ percent, used, tone, label, valueText }: { percent: number; used: number; tone: UsageTone; label: string; valueText: string }) {
  const width = Math.min(100, Math.max(percent, used > 0 ? 1 : 0));
  return (
    <div
      role="meter"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.min(100, percent)}
      aria-valuetext={valueText}
      className="h-2 w-full overflow-hidden rounded-full bg-muted"
    >
      <div className={cn("h-full rounded-full transition-[width] duration-500 ease-out", BAR_TONES[tone])} style={{ width: `${width}%` }} />
    </div>
  );
}

/**
 * One limit: its name, what is used of it and the share in whole percent,
 * then its bar. `atLimit` tones a reached limit that refuses nothing (agents
 * wait instead) as close to it rather than full.
 */
function UsageMeter({ label, hint, used, limit, value, note, atLimit = "full" }: {
  label: string;
  hint?: string;
  used: number;
  limit: number;
  /** "137,111 of 200,000". */
  value: string;
  note?: ReactNode;
  atLimit?: "full" | "near";
}) {
  const percent = usagePercent(used, limit);
  const measured = usageTone(used, limit);
  const tone = measured === "full" ? atLimit : measured;
  const shown = percentText(used, limit);
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-sm font-medium">
          {label}
          {hint ? <span className="font-normal text-muted-foreground"> · {hint}</span> : null}
        </p>
        <p className="text-sm tabular-nums">
          <span className="text-muted-foreground">{value}</span>
          <span aria-hidden className="text-muted-foreground"> · </span>
          <span className={cn("font-semibold", PERCENT_TONES[tone])}>{shown}</span>
        </p>
      </div>
      <MeterBar percent={percent} used={used} tone={tone} label={label} valueText={`${value}, ${shown}`} />
      {note ? <p className="text-xs text-muted-foreground">{note}</p> : null}
    </div>
  );
}

/** The one source of meters that share it ("Pro plan"), or null when each names its own. */
function sharedSource(labels: readonly string[]): string | null {
  return new Set(labels).size === 1 ? labels[0]! : null;
}

/** What to do when the workspace is close to a limit or at it: shown above everything else. */
function WorkspaceLimitNotice({ usage }: { usage: UsageView }) {
  // Where the workspace's bytes are the shared storage's, StorageLimitNotice says it.
  const fullest = workspaceFullest(usage.workspace, { bytes: !usage.storage.shared });
  const tone = usageTone(fullest.used, fullest.limit);
  if (tone === "normal") return null;
  const percent = usagePercent(fullest.used, fullest.limit);
  const over = percent > 100;
  const archived = (
    <Button asChild size="sm" variant="outline" className={TOUCH_BUTTON}>
      <Link to={APP_ROUTE_PATHS.archived}>
        <Archive aria-hidden />
        Archive branches
      </Link>
    </Button>
  );
  if (fullest.label === "checkouts")
    return (
      <Callout tone={tone === "full" ? "error" : "warn"} role={tone === "full" ? "alert" : "status"} title={tone === "full" ? "Your workspace holds as many checkouts as it can." : "Your workspace is close to its checkout limit."} actions={archived}>
        <p>Each branch has a checkout. {tone === "full" ? "No new branch can be created" : "New branches can't be created once it's reached"}: archive or delete branches you no longer need.</p>
      </Callout>
    );
  const what = fullest.label === "files" ? "file" : "storage";
  return (
    <Callout
      tone={tone === "full" ? "error" : "warn"}
      role={tone === "full" ? "alert" : "status"}
      title={tone === "full" ? (over ? `Your workspace is over its ${what} limit.` : `Your workspace has reached its ${what} limit.`) : `Your workspace is close to its ${what} limit.`}
      actions={archived}
    >
      <p>
        {tone === "full"
          ? "It can't grow until it's under the limit again: a worker with new files stops for review, and new branches can't be created. "
          : `It's at ${percentText(fullest.used, fullest.limit)}. Once it's full, a worker with new files stops for review, and new branches can't be created. `}
        Archive branches you no longer need, delete them, or remove files no branch needs. Editing and deleting files keep working.
      </p>
    </Callout>
  );
}

/** Scrolls to the section the address names (`#storage`, `#conversations`: the run gate's refusal links the
 * conversations) once the page has what it shows. */
function useSectionFromAddress(ready: boolean) {
  useEffect(() => {
    if (!ready || typeof window === "undefined") return;
    const id = window.location.hash.slice(1);
    if (id !== "storage" && id !== "conversations") return;
    const frame = window.requestAnimationFrame(() => document.getElementById(id)?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [ready]);
}

const scrollToSection = (id: string) => document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });

/** What to do when the storage the workspace and the conversations share is close to its limit or at it: shown above
 * everything else. At the limit agents take no new work (the run gate's `storage_full`). */
function StorageLimitNotice({ usage }: { usage: UsageView }) {
  const { storage } = usage;
  const tone = storageTone(storage);
  if (tone === "normal") return null;
  const full = tone === "full";
  return (
    <Callout
      tone={full ? "error" : "warn"}
      role={full ? "alert" : "status"}
      title={full ? "Your storage is full." : "Your storage is close to its limit."}
      actions={
        <>
          <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} onClick={() => scrollToSection("conversations")}>
            Largest conversations
          </Button>
          <Button asChild size="sm" variant="outline" className={TOUCH_BUTTON}>
            <Link to={APP_ROUTE_PATHS.archived}>
              <Archive aria-hidden />
              Archive branches
            </Link>
          </Button>
        </>
      }
    >
      <p>
        {full
          ? `Your workspace and your conversations hold ${formatSize(storage.usedBytes)} of ${formatSize(storage.limitBytes)}, so agents take no new work and your workspace can't grow. `
          : `Your workspace and your conversations hold ${percentText(storage.usedBytes, storage.limitBytes)} of it. Once it's full, agents take no new work and your workspace can't grow. `}
        Delete conversations you no longer need, archive or delete branches, or remove files. A response already being written finishes, and reading, deleting and archiving keep working.
      </p>
    </Callout>
  );
}

/** The shared storage: one bar of what the workspace and the conversations hold of the limit, each its own part, in
 * the tone of the whole. Past the limit the bar stays full, the parts in proportion. */
function StorageMeter({ storage }: { storage: StorageView }) {
  const percent = usagePercent(storage.usedBytes, storage.limitBytes);
  const tone = usageTone(storage.usedBytes, storage.limitBytes);
  const shown = percentText(storage.usedBytes, storage.limitBytes);
  const value = `${formatSize(storage.usedBytes)} of ${formatSize(storage.limitBytes)}`;
  const scale = Math.max(storage.usedBytes, storage.limitBytes);
  const parts = [
    { label: "Workspace", bytes: storage.workspaceBytes, className: BAR_TONES[tone] },
    { label: "Conversations", bytes: storage.conversationBytes, className: cn(BAR_TONES[tone], "opacity-50") },
  ];
  return (
    <div className="min-w-0 space-y-2">
      <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-3 gap-y-0.5">
        <p className="text-sm font-medium">
          Storage<span className="font-normal text-muted-foreground"> · workspace and conversations</span>
        </p>
        <p className="text-sm tabular-nums">
          <span className="text-muted-foreground">{value}</span>
          <span aria-hidden className="text-muted-foreground"> · </span>
          <span className={cn("font-semibold", PERCENT_TONES[tone])}>{shown}</span>
        </p>
      </div>
      <div
        role="meter"
        aria-label="Storage"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.min(100, percent)}
        aria-valuetext={`${value}, ${shown}: the workspace ${formatSize(storage.workspaceBytes)}, conversations ${formatSize(storage.conversationBytes)}`}
        className="flex h-2 w-full gap-px overflow-hidden rounded-full bg-muted"
      >
        {parts.map((part) =>
          part.bytes > 0 ? (
            <div
              key={part.label}
              className={cn("h-full transition-[width] duration-500 ease-out first:rounded-l-full last:rounded-r-full", part.className)}
              // A sliver for a little, so a part that is there always shows.
              style={{ width: `${scale > 0 ? Math.max((part.bytes / scale) * 100, 1) : 0}%` }}
            />
          ) : null,
        )}
      </div>
      <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
        {parts.map((part) => (
          <li key={part.label} className="flex items-center gap-1.5">
            <span aria-hidden className={cn("size-2 rounded-full", part.className)} />
            {part.label}
            <span className="tabular-nums text-foreground">{formatSize(part.bytes)}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The storage the workspace and the conversations share: only where they share it. */
function StorageSection({ usage }: { usage: UsageView }) {
  const { storage, plan } = usage;
  if (!storage.shared) return null;
  return (
    <SettingsSection
      id="storage"
      title="Storage"
      description="Your synchronized workspace and your conversations share this storage. Once they fill it, agents take no new work and your workspace can't grow until you free space. Archived branches count toward the archive quota instead."
      docs={{ page: "platform/usage", anchor: "storage" }}
    >
      <SettingsCard className="space-y-3">
        <StorageMeter storage={storage} />
        <p className="border-t pt-3 text-xs text-muted-foreground">Limit: {limitSourceLabel(storage.source, plan)}</p>
      </SettingsCard>
    </SettingsSection>
  );
}

/** What the Workspace section says it holds: the files your workers synchronize and, once storage counts each file once,
 * the rule; where its bytes are the storage it shares with the conversations, that they count there. */
function workspaceDescription(storageShared: boolean, once: boolean): string {
  const what = `The files your workers synchronize: every branch's checkout, and your instructions, skills, plans and memory.${once ? ` ${COUNTED_ONCE_SENTENCE}` : ""}`;
  return storageShared ? `${what} Their size counts toward your storage, above; archived branches don't count.` : `${what} Archived branches don't count.`;
}

function WorkspaceSection({ usage }: { usage: UsageView }) {
  const { workspace, plan } = usage;
  // Where its bytes are the storage it shares with the conversations, the Storage section shows them against it.
  const storageShared = usage.storage.shared;
  const once = countedOnce(workspace);
  // What every branch's copy comes to, beside what the limits count each file once.
  const copies = everyCopy(workspace, workspace.byPath, once);
  const sources = [limitSourceLabel(workspace.limits.source.files, plan), ...(storageShared ? [] : [limitSourceLabel(workspace.limits.source.bytes, plan)])];
  const shared = sharedSource(sources);
  const changed = formatRelativeTime(workspace.updatedAt);
  const footer = [
    shared ? `Limits: ${shared}` : null,
    storageShared ? `Holds ${formatSize(workspace.bytes)} of your storage` : null,
    workspace.updatedAt && changed ? (
      <span key="changed">
        Workspace last changed{" "}
        <time dateTime={workspace.updatedAt} title={formatDateTime(workspace.updatedAt)}>
          {changed}
        </time>
      </span>
    ) : (
      "Nothing synchronized yet"
    ),
  ].filter(Boolean);
  return (
    <SettingsSection
      id="workspace"
      title="Workspace"
      description={workspaceDescription(storageShared, once)}
      docs={{ page: "platform/usage", anchor: "workspace" }}
    >
      <SettingsCard className="space-y-5">
        <UsageMeter
          label="Files"
          used={workspace.files}
          limit={workspace.limits.files}
          value={`${formatCount(workspace.files)} of ${formatCount(workspace.limits.files)}`}
          note={shared ? null : sources[0]}
        />
        {storageShared ? null : (
          <UsageMeter
            label="Storage"
            used={workspace.bytes}
            limit={workspace.limits.bytes}
            value={`${formatSize(workspace.bytes)} of ${formatSize(workspace.limits.bytes)}`}
            note={shared ? null : sources[1]}
          />
        )}
        <UsageMeter
          label="Checkouts"
          hint="one per branch"
          used={workspace.checkouts}
          limit={workspace.limits.checkouts}
          value={`${formatCount(workspace.checkouts)} of ${formatCount(workspace.limits.checkouts)}`}
        />
        <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
          {copies ? (
            <p className="tabular-nums">
              Counting every branch's copy, it holds {countFiles(copies.files)} ({formatSize(copies.bytes)}).
            </p>
          ) : null}
          <p>
            {footer.map((part, index) => (
              <span key={index}>
                {index ? " · " : null}
                {part}
              </span>
            ))}
          </p>
        </div>
      </SettingsCard>
    </SettingsSection>
  );
}

type Limits = UsageView["workspace"]["limits"];

/** A count and its share of a limit, right-aligned: "120,333" over "60%". Unknown: a dash. Spans only: it sits in buttons too.
 * A column from `sm` up; on phones `PhoneTotals` says the same under the name. */
function ShareCell({ value, limit, format }: { value: number | null; limit: number; format: (value: number) => string }) {
  if (value === null)
    return (
      <span className="hidden text-right text-sm text-muted-foreground sm:block" title="Not reported by this server's storage yet">
        —
      </span>
    );
  return (
    <span className="hidden min-w-0 text-right sm:block">
      <span className="block text-sm tabular-nums">{format(value)}</span>
      <span className="block text-xs tabular-nums text-muted-foreground">{percentText(value, limit)}</span>
    </span>
  );
}

/** On phones, a row's files and storage under its name: "10 files (90%) · 149 KiB (<1%)", after `label` ("Adds"). */
function PhoneTotals({ files, bytes, limits, label }: { files: number | null; bytes: number | null; limits: Limits; label?: string }) {
  return (
    <span className="block text-xs tabular-nums text-muted-foreground sm:hidden">
      {label ? `${label} ` : null}
      {files === null ? "—" : `${countFiles(files)} (${percentText(files, limits.files)})`}
      {" · "}
      {bytes === null ? "—" : `${formatSize(bytes)} (${percentText(bytes, limits.bytes)})`}
    </span>
  );
}

/** Rows of the breakdown: the name, then files and storage columns from `sm` up (on phones under the name). */
const ROW_GRID = "grid grid-cols-[minmax(0,1fr)] items-center gap-x-3 sm:grid-cols-[minmax(0,1fr)_7rem_7rem]";
/** A branch's row: its ⋯ menu in a column of its own. */
const BRANCH_GRID = "grid grid-cols-[minmax(0,1fr)_2.75rem] items-center gap-x-2 sm:grid-cols-[minmax(0,1fr)_7rem_7rem_2.25rem] sm:gap-x-3";
/** A name that wraps on phones, where the whole of it matters (branch names share long prefixes), and is cut short beside the columns. */
const NAME = "[overflow-wrap:anywhere] sm:truncate";

/** A part of the workspace that opens to show its own parts. */
function DisclosureRow({ title, subtitle, files, bytes, limits, children }: {
  title: ReactNode;
  subtitle?: ReactNode;
  files: number | null;
  bytes: number | null;
  limits: Limits;
  /** What it opens to; rendered only while open. */
  children: () => ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const panel = useId();
  return (
    <li className="min-w-0">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={open ? panel : undefined}
        onClick={() => setOpen((value) => !value)}
        className={cn(ROW_GRID, "min-h-14 w-full px-3 py-2.5 text-left outline-none transition-colors hover:bg-muted/40 focus-visible:bg-muted/40")}
      >
        <span className="flex min-w-0 items-center gap-2">
          <ChevronRight aria-hidden className={cn("size-4 shrink-0 text-muted-foreground transition-transform", open && "rotate-90")} />
          <span className="min-w-0">
            <span className={cn("block text-sm font-medium", NAME)}>{title}</span>
            {subtitle ? <span className="block truncate text-xs text-muted-foreground">{subtitle}</span> : null}
            <PhoneTotals files={files} bytes={bytes} limits={limits} />
          </span>
        </span>
        <ShareCell value={files} limit={limits.files} format={formatCount} />
        <ShareCell value={bytes} limit={limits.bytes} format={formatSize} />
      </button>
      {open ? (
        <div id={panel} className="border-t bg-muted/20 pb-2 pl-6">
          {children()}
        </div>
      ) : null}
    </li>
  );
}

/** The column headings of the breakdown's rows (from `sm` up): `indent` past a row's chevron, `grid` a branch row's. */
function BreakdownHeader({ first, indent = false, grid = ROW_GRID }: { first: string; indent?: boolean; grid?: string }) {
  return (
    <div aria-hidden className={cn(grid, "hidden px-3 pb-1 text-xs font-medium text-muted-foreground sm:grid")}>
      <span className={indent ? "pl-6" : undefined}>{first}</span>
      <span className="text-right">Files</span>
      <span className="text-right">Storage</span>
      {grid === BRANCH_GRID ? <span /> : null}
    </div>
  );
}

/** One project's branches, largest first, with what to do about a branch no worker needs any more. Where storage
 * measures what each branch alone holds, each counts what it adds, its checkout's size under its name. */
function ProjectBranches({ project, limits, updatedAt }: { project: UsageByProjectView["projects"][number] & { projectId: string }; limits: Limits; updatedAt: string | null }) {
  const projectId = project.projectId;
  const query = api.getProjectUsage.useQuery({
    queryKey: ["getProjectUsage", projectId, updatedAt ?? ""],
    queryData: { params: { projectId } },
    placeholderData: keepPreviousData,
  });
  const primary = usePrimaryBranch(projectId);
  const branchList = useProjectBranchList(projectId);
  const openDialog = useArchiveDialogs();
  const navigate = useNavigate();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const [expanded, setExpanded] = useState(false);
  const view: ProjectUsageView | null = query.data?.status === 200 ? query.data.payload : null;
  if (!view)
    return query.isError ? (
      <div className="px-3 py-3">
        <ErrorState message={apiErrorMessage(query.error, `Could not read ${project.slug}'s branches.`)} onRetry={() => void query.refetch()} />
      </div>
    ) : (
      <div className="px-3">
        <LoadingState label={`Reading ${project.slug}'s branches…`} />
      </div>
    );
  if (!view.branches.length) return <p className="px-3 py-3 text-sm text-muted-foreground">No live branches: everything of this project is archived or deleted.</p>;
  const details = new Map((branchList.data?.status === 200 ? branchList.data.payload.branches : []).map((branch) => [branch.id, branch]));
  const { adds, rows } = branchUsageRows(view.branches);
  const shown = expanded ? rows : rows.slice(0, BRANCHES_SHOWN);
  return (
    <div className="min-w-0 pt-2">
      {adds ? <p className="px-3 pb-2 text-xs text-muted-foreground">{BRANCH_ADDS_SENTENCE}</p> : null}
      <BreakdownHeader first="Branch" grid={BRANCH_GRID} />
      <ul aria-label={`Branches of ${project.slug}`} className="divide-y divide-border/60">
        {shown.map((branch) => {
          const isPrimary = primary !== undefined && branch.branchName === primary;
          const detail = details.get(branch.branchId);
          const merged = !isPrimary && detail?.state.merged === true;
          const idle = !isPrimary && !!detail && isIdleBranch(detail);
          return (
            <li key={branch.branchId} className={cn(BRANCH_GRID, "min-h-12 py-1.5 pl-3 pr-1")}>
              <div className="min-w-0">
                <p className={cn("font-mono text-[13px]", NAME)} title={branch.branchName}>
                  {branch.branchName}
                </p>
                {isPrimary || merged || idle ? (
                  <p className="mt-0.5 flex flex-wrap gap-1">
                    {isPrimary ? <StatusBadge tone="info">Primary</StatusBadge> : null}
                    {merged ? <StatusBadge tone="ok">Merged</StatusBadge> : null}
                    {idle ? <StatusBadge title={`No conversation for ${IDLE_SUGGESTION_DAYS} days or more`}>Idle</StatusBadge> : null}
                  </p>
                ) : null}
                <PhoneTotals files={branch.counted.files} bytes={branch.counted.bytes} limits={limits} label={adds ? "Adds" : undefined} />
                {branch.checkout ? (
                  <p className="text-xs tabular-nums text-muted-foreground" title="Everything its checkout holds, the files other branches hold too included">
                    Checkout: {countFiles(branch.checkout.files)} · {formatSize(branch.checkout.bytes)}
                  </p>
                ) : null}
              </div>
              <ShareCell value={branch.counted.files} limit={limits.files} format={formatCount} />
              <ShareCell value={branch.counted.bytes} limit={limits.bytes} format={formatSize} />
              <RowMenu
                label={`Actions for ${branch.branchName}`}
                className="justify-self-end md:size-8"
                items={[
                  {
                    label: "Open files",
                    icon: FolderOpen,
                    onSelect: () => void navigate({ to: APP_ROUTE_PATHS.branchCode, params: { projectId, branchName: branch.branchName } }),
                  },
                  {
                    label: isPrimary ? "Archive… (only with its project)" : "Archive…",
                    icon: Archive,
                    disabled: isPrimary || primary === undefined || canonicalMutationsDisabled,
                    onSelect: () =>
                      openDialog({ kind: "archive", branches: [{ projectId, projectSlug: view.slug, branchName: branch.branchName, branchId: branch.branchId }] }),
                  },
                ]}
              />
            </li>
          );
        })}
      </ul>
      {canonicalMutationsDisabled && disabledReason ? <p className="px-3 pt-2 text-xs text-muted-foreground">{disabledReason}</p> : null}
      {view.branches.length > BRANCHES_SHOWN ? (
        <Button type="button" variant="ghost" className={cn("mt-1 w-full text-muted-foreground", TOUCH_BUTTON)} onClick={() => setExpanded((value) => !value)}>
          {expanded ? "Show fewer" : `Show all (${view.branches.length})`}
        </Button>
      ) : null}
    </div>
  );
}

/** The account's own files outside its projects, top-level part by part. */
function AccountParts({ parts, limits }: { parts: UsageByProjectView["account"]["parts"]; limits: Limits }) {
  if (!parts.length) return <p className="px-3 py-3 text-sm text-muted-foreground">None.</p>;
  return (
    <div className="min-w-0 pt-2">
      <BreakdownHeader first="File or folder" />
      <ul aria-label="Your account's files" className="divide-y divide-border/60">
        {parts.map((part) => (
          <li key={part.name} className={cn(ROW_GRID, "min-h-11 py-1.5 pl-3 pr-1")}>
            <span className="min-w-0">
              <span className={cn("block font-mono text-[13px]", NAME)} title={part.name}>
                {part.directory ? `${part.name}/` : part.name}
              </span>
              <PhoneTotals files={part.files} bytes={part.bytes} limits={limits} />
            </span>
            <ShareCell value={part.files} limit={limits.files} format={formatCount} />
            <ShareCell value={part.bytes} limit={limits.bytes} format={formatSize} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** What uses the workspace: each project, then the account's own files. */
function WorkspaceBreakdown({ usage }: { usage: UsageView }) {
  const { limits, updatedAt } = usage.workspace;
  // Read again whenever the workspace changes: a new snapshot is a new key.
  const query = api.getUsageByProject.useQuery({
    queryKey: ["getUsageByProject", updatedAt ?? ""],
    queryData: {},
    placeholderData: keepPreviousData,
  });
  const view = query.data?.status === 200 ? query.data.payload : null;
  let content: ReactNode;
  if (!view)
    content = query.isError ? (
      <ErrorState message={apiErrorMessage(query.error, "Could not read what uses your workspace.")} onRetry={() => void query.refetch()} />
    ) : (
      <LoadingState label="Reading your workspace…" />
    );
  else if (!view.projects.length && !view.account.parts.length) content = <EmptyState>Your workspace is empty: nothing is synchronized yet.</EmptyState>;
  else {
    const names = view.account.parts.slice(0, 4).map((part) => part.name).join(", ");
    content = (
      <div className="min-w-0">
        <BreakdownHeader first="Project" indent />
        <ul aria-label="What uses your workspace" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
          {view.projects.map((project) => (
            <DisclosureRow
              key={project.slug}
              title={project.slug}
              subtitle={project.projectId ? countBranches(project.branches) : "No project of yours has this name"}
              files={project.files}
              bytes={project.bytes}
              limits={limits}
            >
              {() =>
                project.projectId ? (
                  <ProjectBranches project={{ ...project, projectId: project.projectId }} limits={limits} updatedAt={updatedAt} />
                ) : (
                  <p className="px-3 py-3 text-sm text-muted-foreground">These files are in projects/{project.slug}, which no project of yours uses.</p>
                )
              }
            </DisclosureRow>
          ))}
          {view.account.parts.length ? (
            <DisclosureRow
              title="Your account's files"
              subtitle={names + (view.account.parts.length > 4 ? ", …" : "")}
              files={view.account.files}
              bytes={view.account.bytes}
              limits={limits}
            >
              {() => <AccountParts parts={view.account.parts} limits={limits} />}
            </DisclosureRow>
          ) : null}
        </ul>
      </div>
    );
  }
  return (
    <SettingsSection
      id="by-project"
      title="What uses your workspace"
      description={
        // Each part's files once, and each branch what it adds, once storage has measured the account.
        view?.counted === "distinct" && countedOnce(usage.workspace)
          ? "What each project and your account's own files hold, largest first. Open a project to see what each of its branches adds, and archive the ones you no longer need."
          : "Each project's branches and your account's own files, largest first. Open a project to see its branches and archive the ones you no longer need."
      }
    >
      {content}
    </SettingsSection>
  );
}

/** Conversations the section lists before Show more, and after. */
const CONVERSATIONS_SHOWN = 10;
const CONVERSATIONS_MORE = 50;

type UsageConversation = UsageConversationsView["conversations"][number];
const conversationName = (conversation: Pick<UsageConversation, "name">) => conversation.name?.trim() || "Untitled conversation";

/** Two parts of one whole on one bar: the transcripts, then the stored media. */
function CompositionBar({ parts, label }: { parts: { bytes: number; className: string }[]; label: string }) {
  const total = parts.reduce((sum, part) => sum + part.bytes, 0);
  return (
    <div role="img" aria-label={label} className="flex h-2 w-full gap-px overflow-hidden rounded-full bg-muted">
      {total > 0
        ? parts.map((part, index) =>
            part.bytes > 0 ? (
              <div
                key={index}
                className={cn("h-full transition-[width] duration-500 ease-out first:rounded-l-full last:rounded-r-full", part.className)}
                // A sliver for a little, so a part that is there always shows.
                style={{ width: `${Math.max((part.bytes / total) * 100, 1)}%` }}
              />
            ) : null,
          )
        : null}
    </div>
  );
}

function ConversationsSection({ usage }: { usage: UsageView }) {
  const { conversations } = usage;
  const parts = [
    { label: "Messages and tool results", bytes: conversations.transcriptBytes, className: "bg-primary", dot: "bg-primary" },
    { label: "Images and files the models saw", bytes: conversations.mediaBytes, className: "bg-primary/45", dot: "bg-primary/45" },
    { label: "Command output", bytes: conversations.outputBytes ?? 0, className: "bg-primary/20", dot: "bg-primary/20" },
  ];
  return (
    <SettingsSection
      id="conversations"
      title="Conversations"
      description={
        usage.storage.shared
          ? "What your conversations hold: their messages, tool calls and results, the images and files stored for their models, and the output of their agents' commands, at full size. They share your storage with your workspace: archived conversations count too, and deleting a conversation frees its space."
          : "What your conversations hold: their messages, tool calls and results, the images and files stored for their models, and the output of their agents' commands, at full size. Archived conversations count too; deleting a conversation frees its space. They count toward no limit of your account."
      }
      docs={{ page: "platform/usage", anchor: "conversations" }}
    >
      <SettingsCard className="space-y-4">
        <div className="flex min-w-0 flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
          <p className="text-2xl font-semibold tabular-nums tracking-tight">{formatSize(conversations.bytes)}</p>
          <p className="text-sm text-muted-foreground">
            in {formatCount(conversations.conversations)} {conversations.conversations === 1 ? "conversation" : "conversations"}
          </p>
        </div>
        <CompositionBar
          parts={parts}
          label={`${formatSize(conversations.transcriptBytes)} of messages and tool results, ${formatSize(conversations.mediaBytes)} of images and files, ${formatSize(conversations.outputBytes ?? 0)} of command output`}
        />
        <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs text-muted-foreground">
          {parts.map((part) => (
            <li key={part.label} className="flex items-center gap-1.5">
              <span aria-hidden className={cn("size-2 rounded-full", part.dot)} />
              {part.label}
              <span className="tabular-nums text-foreground">{formatSize(part.bytes)}</span>
            </li>
          ))}
        </ul>
        {conversations.pending ? (
          <p className="flex items-center gap-1.5 border-t pt-3 text-xs text-muted-foreground" role="status">
            <Loader2 aria-hidden className="size-3.5 animate-spin" />
            Still measuring {formatCount(conversations.pending)} {conversations.pending === 1 ? "conversation" : "conversations"}: they're added within minutes.
          </p>
        ) : null}
      </SettingsCard>
      <LargestConversations usage={usage} />
    </SettingsSection>
  );
}

/** Where a conversation is, under its name: its project and branch (or the workspace), whose sub-agent it is, when it last changed. */
function conversationWhere(conversation: UsageConversation): string {
  const place = conversation.target.type === "project" ? `${conversation.projectSlug ?? "Project"} · ${conversation.target.branchName}` : "Your workspace";
  const parent = conversation.parent ? `Sub-agent of “${conversationName(conversation.parent)}”` : null;
  const changed = formatRelativeTime(conversation.lastActiveAt);
  return [place, parent, changed ? `active ${changed}` : null].filter(Boolean).join(" · ");
}

/** The largest conversations, each with its share of the largest one, to open or delete. */
function LargestConversations({ usage }: { usage: UsageView }) {
  const [more, setMore] = useState(false);
  const [deleting, setDeleting] = useState<UsageConversation | null>(null);
  const navigate = useNavigate();
  const limit = more ? CONVERSATIONS_MORE : CONVERSATIONS_SHOWN;
  // Read again whenever the total changes (a conversation grew, or one went),
  // and every 30 seconds for what changes no size: a name, an archive.
  const query = api.getUsageConversations.useQuery({
    queryKey: ["getUsageConversations", limit, usage.conversations.bytes, usage.conversations.conversations],
    queryData: { query: { limit } },
    placeholderData: keepPreviousData,
    refetchInterval: 30_000,
  });
  const view = query.data?.status === 200 ? query.data.payload : null;
  // The dialog names the conversation as the list reads it now: it may still grow while the dialog is open.
  const deletingNow = deleting ? (view?.conversations.find((conversation) => conversation.sessionId === deleting.sessionId) ?? deleting) : null;
  if (!view)
    return query.isError ? (
      <ErrorState message={apiErrorMessage(query.error, "Could not read your largest conversations.")} onRetry={() => void query.refetch()} />
    ) : (
      <LoadingState label="Reading your conversations…" />
    );
  if (!view.conversations.length) return <EmptyState>No conversation holds anything yet.</EmptyState>;
  const largest = view.conversations[0]!.bytes;
  const open = (conversation: UsageConversation) => navigateToChatSession(navigate, conversation.target, conversation.sessionId);
  return (
    <div className="min-w-0 space-y-1">
      <p className="px-1 pt-2 text-xs font-medium text-muted-foreground">Largest conversations</p>
      <ul aria-label="Largest conversations" className="min-w-0 divide-y overflow-hidden rounded-lg border bg-card">
        {view.conversations.map((conversation) => (
          <li key={conversation.sessionId} className="grid min-h-14 grid-cols-[minmax(0,1fr)_auto_2.75rem] items-center gap-x-3 py-2 pl-3 pr-1 sm:grid-cols-[minmax(0,1fr)_9rem_2.25rem]">
            <div className="min-w-0">
              <a
                href={getChatSessionHref(conversation.target, conversation.sessionId)}
                onClick={(event) => {
                  if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                  event.preventDefault();
                  open(conversation);
                }}
                className={cn("block text-sm font-medium outline-none hover:underline focus-visible:underline", NAME)}
                title={conversationName(conversation)}
              >
                {conversationName(conversation)}
              </a>
              <p className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-muted-foreground">
                <span className="min-w-0 truncate">{conversationWhere(conversation)}</span>
                {conversation.archived ? <StatusBadge>Archived</StatusBadge> : null}
              </p>
            </div>
            <div className="min-w-0 text-right">
              <p className="text-sm tabular-nums">{formatSize(conversation.bytes)}</p>
              <div aria-hidden className="ml-auto mt-1 hidden h-1 w-full overflow-hidden rounded-full bg-muted sm:block">
                <div className="ml-auto h-full rounded-full bg-primary/70" style={{ width: `${largest > 0 ? Math.max((conversation.bytes / largest) * 100, 2) : 0}%` }} />
              </div>
              {conversation.mediaBytes > 0 ? (
                <p className="hidden text-[11px] tabular-nums text-muted-foreground sm:block" title="Images and files stored for its model">
                  {formatSize(conversation.mediaBytes)} images
                </p>
              ) : null}
              {(conversation.outputBytes ?? 0) > 0 ? (
                <p className="hidden text-[11px] tabular-nums text-muted-foreground sm:block" title="The output of its agents' commands">
                  {formatSize(conversation.outputBytes ?? 0)} output
                </p>
              ) : null}
            </div>
            <RowMenu
              label={`Actions for ${conversationName(conversation)}`}
              className="justify-self-end md:size-8"
              items={[
                { label: "Open", icon: ArrowUpRight, onSelect: () => open(conversation) },
                { label: "Delete…", icon: Trash2, destructive: true, separated: true, onSelect: () => setDeleting(conversation) },
              ]}
            />
          </li>
        ))}
      </ul>
      {view.conversations.length >= CONVERSATIONS_SHOWN && (more || usage.conversations.conversations > CONVERSATIONS_SHOWN) ? (
        <Button type="button" variant="ghost" className={cn("mt-1 w-full text-muted-foreground", TOUCH_BUTTON)} onClick={() => setMore((value) => !value)}>
          {more ? "Show fewer" : `Show the ${Math.min(CONVERSATIONS_MORE, usage.conversations.conversations)} largest`}
        </Button>
      ) : null}
      {deletingNow ? <DeleteConversationDialog conversation={deletingNow} onClose={() => setDeleting(null)} /> : null}
    </div>
  );
}

/** Delete… of a listed conversation: what the chat's own Delete does, then the page reads its usage again. */
function DeleteConversationDialog({ conversation, onClose }: { conversation: UsageConversation; onClose: () => void }) {
  const mutation = api.deleteProjectSession.useMutation();
  const pins = useSidebarPins();
  const [error, setError] = useState<string | null>(null);
  const name = conversationName(conversation);
  const remove = async () => {
    setError(null);
    try {
      await mutation.mutateAsync({ params: { sessionId: conversation.sessionId } });
      forgetDeletedChat(conversation.sessionId);
      markNewChatsDeleted({ sessionIds: [conversation.sessionId] });
      if (conversation.target.type === "project" && pins?.isSessionPinned(conversation.sessionId)) pins.toggleSessionPin(conversation.sessionId, conversation.target.projectId);
      onClose();
      await Promise.all([
        refreshChatLists(conversation.target),
        queryClient.invalidateQueries({ queryKey: ["getChatTags"] }),
        queryClient.invalidateQueries({ queryKey: ["getUsage"] }),
        queryClient.invalidateQueries({ queryKey: ["getUsageConversations"] }),
        queryClient.invalidateQueries({ queryKey: ["getStorage"] }),
      ]);
    } catch (cause) {
      setError(apiErrorMessage(cause, "This conversation could not be deleted."));
    }
  };
  return (
    <Dialog open onOpenChange={(next) => !next && !mutation.isPending && onClose()}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Delete conversation?</DialogTitle>
          <DialogDescription>
            This permanently deletes “{name}” and frees its {formatSize(conversation.bytes)}: {PRODUCT_NAME} erases its messages, tool results, images and files within
            minutes. Its sub-agents are kept, files the agent saved on your workers stay there, and its branch stays as it is. This can't be undone.
          </DialogDescription>
        </DialogHeader>
        <DeleteChatProcesses sessionId={conversation.sessionId} />
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <div className="flex justify-end gap-2">
          <Button variant="outline" className={TOUCH_BUTTON} onClick={onClose} disabled={mutation.isPending}>
            Cancel
          </Button>
          <Button variant="destructive" className={TOUCH_BUTTON} onClick={() => void remove()} disabled={mutation.isPending}>
            {mutation.isPending ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
            Delete conversation
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function ArchiveSection({ usage }: { usage: UsageView }) {
  const { archive, plan } = usage;
  // Once storage has measured the account, the quota counts what only archived branches keep, each file once;
  // a file a live branch also holds counts toward the workspace. Before that, their files by path.
  const once = countedOnce(usage.workspace) && !!archive.byPath;
  const copies = everyCopy(archive, archive.byPath, once);
  const held = once ? `${countBranches(archive.branches)} archived, ${countFiles(archive.files)} only they keep` : `${countBranches(archive.branches)} archived, ${countFiles(archive.files)}`;
  return (
    <SettingsSection
      id="archive"
      title="Archive"
      description={
        once
          ? `Archived branches leave your workers and your workspace limits. ${PRODUCT_NAME} keeps their files: what only archived branches keep counts toward this quota instead, each file once.`
          : `Archived branches leave your workers and your workspace limits. ${PRODUCT_NAME} keeps their files, which count toward this quota instead.`
      }
      docs={{ page: "platform/archiving" }}
      actions={
        <Button asChild size="sm" variant="outline" className={TOUCH_BUTTON}>
          <Link to={APP_ROUTE_PATHS.archived}>
            <Archive aria-hidden />
            Archived
          </Link>
        </Button>
      }
    >
      <SettingsCard className="space-y-3">
        <UsageMeter
          label="Storage"
          used={archive.bytes}
          limit={archive.quotaBytes}
          value={`${formatSize(archive.bytes)} of ${formatSize(archive.quotaBytes)}`}
          note={`Quota: ${limitSourceLabel(archive.source, plan)}`}
        />
        <div className="space-y-1 border-t pt-3 text-xs text-muted-foreground">
          <p>{archive.branches ? held : "Nothing is archived."}</p>
          {archive.branches && copies ? (
            <p className="tabular-nums">
              Counting every archived branch's copy, they hold {countFiles(copies.files)} ({formatSize(copies.bytes)}).
            </p>
          ) : null}
        </div>
      </SettingsCard>
    </SettingsSection>
  );
}

function AgentsSection({ usage, billing }: { usage: UsageView; billing: boolean }) {
  const { agents, plan } = usage;
  const waiting = agents.queued ? `${agents.queued} waiting to start` : null;
  let body: ReactNode;
  if (agents.limit === null)
    body = (
      <p className="text-sm">
        <span className="font-medium tabular-nums">{formatCount(agents.running)} running</span>
        {waiting ? <span className="text-muted-foreground">, {waiting}</span> : null}
        <span className="text-muted-foreground">
          . Your account has no limit of its own: this {PRODUCT_NAME} server runs at most {formatCount(agents.serverLimit)} agents at once, for all accounts together.
        </span>
      </p>
    );
  else if (agents.limit === 0 && billing && !plan)
    body = (
      <Callout
        tone="info"
        title="Agents run with a plan."
        actions={
          <Button asChild size="sm" className={TOUCH_BUTTON}>
            <Link to={APP_ROUTE_PATHS.plans}>Choose a plan</Link>
          </Button>
        }
      >
        <p>Everything you set up stays yours. Your agents start once you have a plan.</p>
      </Callout>
    );
  else
    body = (
      <UsageMeter
        label="Running"
        used={agents.running}
        limit={agents.limit}
        value={`${formatCount(agents.running)} of ${formatCount(agents.limit)}`}
        atLimit="near"
        note={[
          agents.limit === 0 ? "Your account's limit is 0: it starts no agents until an administrator raises it" : null,
          agents.limit > 0 && agents.running >= agents.limit ? "At your limit: new agents wait until one of yours ends" : null,
          waiting,
          `Limit: ${limitSourceLabel(agents.source === "administrator" ? "default" : agents.source, plan)}`,
        ]
          .filter(Boolean)
          .join(" · ")}
      />
    );
  return (
    <SettingsSection
      id="agents"
      title="Agents at once"
      description="How many of your agents run at the same time. More wait in a queue and start by themselves as runs end."
      docs={{ page: "get-started/add-worker", anchor: "agents-running-at-once" }}
    >
      <SettingsCard>{body}</SettingsCard>
    </SettingsSection>
  );
}

export function UsagePage() {
  const query = api.getUsage.useQuery({ queryKey: ["getUsage"], queryData: {}, refetchInterval: 10_000 });
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const usage = query.data?.status === 200 ? query.data.payload : null;
  const billing = settings.data?.status === 200 ? settings.data.payload.installation.billing : false;
  useSectionFromAddress(!!usage);
  return (
    <SettingsPage
      title="Workspace & limits"
      description="What your account holds and runs, against its limits."
      docs={{ page: "platform/usage" }}
      actions={
        <Button asChild size="sm" variant="outline" className={TOUCH_BUTTON}>
          <Link to={APP_ROUTE_PATHS.usage}>
            <BarChart3 aria-hidden />
            Token &amp; model usage
          </Link>
        </Button>
      }
    >
      {usage ? (
        <>
          <StorageLimitNotice usage={usage} />
          <WorkspaceLimitNotice usage={usage} />
          <StorageSection usage={usage} />
          <WorkspaceSection usage={usage} />
          <WorkspaceBreakdown usage={usage} />
          <ConversationsSection usage={usage} />
          <ArchiveSection usage={usage} />
          <AgentsSection usage={usage} billing={billing} />
        </>
      ) : query.isError ? (
        <ErrorState message={apiErrorMessage(query.error, "Could not load your usage.")} onRetry={() => void query.refetch()} />
      ) : (
        <LoadingState label="Loading your usage…" />
      )}
    </SettingsPage>
  );
}
