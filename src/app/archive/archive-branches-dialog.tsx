import { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Archive, Loader2 } from "lucide-react";
import { archiveFrees } from "@ricsam/r5d-api/workspace-counting";
import { client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { AlsoArchiveForTeams, ArchiveFacts, ArchiveOutcomeList, ArchiveProgress, type ArchiveOutcome, type ArchiveStoppedProcess, type TeamArchiveChoice } from "./archive-dialog-parts";
import {
  ARCHIVES_UNAVAILABLE,
  ARCHIVES_UNAVAILABLE_MESSAGE,
  archiveErrorMessage,
  archiveRetryText,
  countBranches,
  countConversations,
  countFiles,
  countProcesses,
  countSchedules,
  formatSize,
  refreshAfterArchiveChange,
  refusalMessage,
  requestsByProject,
  sendArchiveRequest,
  type ArchiveBranchTarget,
  type ArchivePreview,
  type ArchivePreviewBranch,
  type BranchArchiveResult,
  type ProjectTarget,
} from "./archive-model";
import { usePrimaryBranch, useProjectBranchList } from "./use-archive";
import { refreshAfterTeamArchive } from "./session-archive-model";
import { PRODUCT_NAME } from "@/app/product-name";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** What archiving `branches` would do, one preview request per project (it changes nothing). */
function useArchivePreviews(branches: readonly ArchiveBranchTarget[], enabled = true) {
  const requests = useMemo(() => requestsByProject(branches), [branches]);
  const queries = useQueries({
    queries: requests.map((request) => ({
      queryKey: ["previewProjectBranchArchives", request.projectId, request.items.map((branch) => branch.branchId)],
      queryFn: () =>
        client.previewProjectBranchArchives({
          params: { projectId: request.projectId },
          body: { branches: request.items.map(({ branchName, branchId }) => ({ branchName, branchId })) },
        }),
      enabled,
      // Asked fresh each time a dialog opens: a conversation may have started since.
      staleTime: 0,
      gcTime: 0,
    })),
  });
  const failed = queries.find((query) => query.isError);
  const first = queries.find((query) => query.data)?.data?.payload;
  const previews = new Map(queries.flatMap((query) => query.data?.payload.branches ?? []).map((branch) => [branch.branchId, branch]));
  return {
    loading: !enabled || queries.some((query) => query.isPending),
    error: failed ? archiveErrorMessage(failed.error, "Could not check what archiving would do.") : null,
    retry: () => queries.forEach((query) => void (query.isError && query.refetch())),
    branches: previews,
    // Each request's answer, which says what only its branches hold together: what archiving them frees.
    parts: queries.flatMap((query): ArchivePreview[] => (query.data ? [query.data.payload] : [])),
    // Each project's key in team paths, which "Also archive it for <team>" names its branches by.
    repositoryKeys: new Map(requests.flatMap((request, index) => {
      const payload = queries[index]?.data?.payload;
      return payload ? [[request.projectId, payload.repositoryKey] as const] : [];
    })),
    // Storage without archive records refuses every branch alike: said once, not per branch.
    unavailable: [...previews.values()].some((branch) => branch.refusal?.code === ARCHIVES_UNAVAILABLE),
    // The account's offline workers and archive quota: the same in every project's answer.
    offlineWorkers: first?.offlineWorkers,
    quota: first?.quota,
  };
}

/** The sum of the previews' files or bytes; null when one is unknown. */
function total(previews: ReadonlyArray<ArchivePreviewBranch | undefined>, pick: (preview: ArchivePreviewBranch) => number | null): number | null {
  let sum = 0;
  for (const preview of previews) {
    const value = preview ? pick(preview) : null;
    if (value == null) return null;
    sum += value;
  }
  return sum;
}

/** The processes the previewed branches' archive stops, each with its branch. */
function stoppedProcesses(previews: ReadonlyArray<ArchivePreviewBranch | undefined>): ArchiveStoppedProcess[] {
  return previews.flatMap((preview) => (preview ? preview.processes.map((process) => ({ ...process, branchName: preview.branchName })) : []));
}

/** Why a branch can't be archived now, from its preview: a refusal, or what it would wait for (a person is refused at once). */
function blockedReason(preview: ArchivePreviewBranch | undefined, ignore?: string): string | null {
  if (!preview) return null;
  if (preview.waitsFor) return `${preview.waitsFor}. Stop it or let it finish, then archive.`;
  if (preview.refusal && preview.refusal.code !== ignore) return refusalMessage(preview.refusal);
  return null;
}

/** The reason shown on a branch's own line: not archiving's unavailability, which the dialog says once. */
function branchLineReason(preview: ArchivePreviewBranch | undefined, ignore?: string): string | null {
  return preview?.refusal?.code === ARCHIVES_UNAVAILABLE ? null : blockedReason(preview, ignore);
}

function previewLine(preview: ArchivePreviewBranch | undefined): string {
  if (!preview) return "…";
  const checkout = preview.files != null && preview.bytes != null ? `${countFiles(preview.files)} · ${formatSize(preview.bytes)}` : "size unknown";
  // What only its checkout holds, where storage measures it: what archiving it alone frees.
  const size = preview.own ? `${checkout}, ${formatSize(preview.own.bytes)} only in this branch` : checkout;
  const schedules = preview.schedules ? `${countSchedules(preview.schedules)} to pause` : null;
  const processes = preview.processes.length ? `${countProcesses(preview.processes.length)} to stop` : null;
  return [size, countConversations(preview.sessions), schedules, processes].filter(Boolean).join(" · ");
}

/** A branch's outcome from the archive request's answer for it. `counted`: the limits count each file once, so
 * its checkout's size by path, which the answer gives, is not what it freed. */
function archiveOutcome(branch: ArchiveBranchTarget, result: BranchArchiveResult | undefined, detail?: string, counted = false): ArchiveOutcome {
  const base = { key: branch.branchId, name: branch.branchName, detail };
  if (!result) return { ...base, status: "failed", message: "The server did not answer for this branch. Archive it again." };
  switch (result.status) {
    case "archived":
      return {
        ...base,
        status: "done",
        message: counted
          ? `Archived. Its checkout (${countFiles(result.files)}, ${formatSize(result.bytes)}) left every worker.`
          : `Archived. It freed ${countFiles(result.files)} (${formatSize(result.bytes)}).`,
      };
    case "refused":
      return { ...base, status: "refused", message: refusalMessage(result) };
    case "failed":
      return { ...base, status: "failed", message: result.error };
    case "queued":
      return { ...base, status: "waiting", message: result.message };
  }
}

/** A team the dialog offers "Also archive it for <team>" for: one of the user's teams that reads
 * sessions on branches the dialog archives and hasn't archived them for the team, with those branches and how many of
 * their sessions it reads. */
type OfferedTeam = { slug: string; name: string; branches: Array<{ branch: ArchiveBranchTarget; sessions: number }> };

function teamsToOffer(branches: readonly ArchiveBranchTarget[], previews: ReadonlyMap<string, ArchivePreviewBranch>): OfferedTeam[] {
  const teams = new Map<string, OfferedTeam>();
  for (const branch of branches)
    for (const reading of previews.get(branch.branchId)?.teams ?? []) {
      if (reading.archived) continue;
      const entry = teams.get(reading.team.slug) ?? { slug: reading.team.slug, name: reading.team.name, branches: [] };
      entry.branches.push({ branch, sessions: reading.sessions });
      teams.set(reading.team.slug, entry);
    }
  return [...teams.values()].sort((left, right) => left.name.localeCompare(right.name));
}

/** The checkbox's words for a team: the sessions it reads on the branches, and what staying unticked means. */
function teamChoice(team: OfferedTeam, total: number): TeamArchiveChoice {
  const name = team.name;
  const page = `on ${name}'s page and in teammates' sidebars, read-only,`;
  if (team.branches.length === 1) {
    const { branch, sessions } = team.branches[0]!;
    const reads = sessions === 0 ? "the branch" : sessions === 1 ? "its session" : `its ${sessions.toLocaleString()} sessions`;
    return {
      slug: team.slug,
      label: total === 1 ? `Also archive it for ${name}` : `Also archive ${branch.branchName} for ${name}`,
      detail: `${name} reads ${reads}. Unticked, ${sessions > 1 ? "they stay" : "it stays"} ${page} until ${name} archives the branch.`,
    };
  }
  const sessions = team.branches.reduce((sum, entry) => sum + entry.sessions, 0);
  const count = team.branches.length;
  const which = count === total ? (count === 2 ? "both" : `all ${count}`) : `${count} of them`;
  return {
    slug: team.slug,
    label: `Also archive them for ${name}`,
    detail: `${name} reads ${countSessions(sessions)} on ${which}. Unticked, they stay ${page} until ${name} archives the branches.`,
  };
}

const countSessions = (count: number) => `${count.toLocaleString()} ${count === 1 ? "session" : "sessions"}`;

/**
 * Archive branch… and Archive N branches: the
 * preview first (what leaves every worker, what is kept, the schedules that
 * pause, offline workers, what it frees and the quota), each branch's
 * refusal inline; Archive runs the archive in the request and shows each
 * branch's outcome. A person is refused at once while a conversation of the
 * branch runs, so the dialog never asks to wait.
 *
 * The owner's branch archive is theirs alone: teammates keep seeing its
 * sessions, frozen, until a team archives the branch. For each of the user's teams that reads sessions on it, the
 * dialog offers "Also archive it for <team>", unticked; the ticked teams archive it once the archive is accepted.
 */
export function ArchiveBranchesDialog({ branches, open, onOpenChange }: DialogProps & { branches: ArchiveBranchTarget[] }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const preview = useArchivePreviews(branches);
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<ArchiveOutcome[] | null>(null);
  const [ticked, setTicked] = useState<ReadonlySet<string>>(new Set());
  const several = branches.length > 1;
  const manyProjects = new Set(branches.map((branch) => branch.projectId)).size > 1;
  const detailOf = (branch: ArchiveBranchTarget) => (manyProjects ? branch.projectSlug : undefined);
  const archivable = branches.filter((branch) => {
    const branchPreview = preview.branches.get(branch.branchId);
    return branchPreview && !blockedReason(branchPreview);
  });
  const archivablePreviews = archivable.map((branch) => preview.branches.get(branch.branchId));
  const files = total(archivablePreviews, (branchPreview) => branchPreview.files);
  const bytes = total(archivablePreviews, (branchPreview) => branchPreview.bytes);
  // What archiving them takes out of the workspace's limits, each file once, where storage measures it.
  const frees = archiveFrees(preview.parts, new Set(archivable.map((branch) => branch.branchId)));
  const counted = preview.quota?.counted === "distinct";
  const schedules = archivablePreviews.reduce((sum, branchPreview) => sum + (branchPreview?.schedules ?? 0), 0);
  const processes = stoppedProcesses(archivablePreviews);
  const failedOutcomes = outcomes?.filter((outcome) => outcome.status === "failed") ?? [];
  const teams = teamsToOffer(archivable, preview.branches);

  /** "Also archive it for <team>": the ticked teams archive the branches whose archive was accepted, each branch's
   * outcome saying so. */
  const archiveForTeams = async (accepted: readonly ArchiveBranchTarget[]): Promise<Map<string, string[]>> => {
    const notes = new Map<string, string[]>();
    const note = (branchId: string, text: string) => notes.set(branchId, [...(notes.get(branchId) ?? []), text]);
    let archivedAny = false;
    for (const team of teams.filter((candidate) => ticked.has(candidate.slug)))
      for (const { branch } of team.branches) {
        if (!accepted.some((candidate) => candidate.branchId === branch.branchId)) continue;
        const repositoryKey = preview.repositoryKeys.get(branch.projectId);
        if (!repositoryKey) {
          note(branch.branchId, `Not archived for ${team.name}: archive it for the team from its team page.`);
          continue;
        }
        try {
          await sendArchiveRequest(() => client.archiveTeamBranch({ params: { team: team.slug }, body: { repositoryKey, branchName: branch.branchName } }));
          archivedAny = true;
          note(branch.branchId, `Archived for ${team.name} too.`);
        } catch (error) {
          note(branch.branchId, `Not archived for ${team.name}: ${apiErrorMessage(error, "archive it for the team from its team page.")}`);
        }
      }
    if (archivedAny) void refreshAfterTeamArchive();
    return notes;
  };

  const run = async (targets: readonly ArchiveBranchTarget[]) => {
    if (running || !targets.length) return;
    setRunning(true);
    setRetrying(null);
    const results = new Map<string, ArchiveOutcome>();
    await Promise.all(
      requestsByProject(targets).map(async (request) => {
        try {
          const { payload } = await sendArchiveRequest(
            () =>
              client.archiveProjectBranches({
                params: { projectId: request.projectId },
                body: { branches: request.items.map(({ branchName, branchId }) => ({ branchName, branchId })) },
              }),
            setRetrying,
          );
          for (const branch of request.items) {
            const result = payload.results.find((candidate) => candidate.branchId === branch.branchId);
            results.set(branch.branchId, archiveOutcome(branch, result, detailOf(branch), counted));
          }
        } catch (error) {
          // No answer for the request as a whole: the branch lists show which were archived.
          const message = archiveErrorMessage(error, "Could not archive the branches. Try again.");
          for (const branch of request.items) results.set(branch.branchId, { key: branch.branchId, name: branch.branchName, detail: detailOf(branch), status: "failed", message });
        }
      }),
    );
    // The archives accepted (archived, or waiting to be): the ticked teams archive those branches too.
    const accepted = targets.filter((branch) => ["done", "waiting"].includes(results.get(branch.branchId)?.status ?? ""));
    if (accepted.length && ticked.size) {
      for (const [branchId, notes] of await archiveForTeams(accepted)) {
        const outcome = results.get(branchId);
        if (outcome) results.set(branchId, { ...outcome, message: `${outcome.message} ${notes.join(" ")}` });
      }
    }
    void refreshAfterArchiveChange(targets.map((branch) => branch.projectId));
    setOutcomes((previous) => {
      // The first run lists every requested branch, those the preview refused included; a repeat replaces the outcomes it repeated.
      const base =
        previous ??
        branches.map((branch): ArchiveOutcome => ({
          key: branch.branchId,
          name: branch.branchName,
          detail: detailOf(branch),
          status: "refused",
          message: blockedReason(preview.branches.get(branch.branchId)) ?? "Not archived.",
        }));
      return base.map((outcome) => results.get(outcome.key) ?? outcome);
    });
    setRunning(false);
    setRetrying(null);
  };

  const allArchived = outcomes?.every((outcome) => outcome.status === "done") ?? false;
  const anyArchived = outcomes?.some((outcome) => outcome.status === "done") ?? false;
  const first = branches[0];
  const title = outcomes
    ? allArchived
      ? several
        ? `Archived ${countBranches(branches.length)}`
        : `Archived ${first?.branchName}`
      : several
        ? "Some branches were not archived"
        : `${first?.branchName} was not archived`
    : several
      ? `Archive ${countBranches(branches.length)}?`
      : `Archive ${first?.branchName}?`;
  const confirmBlocked = canonicalMutationsDisabled
    ? disabledReason
    : preview.loading
      ? "Checking what archiving would do…"
      : preview.unavailable
        ? ARCHIVES_UNAVAILABLE_MESSAGE
        : (preview.error ?? (archivable.length ? undefined : several ? "None of these branches can be archived now" : "This branch can't be archived now"));

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{title}</DialogTitle>
          <DialogDescription>
            {outcomes
              ? anyArchived
                ? several
                  ? "Archived branches left the sidebar's list and are under Archived; their pages stay readable. The others stay as they were."
                  : "It left the sidebar's list and is under Archived; its pages stay readable."
                : "Nothing was archived: the branches stay as they were."
              : several
                ? `Archived branches leave every worker and stop counting toward your workspace limits. Their files, commits and conversations stay on ${PRODUCT_NAME}, read-only, until you unarchive them.`
                : `An archived branch leaves every worker and stops counting toward your workspace limits. Its files, commits and conversations stay on ${PRODUCT_NAME}, read-only, until you unarchive it.`}
          </DialogDescription>
        </DialogHeader>
        {outcomes ? (
          <ArchiveOutcomeList outcomes={outcomes} label="Archive outcomes" />
        ) : (
          <>
            <ul aria-label="Branches to archive" className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
              {branches.map((branch) => {
                const branchPreview = preview.branches.get(branch.branchId);
                const blocked = branchLineReason(branchPreview);
                return (
                  <li key={branch.branchId} className="min-w-0">
                    <span className="break-all font-medium">{branch.branchName}</span>
                    {manyProjects ? <span className="text-muted-foreground"> · {branch.projectSlug}</span> : null}
                    {!preview.loading ? <span className="block text-xs text-muted-foreground">{previewLine(branchPreview)}</span> : null}
                    {blocked ? <span className="block text-xs text-destructive">{blocked}</span> : null}
                  </li>
                );
              })}
            </ul>
            {preview.loading ? (
              <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                <Loader2 className="size-4 animate-spin" />
                Checking what archiving would do…
              </p>
            ) : preview.error ? (
              <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
                {preview.error}
                <Button variant="outline" size="xs" onClick={preview.retry}>
                  Try again
                </Button>
              </div>
            ) : preview.unavailable ? (
              <p role="alert" className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                {ARCHIVES_UNAVAILABLE_MESSAGE}
              </p>
            ) : archivable.length ? (
              // What archiving the branches it can archive does; the others say why not.
              <>
                <ArchiveFacts
                  several={archivable.length > 1}
                  files={files}
                  bytes={bytes}
                  frees={frees}
                  schedules={schedules}
                  processes={processes}
                  offlineWorkers={preview.offlineWorkers}
                  quota={preview.quota}
                />
                <AlsoArchiveForTeams
                  choices={teams.map((team) => teamChoice(team, archivable.length))}
                  ticked={ticked}
                  disabled={running}
                  onToggle={(slug, on) =>
                    setTicked((previous) => {
                      const next = new Set(previous);
                      if (on) next.add(slug);
                      else next.delete(slug);
                      return next;
                    })
                  }
                />
              </>
            ) : null}
          </>
        )}
        {running ? (
          <ArchiveProgress>
            {archivable.length > 1 ? `Archiving ${countBranches(archivable.length)}…` : "Archiving…"}
            {retrying ? ` ${archiveRetryText(retrying, "archive")}` : ""}
          </ArchiveProgress>
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          {outcomes ? (
            <>
              {failedOutcomes.length ? (
                <Button
                  variant="outline"
                  disabled={running || canonicalMutationsDisabled}
                  onClick={() => void run(branches.filter((branch) => failedOutcomes.some((outcome) => outcome.key === branch.branchId)))}
                >
                  Archive again
                </Button>
              ) : null}
              <Button disabled={running} onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={running} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button disabled={running || !!confirmBlocked} title={confirmBlocked} onClick={() => void run(archivable)}>
                {running ? <Loader2 className="size-4 animate-spin" /> : <Archive className="size-4" />}
                {archivable.length > 1 ? `Archive ${countBranches(archivable.length)}` : "Archive branch"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Archive project…: every branch of the project, its primary
 * one included, previewed together; the project leaves the project list for
 * Archived projects. A refusal names what is in the way (a running
 * conversation, by name), and the project stays live.
 */
export function ArchiveProjectDialog({ project, open, onOpenChange }: DialogProps & { project: ProjectTarget }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const list = useProjectBranchList(project.id);
  const primaryBranch = usePrimaryBranch(project.id);
  const live = useMemo(
    () =>
      (list.data?.payload.branches ?? [])
        .filter((branch) => !branch.deletion)
        .map((branch): ArchiveBranchTarget => ({ projectId: project.id, projectSlug: project.slug, branchName: branch.branchName, branchId: branch.id })),
    [list.data, project.id, project.slug],
  );
  const archivedBefore = list.data?.payload.archived?.length ?? 0;
  const preview = useArchivePreviews(live, !!list.data);
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<ArchiveOutcome[] | null>(null);
  // The project archives its primary branch too: the preview's own refusal of it does not apply.
  const blocked = live.flatMap((branch) => {
    const reason = branchLineReason(preview.branches.get(branch.branchId), "primary_branch");
    return reason ? [{ branch, reason }] : [];
  });
  const previews = live.map((branch) => preview.branches.get(branch.branchId));
  const files = total(previews, (branchPreview) => branchPreview.files);
  const bytes = total(previews, (branchPreview) => branchPreview.bytes);
  // The project's archive takes every branch: what only they hold together, each file once.
  const frees = archiveFrees(preview.parts, new Set(live.map((branch) => branch.branchId)));
  const counted = preview.quota?.counted === "distinct";
  const schedules = previews.reduce((sum, branchPreview) => sum + (branchPreview?.schedules ?? 0), 0);
  const processes = stoppedProcesses(previews);
  const sessions = previews.reduce((sum, branchPreview) => sum + (branchPreview?.sessions ?? 0), 0);
  const listError = list.isError ? archiveErrorMessage(list.error, "Could not load the project's branches.") : null;
  const loading = list.isPending || preview.loading;

  const run = async () => {
    if (running) return;
    setRunning(true);
    setRetrying(null);
    setError(null);
    try {
      const { payload } = await sendArchiveRequest(() => client.archiveProject({ params: { projectId: project.id }, body: {} }), setRetrying);
      const byId = new Map(live.map((branch) => [branch.branchId, branch]));
      const branchOutcomes = (payload.status === "queued" ? [] : (payload.branches ?? [])).map((result) =>
        archiveOutcome(byId.get(result.branchId) ?? { projectId: project.id, projectSlug: project.slug, branchName: result.branchName, branchId: result.branchId }, result, undefined, counted),
      );
      // A refusal of the project as a whole is said once, above the branches' outcomes.
      if (payload.status === "refused") setError(refusalMessage(payload));
      setOutcomes(payload.status === "queued" ? [{ key: project.id, name: project.slug, status: "waiting", message: payload.message }] : branchOutcomes);
    } catch (cause) {
      setError(archiveErrorMessage(cause, "Could not archive the project. Try again."));
    } finally {
      void refreshAfterArchiveChange([project.id]);
      setRunning(false);
      setRetrying(null);
    }
  };

  const archived = outcomes !== null && !error && outcomes.every((outcome) => outcome.status === "done");
  const confirmBlocked = canonicalMutationsDisabled
    ? disabledReason
    : loading
      ? "Checking what archiving would do…"
      : preview.unavailable
        ? ARCHIVES_UNAVAILABLE_MESSAGE
        : (listError ?? preview.error ?? (blocked.length ? "Something in the project is still in use" : undefined));

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{archived ? `Archived ${project.slug}` : outcomes ? `${project.slug} was not archived` : `Archive ${project.slug}?`}</DialogTitle>
          <DialogDescription>
            {archived
              ? "The project left the project list for Archived projects. Unarchive it from its menu or the Archived view."
              : `Archiving a project archives every branch of it, the primary one included. It leaves the project list and takes no new branch or conversation; its files, commits and conversations stay on ${PRODUCT_NAME}, read-only, until you unarchive it.`}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {outcomes ? (
          <ArchiveOutcomeList outcomes={outcomes} label="Archive outcomes" />
        ) : loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Checking what archiving would do…
          </p>
        ) : listError || preview.error ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            {listError ?? preview.error}
            <Button variant="outline" size="xs" onClick={() => (listError ? void list.refetch() : preview.retry())}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <p className="text-sm">
              {countBranches(live.length)} · {files != null && bytes != null ? `${countFiles(files)} · ${formatSize(bytes)}` : "size unknown"} · {countConversations(sessions)}
              {archivedBefore ? (
                <span className="block text-xs text-muted-foreground">
                  {countBranches(archivedBefore)} archived before {archivedBefore === 1 ? "stays archived on its own" : "stay archived on their own"}.
                </span>
              ) : null}
            </p>
            {/* The branches it archives, the primary one first. */}
            <ul aria-label="Branches to archive" className="max-h-32 space-y-0.5 overflow-y-auto rounded-md border border-border px-3 py-2 text-xs">
              {[...live]
                .sort((a, b) => Number(b.branchName === primaryBranch) - Number(a.branchName === primaryBranch) || a.branchName.localeCompare(b.branchName))
                .map((branch) => (
                  <li key={branch.branchId} className="flex items-center gap-2">
                    <span className="break-all">{branch.branchName}</span>
                    {branch.branchName === primaryBranch ? <span className="rounded bg-muted px-1 text-[10px] font-medium text-muted-foreground">primary</span> : null}
                  </li>
                ))}
            </ul>
            {blocked.length ? (
              <ul aria-label="What is in the way" className="max-h-40 space-y-1 overflow-y-auto text-xs text-destructive">
                {blocked.map(({ branch, reason }) => (
                  <li key={branch.branchId}>
                    <span className="break-all font-medium">{branch.branchName}</span>: {reason}
                  </li>
                ))}
              </ul>
            ) : null}
            {preview.unavailable ? (
              <p role="alert" className="rounded-md border border-border bg-muted/30 p-3 text-sm text-muted-foreground">
                {ARCHIVES_UNAVAILABLE_MESSAGE}
              </p>
            ) : (
              <ArchiveFacts several={live.length > 1} files={files} bytes={bytes} frees={frees} schedules={schedules} processes={processes} offlineWorkers={preview.offlineWorkers} quota={preview.quota} />
            )}
          </>
        )}
        {running ? (
          <ArchiveProgress>
            Archiving {project.slug}…
            {retrying ? ` ${archiveRetryText(retrying, "archive")}` : ""}
          </ArchiveProgress>
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          {outcomes ? (
            <>
              {!archived ? (
                <Button variant="outline" disabled={running || canonicalMutationsDisabled} onClick={() => void run()}>
                  Archive again
                </Button>
              ) : null}
              <Button disabled={running} onClick={() => onOpenChange(false)}>
                Done
              </Button>
            </>
          ) : (
            <>
              <Button variant="outline" disabled={running} onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              <Button disabled={running || !!confirmBlocked} title={confirmBlocked} onClick={() => void run()}>
                {running ? <Loader2 className="size-4 animate-spin" /> : <Archive className="size-4" />}
                Archive project
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
