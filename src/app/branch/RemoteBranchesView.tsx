/**
 * Only on <remote>: the branches of the project's remote that r5d has no branch of, live or archived, as the server
 * last read them. By default those not merged (commits the primary branch lacks, and no merged or closed review); With
 * a pull request and All widen it. The field finds a branch by name, and a pasted link to a branch or a review finds
 * its branch through the remote's provider. A row: the branch's name, who made its last commit and when, that commit's
 * message, its review; Add (on hover, always on touch) adds it to r5d under its own name, without a session; its menu
 * adds it too, starts a branch of another name from it, opens its review and its page on the host, copies its name.
 * Nothing here starts a session on a branch r5d doesn't have (no Continue in a new session); a branch added shows under
 * In <the product's name>, ready for one. The project's Branches page shows it as the second half of its switch (In
 * <the product's name> | Only on <remote>): `leading` is the toolbar's start, where that switch stands. The texts name
 * the product by `PRODUCT_NAME`.
 */
import { useDeferredValue, useEffect, useMemo, useState, type ReactNode } from "react";
import { useNavigate } from "@richie-router/react";
import { AlertTriangle, Copy, ExternalLink, GitBranchPlus, GitPullRequest, Hourglass, Loader2, MessageSquarePlus, MoreVertical, RefreshCw, Users } from "lucide-react";
import { apiErrorMessage } from "@/api/api-error";
import { NewBranchDialog } from "@/app/components/new-branch-dialog";
import { useTeammateSessions, type TeammateSession } from "@/app/components/TeammateSessions";
import { APP_ROUTE_PATHS, resolveRoutePath } from "@/app/route-paths";
import { PRODUCT_NAME } from "@/app/product-name";
import { BranchName } from "@/app/sidebar/BranchName";
import { MenuCaption, MenuItem, MenuSeparator, RowMenu } from "@/app/sidebar/menu";
import { AppLink, relativeTime, shortRelativeTime } from "@/app/teams/team-ui";
import { useWorkspaceRemediation } from "@/app/workspace-remediation";
import { Button } from "@/components/ui/button";
import { DATA_TABLE_QUIET_TEXT_CLASS, DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import type { RemoteBranchFilter } from "../../../shared/remote-branches";
import { reviewFromRecord, capitalized } from "./branch-review";
import { branchPageHref, SteadyWidth, VIEW_BUTTON, VIEW_MARKED } from "./branch-views";
import { ForkTrustDialog } from "./ForkTrustDialog";
import { ReviewChip } from "./header-chips";
import { useCreationStep } from "./creation-progress";
import {
  looksLikeLink,
  sentence,
  useRemoteBranchAdd,
  useRemoteBranchLink,
  useRemoteBranchLookup,
  useRemoteBranchRead,
  useRemoteBranches,
  type RemoteBranchAddState,
  type RemoteBranchAddTarget,
  type RemoteBranchLinkPayload,
  type RemoteBranchListPayload,
  type RemoteBranchRow,
} from "./remote-branches-data";

/** Column layout classes inside `@container/table`. */
const REMOTE_COL = {
  branch: "flex min-w-0 flex-1 flex-col justify-center py-1",
  commit: "hidden w-[42%] shrink-0 items-center @min-[38rem]/table:flex",
  review: "hidden w-[112px] shrink-0 items-center @min-[48rem]/table:flex",
  actions: "flex w-[3rem] shrink-0 items-center justify-end gap-1 @min-[38rem]/table:w-[7.5rem]",
} as const;
const UNDER_NAME = {
  commit: "@min-[38rem]/table:hidden",
  review: "@min-[48rem]/table:hidden",
} as const;
const WIDE_ONLY = "hidden @min-[38rem]/table:inline-flex";
const NARROW_ONLY = "inline-flex @min-[38rem]/table:hidden";
/** A row's Add: shown on hover and focus within the row, always on a phone or a touch screen. */
const ON_HOVER = "invisible group-hover/row:visible group-focus-within/row:visible max-md:visible [@media(hover:none)]:visible";
const PAGE = 100;

const FILTER_WORDS: Record<RemoteBranchFilter, string> = { not_merged: "Not merged", review: "With a review", all: "All" };

/** A git-safe name for a lookup: what a person could have typed as a branch's name. */
const lookupName = (text: string) => {
  const name = text.trim();
  return name && !/\s/.test(name) && !looksLikeLink(name) ? name : null;
};

export function RemoteBranchesView({ projectId, leading, className }: { projectId: string; leading?: ReactNode; className?: string }) {
  const [text, setText] = useState("");
  const [filter, setFilter] = useState<RemoteBranchFilter>("not_merged");
  const [limit, setLimit] = useState(PAGE);
  const [lookup, setLookup] = useState<string | null>(null);
  const [newBranchFrom, setNewBranchFrom] = useState<string | null>(null);
  const link = looksLikeLink(text);
  const query = useDeferredValue(link ? "" : text.trim());
  const list = useRemoteBranches(projectId, { filter, q: query, limit });
  const refresh = useRemoteBranchRead(projectId, true, { repeat: true });
  const resolved = useRemoteBranchLink(projectId, text, link);
  const looked = useRemoteBranchLookup(projectId, lookup);
  const flow = useRemoteBranchAdd();
  const teammates = useTeammateSessions(projectId, true);
  const payload = list.data?.status === 200 ? list.data.payload : undefined;
  useEffect(() => setLimit(PAGE), [filter, query]);
  useEffect(() => setLookup(null), [text]);
  const remote = payload?.remote ?? null;
  const remoteName = remote?.name ?? "the remote";
  const noun = remote?.reviewNoun ?? "review";
  // A branch this tab adds leaves the list as soon as its creation is listed (a name r5d has or creates is no branch
  // only on the remote): its row stays, from the add's copy of it, until the add ends, with what the creation does.
  const listed = useMemo(() => new Set((payload?.branches ?? []).map((branch) => branch.name)), [payload?.branches]);
  const adding = useMemo(
    () =>
      [...flow.states.values()].flatMap((state) =>
        state.target.projectId === projectId && state.target.row && !listed.has(state.target.branchName) && state.phase === "adding"
          ? [state.target.row]
          : [],
      ),
    [flow.states, projectId, listed],
  );
  const rows = useMemo(() => [...adding, ...(payload?.branches ?? [])], [adding, payload?.branches]);

  const columns = useMemo<readonly DataTableColumn<RemoteBranchRow>[]>(() => {
    const showReviews = remote?.reviews !== false;
    const cols: DataTableColumn<RemoteBranchRow>[] = [
      {
        id: "branch",
        label: "Branch",
        className: REMOTE_COL.branch,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (branch) => branch.name,
        render: (branch) => (
          <RemoteBranchNameCell
            branch={branch}
            remoteName={remoteName}
            teammates={teammates.byBranch.get(branch.name) ?? []}
            state={flow.stateOf(projectId, branch.name)}
            onStart={(session) => flow.start({ projectId, branchName: branch.name, source: { type: "remote", branchName: branch.name }, row: branch }, { session })}
          />
        ),
      },
      {
        id: "commit",
        label: "Last commit",
        className: REMOTE_COL.commit,
        sortable: true,
        defaultDirection: "desc",
        sortValue: (branch) => (branch.commit?.date ? Date.parse(branch.commit.date) : null),
        render: (branch) => <CommitFacts branch={branch} remoteName={remoteName} />,
      },
    ];
    if (showReviews) {
      cols.push({
        id: "review",
        label: capitalized(noun),
        className: REMOTE_COL.review,
        sortable: true,
        defaultDirection: "asc",
        sortValue: (branch) => branch.review?.label ?? null,
        render: (branch) => {
          const review = branch.review ? reviewFromRecord({ ...branch.review, source: "provider", checkedAt: null }) : null;
          return review ? (
            <ReviewChip review={review} none={null} branchName={branch.name} className="max-w-full" fit />
          ) : (
            <span className={DATA_TABLE_QUIET_TEXT_CLASS}>—</span>
          );
        },
      });
    }
    cols.push({
      id: "actions",
      label: "Actions",
      srOnlyLabel: true,
      align: "right",
      className: REMOTE_COL.actions,
      render: (branch) => {
        const state = flow.stateOf(projectId, branch.name);
        const busy = state?.phase === "adding";
        const doing = `Adding to ${PRODUCT_NAME}…`;
        return (
          <span className="flex items-center justify-end gap-1">
            {busy ? (
              <span role="status" aria-label={doing} title={doing} className={cn("items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground", WIDE_ONLY)}>
                <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
                Adding…
              </span>
            ) : (
              <Button
                variant="outline"
                size="xs"
                className={cn(WIDE_ONLY, ON_HOVER)}
                onClick={() => flow.start({ projectId, branchName: branch.name, source: { type: "remote", branchName: branch.name }, row: branch }, { session: false })}
                title={`Add ${branch.name} to ${PRODUCT_NAME} under its own name`}
              >
                <GitBranchPlus />
                Add
              </Button>
            )}
            <RemoteBranchMenu
              branch={branch}
              remoteName={remoteName}
              noun={noun}
              teammates={teammates.byBranch.get(branch.name) ?? []}
              busy={busy}
              onAdd={() => flow.start({ projectId, branchName: branch.name, source: { type: "remote", branchName: branch.name }, row: branch }, { session: false })}
              onNewBranch={() => setNewBranchFrom(branch.name)}
            />
          </span>
        );
      },
    });
    return cols;
  }, [remote?.reviews, noun, remoteName, teammates.byBranch, flow, projectId]);

  const filterSelect = (
    <Select value={filter} onValueChange={(value) => setFilter(value as RemoteBranchFilter)}>
      <SelectTrigger size="sm" className="h-7 w-auto gap-1 text-xs max-md:h-8" aria-label="Which branches">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="not_merged">{FILTER_WORDS.not_merged}</SelectItem>
        {remote?.reviews !== false ? <SelectItem value="review">With a {noun}</SelectItem> : null}
        <SelectItem value="all">{FILTER_WORDS.all}</SelectItem>
      </SelectContent>
    </Select>
  );

  const readStatus = (
    <ReadStatus
      payload={payload}
      remoteName={remoteName}
      onRefresh={() => void refresh().catch((error) => toast.error(`Couldn't ask ${remoteName} again`, apiErrorMessage(error, "The read was refused")))}
    />
  );

  return (
    <section aria-label={`Branches only on ${remoteName}`} className={cn("space-y-3", className)}>
      {link ? <LinkResult projectId={projectId} query={resolved} remoteName={remoteName} flow={flow} /> : null}
      {payload?.progress ? <ReadProgress progress={payload.progress} over={payload.total > payload.kept} remoteName={remoteName} /> : null}

      <DataTable
        rows={remote ? rows : []}
        getRowKey={(branch) => branch.name}
        columns={columns}
        ariaLabel={`Branches only on ${remoteName}`}
        maxHeight="tall"
        itemNoun={["branch", "branches"]}
        searchable
        search={text}
        onSearchChange={setText}
        searchPlaceholder="Find a branch, or paste a link"
        searchAriaLabel={`Find a branch by name, or paste a link to a branch or a ${noun}`}
        toolbarStart={leading}
        toolbarMiddle={filterSelect}
        toolbarEnd={readStatus}
        hideStatusCount
        loading={!payload && !list.isError}
        loadingLabel="Loading…"
        error={
          list.isError && !payload ? (
            <div role="alert" className="flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 p-4 text-sm">
              <AlertTriangle className="mt-0.5 size-4 shrink-0 text-destructive" aria-hidden="true" />
              <p>{apiErrorMessage(list.error, "Could not load the remote's branches.")}</p>
            </div>
          ) : payload && !remote ? (
            <p className="rounded-lg border px-4 py-8 text-center text-sm text-muted-foreground">
              This project has no remote: no branch is only on a remote.
            </p>
          ) : null
        }
        renderExpandedRow={(branch) => {
          const state = flow.stateOf(projectId, branch.name);
          if (state?.phase !== "failed") return null;
          return (
            <span role="alert" className="flex flex-wrap items-center gap-x-2 gap-y-1 whitespace-normal text-xs text-destructive">
              <span className="min-w-0">{state.error}</span>
              <Button variant="outline" size="xs" onClick={() => flow.start({ projectId, branchName: branch.name, source: { type: "remote", branchName: branch.name }, row: branch }, { session: state.session })}>
                Retry
              </Button>
              <Button variant="ghost" size="xs" onClick={() => flow.dismiss(projectId, branch.name)}>
                Dismiss
              </Button>
            </span>
          );
        }}
        emptyState={
          payload ? (
            <div className="rounded-[10px] border border-border px-4 py-8 text-center text-sm text-muted-foreground">
              <EmptyList
                payload={payload}
                filter={filter}
                query={query}
                remoteName={remoteName}
                noun={noun}
                onShowAll={() => setFilter("all")}
                onLookup={lookupName(query) ? () => setLookup(lookupName(query)) : null}
              />
            </div>
          ) : null
        }
      />

      {lookup ? <LinkResult projectId={projectId} query={looked} remoteName={remoteName} flow={flow} lookedUp={lookup} /> : null}
      {payload && remote ? (
        <ListFooter payload={payload} filter={filter} query={query} remoteName={remoteName} onShowAll={() => setFilter("all")} onMore={() => setLimit((current) => current + PAGE)} />
      ) : null}
      {newBranchFrom ? <NewBranchDialog projectId={projectId} open onOpenChange={(open) => !open && setNewBranchFrom(null)} initialRemoteBranch={newBranchFrom} /> : null}
    </section>
  );
}

/** When the list was read and how: “Read from GitHub 2 min ago” with Refresh, “Reading from GitHub…” while a read
 * runs, and why the last read failed, with Retry. */
function ReadStatus({ payload, remoteName, onRefresh }: { payload: RemoteBranchListPayload | undefined; remoteName: string; onRefresh: () => void }) {
  if (!payload?.remote) return null;
  const refreshButton = (label: string) => (
    <Button variant="ghost" size="icon-xs" onClick={onRefresh} aria-label={label} title={label} disabled={payload.reading}>
      <RefreshCw className={cn(payload.reading && "animate-spin")} />
    </Button>
  );
  if (payload.reading)
    return (
      <span role="status" className="ml-auto inline-flex items-center gap-1.5 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
        Reading from {remoteName}…
      </span>
    );
  // The reason wraps rather than being cut: some say what to do, such as a remote whose URL and repository part.
  if (payload.error)
    return (
      <span role="alert" className="ml-auto inline-flex min-w-0 max-w-full items-start gap-1.5 text-xs text-destructive" title={payload.error.message}>
        <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">
          Couldn't read {remoteName} {relativeTime(payload.error.at)}: {sentence(payload.error.message)}
          {payload.readAt ? ` This is the list read ${relativeTime(payload.readAt)}.` : ""}
        </span>
        {payload.error.retryAt && Date.parse(payload.error.retryAt) > Date.now() ? (
          <span className="shrink-0 text-muted-foreground">Retry after {new Date(payload.error.retryAt).toLocaleTimeString()}</span>
        ) : (
          <Button variant="outline" size="xs" onClick={onRefresh}>
            Retry
          </Button>
        )}
      </span>
    );
  return (
    <span className="ml-auto inline-flex items-center gap-1 text-xs text-muted-foreground">
      {payload.readAt ? `Read from ${remoteName} ${relativeTime(payload.readAt)}` : `Not read from ${remoteName} yet`}
      {refreshButton(`Read the branches on ${remoteName} again`)}
    </span>
  );
}

/** How far the list has read the remote's branches, while it hasn't read them all: a remote without an API
 * (SSH, HTTPS) is read some hundreds of branches at a time, and a very large one is dated over hours. Until then the
 * list isn't complete: of more branches than it holds, it may not hold the newest yet. */
function ReadProgress({ progress, over, remoteName }: { progress: { read: number; of: number }; over: boolean; remoteName: string }) {
  const share = progress.of ? Math.min(1, progress.read / progress.of) : 0;
  return (
    <div role="status" className="flex flex-wrap items-center gap-x-2 gap-y-1 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
      <Hourglass className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="font-medium text-foreground">
        Read {progress.read.toLocaleString()} of {progress.of.toLocaleString()} branches on {remoteName}
      </span>
      <span aria-hidden="true" className="h-1 w-20 overflow-hidden rounded-full bg-muted">
        <span className="block h-full rounded-full bg-foreground/40" style={{ width: `${Math.round(share * 100)}%` }} />
      </span>
      <span className="min-w-0">
        The list isn't complete yet:{" "}
        {over ? "it shows the newest branches once it has read them all." : "the rest of the last commits fill in as they are read."}
      </span>
    </div>
  );
}

/** The person who made a commit: their initial, as the team pages draw a person without a picture. */
function Initial({ name }: { name: string }) {
  return (
    <span aria-hidden="true" className="flex size-4 shrink-0 items-center justify-center rounded-full bg-muted text-[9px] font-medium uppercase text-muted-foreground">
      {name.slice(0, 1)}
    </span>
  );
}

function CommitFacts({ branch, remoteName }: { branch: RemoteBranchRow; remoteName: string }) {
  const commit = branch.commit;
  if (!commit && !branch.described)
    return <span className="text-xs text-muted-foreground" title={`${PRODUCT_NAME} reads the last commits of the newest of the branches only on ${remoteName}; it found this one by its name`}>Last commit not read</span>;
  if (!commit) return <span className="text-xs text-muted-foreground" title={`${PRODUCT_NAME} is still reading this branch's last commit from ${remoteName}`}>Reading its last commit…</span>;
  const who = commit.author ?? commit.login;
  return (
    <span className="flex min-w-0 items-center gap-1.5 text-xs">
      {who ? <Initial name={who} /> : null}
      {who ? <span className="max-w-[10rem] shrink-0 truncate" title={commit.login && commit.author ? `${commit.author} (${commit.login})` : who}>{who}</span> : null}
      {commit.date ? (
        <time className="shrink-0 tabular-nums text-muted-foreground" dateTime={commit.date} title={new Date(commit.date).toLocaleString()}>
          {shortRelativeTime(commit.date)}
        </time>
      ) : null}
      {commit.message ? <span className="min-w-0 truncate text-muted-foreground" title={commit.message}>{commit.message}</span> : null}
    </span>
  );
}

function RemoteBranchNameCell({
  branch,
  remoteName,
  teammates,
  state,
  onStart,
}: {
  branch: RemoteBranchRow;
  remoteName: string;
  teammates: readonly TeammateSession[];
  state: RemoteBranchAddState | null;
  onStart: (session: boolean) => void;
}) {
  const review = branch.review ? reviewFromRecord({ ...branch.review, source: "provider", checkedAt: null }) : null;
  const busy = state?.phase === "adding";
  const step = useCreationStep(state?.target.projectId, busy ? state.requestId : null);
  const progress = busy ? [step, state?.progress].filter(Boolean).join(". ") : "";
  const owners = [...new Map(teammates.map((session) => [session.owner.id, session.owner.name])).values()];
  const doing = `Adding to ${PRODUCT_NAME}…`;

  return (
    <>
      <BranchName name={branch.name} className="text-[12.5px] font-medium" />
      {owners.length ? (
        <span className="mt-0.5 flex items-center gap-1 text-[11px] text-muted-foreground">
          <Users className="size-3 shrink-0" aria-hidden="true" />
          <span className="truncate">
            {owners.join(", ")} {owners.length === 1 ? "works" : "work"} on it in {PRODUCT_NAME}
          </span>
        </span>
      ) : null}
      <span className={cn("mt-0.5 flex min-w-0", UNDER_NAME.commit)}>
        <CommitFacts branch={branch} remoteName={remoteName} />
      </span>
      <span className={cn("mt-1 flex min-w-0 items-center gap-2 empty:hidden", review ? UNDER_NAME.review : UNDER_NAME.commit)}>
        {review ? <ReviewChip review={review} none={null} branchName={branch.name} className="max-w-full" fit /> : null}
        {busy ? (
          <span role="status" aria-label={doing} title={doing} className={cn("ml-auto shrink-0 items-center gap-1.5 whitespace-nowrap text-xs text-muted-foreground", NARROW_ONLY)}>
            <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
            {doing}
          </span>
        ) : (
          <Button
            variant="outline"
            size="xs"
            className={cn("ml-auto shrink-0", NARROW_ONLY)}
            onClick={() => onStart(false)}
            title={`Add ${branch.name} to ${PRODUCT_NAME} under its own name`}
          >
            <GitBranchPlus />
            Add
          </Button>
        )}
      </span>
      {progress ? <span className="mt-1 block whitespace-normal text-[11px] text-muted-foreground">{progress}</span> : null}
    </>
  );
}

/** A row's menu: Add to <the product's name>; New branch from it…; then its review, its page on the host
 * and its name; and the teammates' sessions on it, in each team that reads them. */
function RemoteBranchMenu({
  branch,
  remoteName,
  noun,
  teammates,
  busy,
  onAdd,
  onNewBranch,
}: {
  branch: RemoteBranchRow;
  remoteName: string;
  noun: string;
  teammates: readonly TeammateSession[];
  busy: boolean;
  onAdd: () => void;
  onNewBranch: () => void;
}) {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  const { canonicalMutationsDisabled, disabledReason } = useWorkspaceRemediation();
  const blocked = canonicalMutationsDisabled ? (disabledReason ?? "The workspace is being repaired.") : busy ? `${branch.name} is being added to ${PRODUCT_NAME}.` : null;
  const teams = new Map<string, { slug: string; name: string; sessionId: string }>();
  for (const session of teammates) for (const team of session.teams.length ? session.teams : [session.team]) if (!teams.has(team.slug)) teams.set(team.slug, { slug: team.slug, name: team.name, sessionId: session.id });
  return (
    <RowMenu
      open={open}
      onOpenChange={setOpen}
      label={`Actions for ${branch.name}`}
      trigger={
        <button
          type="button"
          aria-label={`Actions for ${branch.name}`}
          className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50 data-[state=open]:bg-muted"
        >
          <MoreVertical className="size-4" />
        </button>
      }
    >
      <MenuItem icon={<GitBranchPlus />} reason={blocked} hint="Under its own name: pushes go to it." onSelect={onAdd}>
        Add to {PRODUCT_NAME}
      </MenuItem>
      <MenuItem icon={<GitBranchPlus />} reason={canonicalMutationsDisabled ? (disabledReason ?? "The workspace is being repaired.") : null} hint="Under another name: pushes go there." onSelect={onNewBranch}>
        New branch from it…
      </MenuItem>
      <MenuSeparator />
      {branch.review ? (
        <MenuItem icon={<GitPullRequest />} href={branch.review.url} external>
          Open {branch.review.noun ?? noun} {branch.review.label}
        </MenuItem>
      ) : null}
      {branch.url ? (
        <MenuItem icon={<ExternalLink />} href={branch.url} external>
          Open on {remoteName}
        </MenuItem>
      ) : null}
      <MenuItem
        icon={<Copy />}
        onSelect={() =>
          void navigator.clipboard.writeText(branch.name).then(
            () => toast(`Copied ${branch.name}`),
            () => toast.error("Couldn't copy the name", "The browser refused the clipboard."),
          )
        }
      >
        Copy name
      </MenuItem>
      {teams.size ? (
        <>
          <MenuSeparator />
          <MenuCaption>Teammates' sessions on it</MenuCaption>
          {[...teams.values()].map((team) => (
            <MenuItem key={team.slug} icon={<Users />} onSelect={() => navigate({ to: APP_ROUTE_PATHS.teamSession, params: { team: team.slug, sessionId: team.sessionId } })}>
              Open in {team.name}
            </MenuItem>
          ))}
        </>
      ) : null}
    </RowMenu>
  );
}

/** What the list says with no row: everything is in r5d, merged or closed; nothing matches the field (with the
 * matches the filter leaves out, and a lookup of the name on the remote); or nothing read yet. */
function EmptyList({ payload, filter, query, remoteName, noun, onShowAll, onLookup }: {
  payload: RemoteBranchListPayload;
  filter: RemoteBranchFilter;
  query: string;
  remoteName: string;
  noun: string;
  onShowAll: () => void;
  onLookup: (() => void) | null;
}) {
  if (!payload.readAt) return <>{payload.reading ? `Reading the branches on ${remoteName}…` : payload.error ? `${remoteName} couldn't be read.` : `Not read from ${remoteName} yet.`}</>;
  if (query) {
    const elsewhere = filter === "all" ? 0 : (payload.queryCounts?.all ?? 0);
    return (
      <span className="flex flex-col items-center gap-2">
        <span>
          No {filter === "not_merged" ? "unmerged " : ""}branch only on {remoteName} {filter === "review" ? `with a ${noun} ` : ""}matches “{query}”.
        </span>
        {elsewhere ? (
          <Button variant="outline" size="xs" onClick={onShowAll}>
            {elsewhere} more {elsewhere === 1 ? "matches" : "match"} among all · Show all
          </Button>
        ) : onLookup ? (
          <Button variant="outline" size="xs" onClick={onLookup}>
            Look up “{query}” on {remoteName}
          </Button>
        ) : null}
      </span>
    );
  }
  if (filter === "all") return <>Every branch on {remoteName} is in {PRODUCT_NAME}.</>;
  if (filter === "review") return <>No branch only on {remoteName} has a {noun}.</>;
  return (
    <span className="flex flex-col items-center gap-2">
      {/* Of more branches than the list holds, only those it holds are known to be merged (the footer says how many). */}
      <span>
        {payload.total > payload.kept
          ? payload.progress
            ? `The ${payload.kept} branches the list holds so far are merged or closed.`
            : `The newest ${payload.kept} branches only on ${remoteName} are merged or closed.`
          : `Every branch on ${remoteName} is in ${PRODUCT_NAME}, merged or closed.`}
      </span>
      {payload.counts.all ? (
        <Button variant="outline" size="xs" onClick={onShowAll}>
          Show all {payload.counts.all}
        </Button>
      ) : null}
    </span>
  );
}

/** Under the list: how many more are merged or closed, with Show all; more of a long list; what a list of many
 * branches leaves out; the commits still being read. */
function ListFooter({ payload, filter, query, remoteName, onShowAll, onMore }: {
  payload: RemoteBranchListPayload;
  filter: RemoteBranchFilter;
  query: string;
  remoteName: string;
  onShowAll: () => void;
  onMore: () => void;
}) {
  const counts = query ? (payload.queryCounts ?? payload.counts) : payload.counts;
  const hidden = filter === "not_merged" ? counts.all - counts.notMerged : 0;
  const lines: ReactNode[] = [];
  if (payload.matched > payload.branches.length)
    lines.push(
      <Button key="more" variant="ghost" size="xs" onClick={onMore}>
        Show more ({payload.matched - payload.branches.length})
      </Button>,
    );
  if (hidden > 0 && payload.branches.length)
    lines.push(
      <span key="hidden" className="inline-flex flex-wrap items-center gap-x-2">
        <GitBranchPlus className="size-3.5" aria-hidden="true" />
        {hidden} more on {remoteName} {hidden === 1 ? "is" : "are"} merged or closed
        <button type="button" className="font-medium text-foreground underline-offset-2 hover:underline" onClick={onShowAll}>
          Show all
        </button>
      </span>,
    );
  if (payload.total > payload.kept)
    lines.push(
      <span key="kept">
        The list holds {payload.progress ? "" : "the newest "}
        {payload.kept} of the {payload.total} branches only on {remoteName}; find others by name or by a link.
      </span>,
    );
  if (payload.pending && !payload.progress) lines.push(<span key="pending">The last commits of {payload.pending} {payload.pending === 1 ? "branch are" : "branches are"} still being read from {remoteName}, a few at a time.</span>);
  return lines.length ? <div className="flex flex-col items-start gap-1 px-1 text-xs text-muted-foreground">{lines}</div> : null;
}

/** What a pasted link (or a name looked up) names, and adding it: a branch of the remote, a review and its branch, a
 * fork's pull request and the branch r5d starts from it, or why there is nothing to add. */
function LinkResult({ projectId, query, remoteName, flow, lookedUp }: {
  projectId: string;
  query: ReturnType<typeof useRemoteBranchLink>;
  remoteName: string;
  flow: ReturnType<typeof useRemoteBranchAdd>;
  lookedUp?: string;
}) {
  const box = "rounded-lg border px-4 py-3 text-sm";
  if (query.isPending)
    return (
      <div role="status" className={cn(box, "flex items-center gap-2 text-muted-foreground")}>
        <Loader2 className="size-4 animate-spin" aria-hidden="true" />
        {lookedUp ? `Looking up ${lookedUp} on ${remoteName}…` : "Looking up the link…"}
      </div>
    );
  if (query.isError) return <div role="alert" className={cn(box, "text-destructive")}>{apiErrorMessage(query.error, "The link could not be looked up.")}</div>;
  const result = query.data?.status === 200 ? query.data.payload : undefined;
  if (!result) return null;
  return <LinkCard projectId={projectId} result={result} remoteName={remoteName} flow={flow} />;
}

function LinkCard({ projectId, result, remoteName, flow }: { projectId: string; result: RemoteBranchLinkPayload; remoteName: string; flow: ReturnType<typeof useRemoteBranchAdd> }) {
  const branch = result.branch;
  const review = result.review;
  const target: RemoteBranchAddTarget | null = branch ? { projectId, branchName: branch.name, source: branch.source } : null;
  const state = branch ? flow.stateOf(projectId, branch.name) : null;
  const busy = state?.phase === "adding";
  // While it is added, what its creation does.
  const step = useCreationStep(projectId, busy ? state.requestId : null);
  const putAway = `${resolveRoutePath(APP_ROUTE_PATHS.projectBranches, { projectId }) ?? "/"}#put-away`;
  // A fork's pull request asks first, naming its author (ForkTrustDialog); its Retry goes on with that confirmation. A
  // branch r5d has already gets New session: New Chat on it; one it hasn't is added, without a session.
  const [trusting, setTrusting] = useState(false);
  const live = branch?.inR5d === "live";
  const start = (trusted: boolean) =>
    target && flow.start({ ...target, ...(trusted ? { trust: "fork" as const } : {}), ...(live ? { existing: true } : {}) }, { session: live });
  const act = () => {
    if (!branch || live) return start(false);
    if (branch.fork && state?.target.trust !== "fork") return setTrusting(true);
    start(!!branch.fork);
  };
  return (
    <div className="space-y-2 rounded-lg border px-4 py-3 text-sm">
      <ForkTrustDialog
        fork={trusting && branch?.fork ? { author: review?.author ?? null, repository: branch.fork.repository, branchName: branch.name } : null}
        onCancel={() => setTrusting(false)}
        onConfirm={() => {
          setTrusting(false);
          start(true);
        }}
      />
      {review ? (
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
            {capitalized(review.noun)} {review.label}
          </p>
          <p className="flex min-w-0 items-center gap-2">
            <GitPullRequest className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
            <a href={review.url} target="_blank" rel="noreferrer noopener" className="min-w-0 truncate font-medium hover:underline">
              {review.title ?? review.label}
            </a>
          </p>
          <p className="text-xs text-muted-foreground">
            {[branch?.fork ? `${branch.fork.repository}:${branch.fork.branch}` : branch?.name, review.author, review.state ? capitalized(review.state) : null].filter(Boolean).join(" · ")}
          </p>
        </div>
      ) : null}
      {result.problem ? <p className="text-muted-foreground">{result.problem}</p> : null}
      {branch ? (
        <div className="flex flex-wrap items-center gap-2">
          <div className="min-w-0 flex-1">
            {!review ? <BranchName name={branch.name} className="text-[13px] font-medium" /> : null}
            {/* A fork's pull request r5d has a branch of already (added before) reads as any branch r5d has. */}
            {branch.inR5d === "live" ? (
              <p className="text-xs text-muted-foreground">
                <span className="font-mono">{branch.name}</span> is in {PRODUCT_NAME}.
              </p>
            ) : branch.inR5d === "archived" ? (
              <p className="text-xs text-muted-foreground">
                Your <span className="font-mono">{branch.name}</span> is archived: <AppLink href={putAway} className="underline">unarchive it</AppLink> to work on it.
              </p>
            ) : branch.fork ? (
              <p className="text-xs text-muted-foreground">
                From a fork. Adding it starts <span className="font-mono">{branch.name}</span> in this project's repository from it: pushes go there, not to the pull request.
              </p>
            ) : branch.facts?.commit ? (
              <p className="text-xs text-muted-foreground">
                Last commit {branch.facts.commit.date ? shortRelativeTime(branch.facts.commit.date) : ""} {branch.facts.commit.author ? `by ${branch.facts.commit.author}` : ""}
                {branch.facts.commit.message ? `: ${branch.facts.commit.message}` : ""}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">On {remoteName}, not in {PRODUCT_NAME}.</p>
            )}
            {state?.phase === "failed" ? (
              <p role="alert" className="mt-1 text-xs text-destructive">
                {state.error}
              </p>
            ) : busy && (step || state?.progress) ? (
              <p className="mt-1 text-xs text-muted-foreground">{[step, state?.progress].filter(Boolean).join(". ")}</p>
            ) : null}
          </div>
          {branch.inR5d === "archived" ? null : busy ? (
            <span role="status" className="inline-flex items-center gap-1.5 text-xs text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" aria-hidden="true" />
              {`Adding to ${PRODUCT_NAME}…`}
            </span>
          ) : (
            <span className="flex items-center gap-1">
              {branch.inR5d === "live" ? (
                <Button asChild variant="ghost" size="xs">
                  <AppLink href={branchPageHref(projectId, branch.name)}>Open branch</AppLink>
                </Button>
              ) : null}
              <Button size="xs" onClick={act}>
                {live ? <MessageSquarePlus /> : <GitBranchPlus />}
                {live ? "New session" : state?.phase === "failed" ? "Retry" : branch.fork ? `Add as ${branch.name}` : `Add to ${PRODUCT_NAME}`}
              </Button>
            </span>
          )}
        </div>
      ) : null}
    </div>
  );
}

export type BranchesView = "r5d" | "remote";

/**
 * The Branches page's two halves, as the project header's segmented control looks: In <the
 * product's name> (`PRODUCT_NAME`), with how many branches it has, and Only on <remote>, with how many there aren't
 * merged (no number while none is, or while the list hasn't been read).
 */
export function BranchesViewSwitch({ view, inR5d, remoteName, notMerged, onChange }: {
  view: BranchesView;
  inR5d: number | undefined;
  remoteName: string;
  notMerged: number | null | undefined;
  onChange: (view: BranchesView) => void;
}) {
  const items: Array<{ id: BranchesView; label: string; count: number | undefined }> = [
    { id: "r5d", label: `In ${PRODUCT_NAME}`, count: inR5d },
    { id: "remote", label: `Only on ${remoteName}`, count: notMerged || undefined },
  ];
  return (
    <div role="group" aria-label="Which branches" className="flex h-8 shrink-0 items-stretch overflow-hidden rounded-lg border border-border">
      {items.map((item, index) => {
        const marked = view === item.id;
        return (
          <button key={item.id} type="button" aria-pressed={marked} onClick={() => onChange(item.id)} className={cn(VIEW_BUTTON, index > 0 && "border-l border-border", marked && VIEW_MARKED)}>
            <SteadyWidth>
              <span>{item.label}</span>
              {item.count !== undefined ? <span className={cn("font-normal tabular-nums", marked ? "text-slate-600 dark:text-slate-300" : "text-muted-foreground")}>{item.count}</span> : null}
            </SteadyWidth>
          </button>
        );
      })}
    </div>
  );
}
