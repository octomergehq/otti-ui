import { useId, type ReactNode } from "react";
import { AlertTriangle, Archive, CheckCircle2, Clock, CloudOff, HardDrive, Loader2, MonitorX, PauseCircle, Terminal, XCircle } from "lucide-react";
import { archivedOwnPhrase } from "@ricsam/r5d-api/workspace-counting";
import { Checkbox } from "@/components/ui/checkbox";
import { cn } from "@/lib/utils";
import { countFiles, countProcesses, countSchedules, formatSize, type ArchiveFrees, type ArchivePreview, type ArchivePreviewProcess } from "./archive-model";
import { PRODUCT_NAME } from "@/app/product-name";

/** One line of what an archive does: an icon, what it is about, and the detail; `warning` marks the icon (the detail marks its own warning); `list` goes below it. */
export function ArchiveFact({ icon: Icon, title, children, warning, list }: { icon: typeof Archive; title: string; children: ReactNode; warning?: boolean; list?: ReactNode }) {
  return (
    <li className="flex gap-2">
      <Icon aria-hidden className={cn("mt-0.5 size-3.5 shrink-0 text-muted-foreground", warning && "text-amber-600 dark:text-amber-400")} />
      <div className="min-w-0">
        <p>
          <span className="font-medium text-foreground">{title}.</span> {children}
        </p>
        {list}
      </div>
    </li>
  );
}

/** The part of a fact that warns of a loss. */
function Warning({ children }: { children: ReactNode }) {
  return <span className="text-amber-700 dark:text-amber-300">{children}</span>;
}

const joinLabels = (labels: readonly string[]) => labels.join(", ");

/** A process the archive stops, with its branch's name for a dialog of several branches. */
export type ArchiveStoppedProcess = ArchivePreviewProcess & { branchName: string };

/** The processes still running in the archived checkouts, which the archive
 * stops: deleting a checkout stops every process started there, as
 * deleting the branch or a chat does. */
function StoppedProcesses({ several, processes }: { several: boolean; processes: readonly ArchiveStoppedProcess[] }) {
  const one = processes.length === 1;
  // Workers that are not connected: their processes are as they last reported them.
  const offline = [...new Set(processes.filter((process) => process.stale).map((process) => process.workerLabel))];
  return (
    <ArchiveFact
      icon={Terminal}
      title="Stops"
      warning
      list={
        <>
          <ul aria-label="Processes it stops" className="mt-1 max-h-32 list-disc overflow-y-auto pl-5">
            {processes.map((process) => (
              // One line each, cut to the dialog's width (the facts' list is min-w-0, so it can't widen the dialog);
              // the conversation's name, the longest part, comes last, and the whole line is the title.
              <li key={process.runId} className="truncate" title={`${process.command}${process.sessionName ? `\n${process.sessionName}` : ""}`}>
                {several ? <span className="text-foreground">{process.branchName}: </span> : null}
                {process.description ?? process.command}
                {` · ${process.workerLabel}${process.stale ? " (as last reported)" : ""}${process.sessionName ? ` · ${process.sessionName}` : ""}`}
              </li>
            ))}
          </ul>
          {offline.length ? (
            <p className="mt-1">
              <Warning>
                {`${joinLabels(offline)} ${offline.length === 1 ? "is" : "are"} not connected: ${offline.length === 1 ? "it stops its" : "they stop their"} processes when ${offline.length === 1 ? "it reconnects" : "they reconnect"}.`}
              </Warning>
            </p>
          ) : null}
        </>
      }
    >
      {countProcesses(processes.length)} still running in {several ? "their checkouts" : "its checkout"}: {one ? "it gets" : "each gets"} 10 seconds to shut down
      before it is killed.
    </ArchiveFact>
  );
}

/**
 * What archiving does: what leaves every
 * worker and what is kept, the processes it stops, the schedules that pause,
 * the offline workers that lose what they never synchronized (the archive
 * waits for no worker: it keeps the files as r5d last synchronized them), and
 * what it frees against the archive quota. Where storage has measured the
 * account, it frees what only the branches hold, each file once
 * (`frees`), and the quota counts what only archived branches keep; else both
 * count the checkouts by path (`files`, `bytes`).
 */
export function ArchiveFacts({
  several,
  files,
  bytes,
  frees,
  schedules,
  processes,
  offlineWorkers,
  quota,
}: {
  /** More than one branch: "their checkouts" rather than "its checkout". */
  several: boolean;
  /** The checkouts by path: what leaves every worker. */
  files: number | null;
  bytes: number | null;
  /** What the archive takes out of the workspace's limits, each file once (`atLeast`: no preview answered it for exactly
   * these branches); null where storage doesn't say. */
  frees: ArchiveFrees | null;
  schedules: number;
  processes: readonly ArchiveStoppedProcess[];
  offlineWorkers: ArchivePreview["offlineWorkers"] | undefined;
  quota: ArchivePreview["quota"] | undefined;
}) {
  // The quota counts what only archived branches keep, each file once (it grows by what the archive frees), or the
  // archived checkouts by path (it grows by theirs).
  const distinct = quota?.counted === "distinct";
  const growth = distinct ? (frees?.bytes ?? null) : bytes;
  const atLeast = distinct && frees?.atLeast ? "at least " : "";
  const after = quota?.usedBytes != null && growth != null ? quota.usedBytes + growth : null;
  // Only growth past the quota is refused.
  const overQuota = quota && after != null && growth! > 0 && after > quota.maxBytes;
  const its = several ? "their" : "its";
  const oneOffline = offlineWorkers?.length === 1;
  let freed: string;
  if (frees) freed = `${frees.atLeast ? "At least " : ""}${countFiles(frees.files)} (${formatSize(frees.bytes)}) of your workspace limits: ${archivedOwnPhrase(several)}.`;
  else if (files == null || bytes == null) freed = `${several ? "Their" : "Its"} size is unknown right now.`;
  // Counted once each, but not measured for these branches: what they free is not known, at most their checkouts.
  else if (distinct) {
    const phrase = archivedOwnPhrase(several);
    freed = `${phrase.charAt(0).toUpperCase()}${phrase.slice(1)}, of your workspace limits. ${several ? "Their checkouts hold" : "Its checkout holds"} ${countFiles(files)} (${formatSize(bytes)}).`;
  } else freed = `${countFiles(files)} (${formatSize(bytes)}) of your workspace limits.`;
  return (
    <ul className="min-w-0 space-y-1.5 rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
      <ArchiveFact icon={MonitorX} title="Leaves every worker">
        {several ? "Their checkouts are" : "Its checkout is"} deleted on each worker, with ignored files such as <code>node_modules/</code>, build output and{" "}
        <code>.env</code>: those are not kept.
      </ArchiveFact>
      {processes.length ? <StoppedProcesses several={several} processes={processes} /> : null}
      <ArchiveFact icon={Archive} title={`Kept on ${PRODUCT_NAME}, read-only`}>
        {several ? "Their" : "Its"} commits (pushed or not; nothing is pushed), {its} uncommitted and untracked files as {PRODUCT_NAME} last synchronized them, and {its}{" "}
        conversations. Unarchive to work on {several ? "them" : "it"} again.
      </ArchiveFact>
      {schedules > 0 ? (
        <ArchiveFact icon={PauseCircle} title="Pauses">
          {countSchedules(schedules)}, resumed from the next occurrence when you unarchive.
        </ArchiveFact>
      ) : null}
      {offlineWorkers?.length ? (
        <ArchiveFact icon={CloudOff} title="Offline workers" warning>
          {`${joinLabels(offlineWorkers)} ${oneOffline ? "is" : "are"} not connected. `}
          <Warning>
            {`What ${oneOffline ? "it" : "they"} changed in ${several ? "these branches" : "this branch"} and never synchronized is lost when ${oneOffline ? "it reconnects" : "they reconnect"}.`}
          </Warning>
        </ArchiveFact>
      ) : null}
      <ArchiveFact icon={HardDrive} title="Frees" warning={!!overQuota}>
        {freed}
        {quota
          ? ` Archive quota${distinct ? " (what only archived branches keep, each file once)" : ""}: ${quota.usedBytes != null ? `${formatSize(quota.usedBytes)} of ${formatSize(quota.maxBytes)} used` : `${formatSize(quota.maxBytes)}`}${after != null ? `, ${atLeast}${formatSize(after)} after archiving` : ""}.`
          : null}
        {overQuota ? <Warning> That is past your archive quota: delete archived branches you no longer need first.</Warning> : null}
      </ArchiveFact>
    </ul>
  );
}

/** One requested branch's outcome after the request answered. */
export type ArchiveOutcome = { key: string; name: string; detail?: string; status: "done" | "refused" | "failed" | "waiting"; message: string };

const OUTCOME_ICONS = {
  done: { Icon: CheckCircle2, className: "text-emerald-600 dark:text-emerald-400" },
  refused: { Icon: XCircle, className: "text-destructive" },
  failed: { Icon: AlertTriangle, className: "text-amber-600 dark:text-amber-400" },
  waiting: { Icon: Clock, className: "text-muted-foreground" },
} as const;

/** Each branch's outcome: done, refused with its reason, failed with what to do, or waiting. */
export function ArchiveOutcomeList({ outcomes, label }: { outcomes: readonly ArchiveOutcome[]; label: string }) {
  return (
    <ul aria-label={label} className="max-h-60 space-y-1.5 overflow-y-auto text-sm">
      {outcomes.map((outcome) => {
        const { Icon, className } = OUTCOME_ICONS[outcome.status];
        return (
          <li key={outcome.key} className="flex gap-2">
            <Icon aria-hidden className={cn("mt-0.5 size-4 shrink-0", className)} />
            <span className="min-w-0">
              <span className="break-all font-medium">{outcome.name}</span>
              {outcome.detail ? <span className="text-muted-foreground"> · {outcome.detail}</span> : null}
              <span className={cn("block text-xs", outcome.status === "refused" ? "text-destructive" : "text-muted-foreground")}>{outcome.message}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}

/** The line under a running request: what it does, and why it is asked again while its answer is lost. */
export function ArchiveProgress({ children }: { children: ReactNode }) {
  return (
    <p role="status" className="flex items-start gap-2 text-sm text-muted-foreground">
      <Loader2 aria-hidden className="mt-0.5 size-4 shrink-0 animate-spin" />
      <span>{children}</span>
    </p>
  );
}

/** One team the archive dialogs offer to archive for too: its slug, the checkbox's words and what unticked means. */
export type TeamArchiveChoice = { slug: string; label: string; detail: string };

/**
 * "Also archive it for <team>": one checkbox for each of the
 * user's teams that reads what the dialog archives and hasn't archived it for the team, unticked. The owner's archive
 * is theirs alone: the team gets it only when they tick the team.
 */
export function AlsoArchiveForTeams({
  choices,
  ticked,
  onToggle,
  disabled,
}: {
  choices: readonly TeamArchiveChoice[];
  ticked: ReadonlySet<string>;
  onToggle: (slug: string, ticked: boolean) => void;
  disabled?: boolean;
}) {
  const id = useId();
  if (!choices.length) return null;
  return (
    <fieldset className="grid min-w-0 gap-2">
      <legend className="sr-only">For your teams</legend>
      {choices.map((choice, index) => {
        const checkboxId = `${id}-${index}`;
        const on = ticked.has(choice.slug);
        return (
          <div key={choice.slug} className={cn("flex min-w-0 gap-2.5 rounded-md border border-border p-3 transition-colors", on && "border-primary/50 bg-primary/[0.03]")}>
            <Checkbox
              id={checkboxId}
              checked={on}
              disabled={disabled}
              aria-describedby={`${checkboxId}-detail`}
              className="mt-0.5"
              onCheckedChange={(value) => onToggle(choice.slug, value === true)}
            />
            <div className="min-w-0 flex-1">
              <label htmlFor={checkboxId} className={cn("block text-sm font-medium [overflow-wrap:anywhere]", !disabled && "cursor-pointer")}>
                {choice.label}
              </label>
              <p id={`${checkboxId}-detail`} className="mt-0.5 text-xs text-muted-foreground [overflow-wrap:anywhere]">
                {choice.detail}
              </p>
            </div>
          </div>
        );
      })}
    </fieldset>
  );
}
