import { useMemo, useState } from "react";
import { ArchiveRestore, Loader2 } from "lucide-react";
import { api, client } from "@/api/client";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { ArchiveOutcomeList, ArchiveProgress, type ArchiveOutcome } from "./archive-dialog-parts";
import {
  archiveErrorMessage,
  archiveRetryText,
  archivedBranchTarget,
  countBranches,
  countConversations,
  countFiles,
  formatDay,
  formatSize,
  isArchivedProject,
  refreshAfterArchiveChange,
  refusalMessage,
  requestsByProject,
  sendArchiveRequest,
  type ArchivedBranchTarget,
  type BranchRestoreResult,
  type ProjectTarget,
} from "./archive-model";
import { usePrimaryBranch, useProjectBranchList } from "./use-archive";

type DialogProps = { open: boolean; onOpenChange: (open: boolean) => void };

/** A branch's outcome from the unarchive request's answer for it. */
function restoreOutcome(branch: Pick<ArchivedBranchTarget, "archivedId" | "branchName">, result: BranchRestoreResult | undefined, detail?: string): ArchiveOutcome {
  const base = { key: branch.archivedId, name: branch.branchName, detail };
  if (!result) return { ...base, status: "failed", message: "The server did not answer for this branch. Unarchive it again." };
  if (result.status === "restored") {
    const kept = result.skipped.length
      ? ` ${result.skipped.length === 1 ? "One conversation's memory folder stayed" : `${result.skipped.length} conversations' memory folders stayed`} out: something was at ${result.skipped.length === 1 ? "its" : "their"} place.`
      : "";
    return { ...base, status: "done", message: `Unarchived.${kept}` };
  }
  return result.status === "refused" ? { ...base, status: "refused", message: refusalMessage(result) } : { ...base, status: "failed", message: result.error };
}

/** Whether the workspace's limits count each file once: storage has measured the account. Unknown (not read
 * yet) counts as measured, as nearly every account is; Settings → Usage reads the same answer. */
function useCountedOnce(): boolean {
  const usage = api.getUsage.useQuery({ queryKey: ["getUsage"], queryData: {} });
  return usage.data?.status === 200 ? usage.data.payload.workspace.measured !== false : true;
}

/** What returns, in one line: the files to the workspace and every worker, the conversations to taking messages, and
 * what counts toward the workspace's limits again: what no live branch holds, each file once, where storage counts
 * each file once (`once`), else the files themselves. */
function returnsLine(branches: ReadonlyArray<Pick<ArchivedBranchTarget, "files" | "bytes" | "sessionCount">>, once: boolean) {
  const files = branches.reduce((sum, branch) => sum + branch.files, 0);
  const bytes = branches.reduce((sum, branch) => sum + branch.bytes, 0);
  const sessions = branches.reduce((sum, branch) => sum + (branch.sessionCount ?? 0), 0);
  const several = branches.length > 1;
  const their = several ? "Their" : "Its";
  const conversations = sessions ? `, and ${their.toLowerCase()} ${countConversations(sessions)} ${sessions === 1 ? "takes" : "take"} messages again` : "";
  if (once)
    return `${several ? "Their checkouts" : "Its checkout"} (${countFiles(files)}, ${formatSize(bytes)}) ${several ? "return" : "returns"} to the workspace and every worker${conversations}. What no live branch holds counts toward your workspace limits again, each file once.`;
  return `${their} ${countFiles(files)} (${formatSize(bytes)}) return to the workspace and every worker${conversations}. ${several ? "They count" : "It counts"} toward your workspace limits again.`;
}

/**
 * Unarchive: the branches come back as they were, under their names. Every
 * worker receives their files and sets up
 * each checkout again, installing dependencies again (ignored files were not
 * kept). Refused when the files would take the workspace past its limits,
 * with the numbers, or when something is at a checkout's place.
 */
export function UnarchiveBranchesDialog({ branches, open, onOpenChange }: DialogProps & { branches: ArchivedBranchTarget[] }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const once = useCountedOnce();
  const projectsQuery = api.getProjects.useQuery({ queryKey: ["getProjects"], queryData: {} });
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<ArchiveOutcome[] | null>(null);
  const several = branches.length > 1;
  const manyProjects = new Set(branches.map((branch) => branch.projectId)).size > 1;
  const detailOf = (branch: ArchivedBranchTarget) => (manyProjects ? branch.projectSlug : undefined);
  // Unarchiving a branch of an archived project unarchives the project with its primary branch.
  const archivedProjects = (projectsQuery.data?.payload ?? []).filter((project) => isArchivedProject(project) && branches.some((branch) => branch.projectId === project.id));
  const failed = outcomes?.filter((outcome) => outcome.status === "failed") ?? [];

  const run = async (targets: readonly ArchivedBranchTarget[]) => {
    if (running || !targets.length) return;
    setRunning(true);
    setRetrying(null);
    const results = new Map<string, ArchiveOutcome>();
    await Promise.all(
      requestsByProject(targets).map(async (request) => {
        try {
          const { payload } = await sendArchiveRequest(
            () =>
              client.unarchiveProjectBranches({
                params: { projectId: request.projectId },
                body: { branches: request.items.map((branch) => ({ branchName: branch.branchName, branchId: branch.archivedId })) },
              }),
            setRetrying,
          );
          for (const branch of request.items)
            results.set(branch.archivedId, restoreOutcome(branch, payload.results.find((result) => result.branchId === branch.archivedId), detailOf(branch)));
        } catch (error) {
          const message = archiveErrorMessage(error, "Could not unarchive the branches. Try again.");
          for (const branch of request.items) results.set(branch.archivedId, { key: branch.archivedId, name: branch.branchName, detail: detailOf(branch), status: "failed", message });
        }
      }),
    );
    void refreshAfterArchiveChange(targets.map((branch) => branch.projectId));
    // A repeat replaces the outcomes it repeated, in their place.
    setOutcomes((previous) => (previous ?? branches.map((branch) => results.get(branch.archivedId)!)).map((outcome) => results.get(outcome.key) ?? outcome));
    setRunning(false);
    setRetrying(null);
  };

  const allRestored = outcomes?.every((outcome) => outcome.status === "done") ?? false;
  const first = branches[0];
  const title = outcomes
    ? allRestored
      ? several
        ? `Unarchived ${countBranches(branches.length)}`
        : `Unarchived ${first?.branchName}`
      : several
        ? "Some branches were not unarchived"
        : `${first?.branchName} was not unarchived`
    : several
      ? `Unarchive ${countBranches(branches.length)}?`
      : `Unarchive ${first?.branchName}?`;

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{title}</DialogTitle>
          <DialogDescription>
            {outcomes ? (
              allRestored ? (
                `Every worker receives ${several ? "their" : "its"} files and sets up ${several ? "each checkout" : "its checkout"} again by itself, installing dependencies again.`
              ) : (
                `${several ? "Branches that were not unarchived stay" : "It stays"} archived, as ${several ? "they were" : "it was"}.`
              )
            ) : (
              <>
                {several ? "They come back as they were archived" : "It comes back as it was archived"}, uncommitted changes included. Every worker receives{" "}
                {several ? "their" : "its"} files and sets up {several ? "each checkout" : "its checkout"} again by itself, installing dependencies again: ignored files such
                as <code>node_modules/</code> and <code>.env</code> were not kept.
              </>
            )}
          </DialogDescription>
        </DialogHeader>
        {outcomes ? (
          <ArchiveOutcomeList outcomes={outcomes} label="Unarchive outcomes" />
        ) : (
          <>
            {several ? (
              <ul aria-label="Branches to unarchive" className="max-h-48 space-y-1.5 overflow-y-auto text-sm">
                {branches.map((branch) => (
                  <li key={branch.archivedId} className="min-w-0">
                    <span className="break-all font-medium">{branch.branchName}</span>
                    {manyProjects ? <span className="text-muted-foreground"> · {branch.projectSlug}</span> : null}
                    <span className="block text-xs text-muted-foreground">
                      {countFiles(branch.files)} · {formatSize(branch.bytes)}
                      {branch.sessionCount != null ? ` · ${countConversations(branch.sessionCount)}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}
            <p className="text-sm">{returnsLine(branches, once)}</p>
            {archivedProjects.map((project) => (
              <p key={project.id} className="rounded-md border border-border bg-muted/30 p-3 text-xs text-muted-foreground">
                Project <span className="font-medium text-foreground">{project.slug}</span> is archived: unarchiving brings it back with its primary branch.
              </p>
            ))}
          </>
        )}
        {running ? (
          <ArchiveProgress>
            {several ? `Unarchiving ${countBranches(branches.length)}…` : "Unarchiving…"}
            {retrying ? ` ${archiveRetryText(retrying, "unarchive")}` : ""}
          </ArchiveProgress>
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          {outcomes ? (
            <>
              {failed.length ? (
                <Button
                  variant="outline"
                  disabled={running || canonicalMutationsDisabled}
                  onClick={() => void run(branches.filter((branch) => failed.some((outcome) => outcome.key === branch.archivedId)))}
                >
                  Unarchive again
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
              <Button disabled={running || canonicalMutationsDisabled} title={disabledReason} onClick={() => void run(branches)}>
                {running ? <Loader2 className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
                {several ? `Unarchive ${countBranches(branches.length)}` : "Unarchive branch"}
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

/**
 * Unarchive project…: its primary branch and the branches archived with
 * it, ticked; branches archived on their own before are offered unticked.
 * Unticking all leaves the primary branch only. The project is live again
 * once its primary branch is.
 */
export function UnarchiveProjectDialog({ project, open, onOpenChange }: DialogProps & { project: ProjectTarget }) {
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const once = useCountedOnce();
  const list = useProjectBranchList(project.id);
  const primary = usePrimaryBranch(project.id);
  const archived = useMemo(() => (list.data?.payload.archived ?? []).filter((branch) => !branch.deleting), [list.data]);
  const primaryRow = archived.find((branch) => branch.branchName === primary);
  const others = archived.filter((branch) => branch !== primaryRow);
  // Until the user changes it: the branches archived with the project.
  const [chosen, setChosen] = useState<ReadonlySet<string> | null>(null);
  const ticked = chosen ?? new Set(others.filter((branch) => branch.withProject).map((branch) => branch.id));
  const [running, setRunning] = useState(false);
  const [retrying, setRetrying] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [outcomes, setOutcomes] = useState<ArchiveOutcome[] | null>(null);
  const returning = [...(primaryRow ? [primaryRow] : []), ...others.filter((branch) => ticked.has(branch.id))].map((branch) => archivedBranchTarget(project, branch));
  const loading = list.isPending || primary === undefined;
  const listError = list.isError ? archiveErrorMessage(list.error, "Could not load the project's archived branches.") : null;
  const toggle = (id: string, checked: boolean) => {
    const next = new Set(ticked);
    if (checked) next.add(id);
    else next.delete(id);
    setChosen(next);
  };

  const run = async () => {
    if (running) return;
    setRunning(true);
    setRetrying(null);
    setError(null);
    try {
      const { payload } = await sendArchiveRequest(
        () =>
          client.unarchiveProject({
            params: { projectId: project.id },
            // The primary branch, and exactly the ticked others.
            body: { onlyPrimary: true, branches: others.filter((branch) => ticked.has(branch.id)).map((branch) => ({ branchName: branch.branchName, branchId: branch.id })) },
          }),
        setRetrying,
      );
      if (payload.status === "refused") setError(refusalMessage({ error: payload.error ?? "The project was not unarchived.", code: payload.code }));
      setOutcomes(payload.branches.map((result) => restoreOutcome({ archivedId: result.branchId, branchName: result.branchName }, result)));
    } catch (cause) {
      setError(archiveErrorMessage(cause, "Could not unarchive the project. Try again."));
    } finally {
      void refreshAfterArchiveChange([project.id]);
      setRunning(false);
      setRetrying(null);
    }
  };

  const restored = outcomes !== null && !error && outcomes.every((outcome) => outcome.status === "done");
  const confirmBlocked = canonicalMutationsDisabled ? disabledReason : loading ? "Loading the archived branches…" : (listError ?? undefined);

  return (
    <Dialog open={open} onOpenChange={(next) => !running && onOpenChange(next)}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="break-all">{restored ? `Unarchived ${project.slug}` : outcomes ? `${project.slug} was not unarchived` : `Unarchive ${project.slug}?`}</DialogTitle>
          <DialogDescription>
            {restored
              ? "The project is back in the project list. Every worker sets up its checkouts again and installs their dependencies."
              : "The ticked branches come back as they were archived. Every worker receives their files and sets up each checkout again, installing dependencies again: ignored files such as node_modules/ were not kept. Branches left unticked stay archived."}
          </DialogDescription>
        </DialogHeader>
        {error ? (
          <p role="alert" className="text-sm text-destructive">
            {error}
          </p>
        ) : null}
        {outcomes ? (
          <ArchiveOutcomeList outcomes={outcomes} label="Unarchive outcomes" />
        ) : loading ? (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="size-4 animate-spin" />
            Loading the archived branches…
          </p>
        ) : listError ? (
          <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
            {listError}
            <Button variant="outline" size="xs" onClick={() => void list.refetch()}>
              Try again
            </Button>
          </div>
        ) : (
          <>
            <fieldset disabled={running} className="space-y-1.5">
              <legend className="sr-only">Branches to unarchive</legend>
              <div className="max-h-56 space-y-1 overflow-y-auto">
                {primaryRow ? (
                  <label className="flex items-start gap-2 text-sm">
                    <Checkbox checked disabled aria-label={`${primaryRow.branchName} (primary branch)`} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="break-all font-medium">{primaryRow.branchName}</span>
                      <span className="block text-xs text-muted-foreground">
                        Primary branch, always unarchived · {countFiles(primaryRow.files)} · {formatSize(primaryRow.bytes)}
                      </span>
                    </span>
                  </label>
                ) : (
                  <p className="text-xs text-amber-700 dark:text-amber-300">The primary branch {primary} is not among the archived branches.</p>
                )}
                {others.map((branch) => (
                  <label key={branch.id} className="flex cursor-pointer items-start gap-2 text-sm">
                    <Checkbox checked={ticked.has(branch.id)} onCheckedChange={(checked) => toggle(branch.id, checked === true)} className="mt-0.5" />
                    <span className="min-w-0">
                      <span className="break-all font-medium">{branch.branchName}</span>
                      <span className="block text-xs text-muted-foreground">
                        {branch.withProject ? "Archived with the project" : `Archived on its own on ${formatDay(branch.archivedAt)}`} · {countFiles(branch.files)} · {formatSize(branch.bytes)}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
              {others.length ? (
                <Button variant="ghost" size="xs" disabled={running || ticked.size === 0} onClick={() => setChosen(new Set())}>
                  Primary branch only
                </Button>
              ) : null}
            </fieldset>
            <p className="text-sm">
              {returning.length ? `${countBranches(returning.length)}. ${returnsLine(returning, once)}` : "Nothing to unarchive."}
            </p>
          </>
        )}
        {running ? (
          <ArchiveProgress>
            Unarchiving {project.slug}…{retrying ? ` ${archiveRetryText(retrying, "unarchive")}` : ""}
          </ArchiveProgress>
        ) : null}
        <div className="mt-2 flex justify-end gap-2">
          {outcomes ? (
            <>
              {!restored ? (
                <Button variant="outline" disabled={running || canonicalMutationsDisabled} onClick={() => void run()}>
                  Unarchive again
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
                {running ? <Loader2 className="size-4 animate-spin" /> : <ArchiveRestore className="size-4" />}
                Unarchive project
              </Button>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
