import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Archive, Check, Copy, ExternalLink, FolderGit2, GitBranch, Globe, Loader2, MessageSquare, Share2, Users, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { userDocsUrl } from "@/app/user-docs";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { teamArchiveLabel, type TeamArchiveView } from "@/app/archive/archive-model";
import { TEAM_PLAN } from "../../../shared/billing-plans";
import { offersPlans } from "@/app/billing/plan-offers";
import { teamBranchPath, teamPath, teamSessionPath, type ShareScope } from "../../../shared/teams";
import { publicSessionTextPath } from "../../../shared/public-sessions";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { objectToRemovalHref } from "@/app/public/report-page";
import { AppLink, InfoPopover, TEAMS_QUERY_KEY, type TeamPerson } from "./team-ui";
import { apiErrorMessage } from "@/api/api-error";
import type { SharedMember } from "../../../contract";
import { PromptAccessSection, type PromptGranteeChoice } from "./prompt-access";
import { TEAM_SHARE_LIMITS_QUERY_KEY, TeamShareCount, TeamShareLimitNotice, useTeamShareLimits } from "./share-limit";
import { SharedMemberRow, ShareWithMembersForm } from "./share-with-members";

/** What the owner shares from: a session (and so possibly its branch or
 * project), a branch (or its project), or a project. An account workspace
 * conversation is a session without a project or branch (`projectId` and
 * `branchName` null): it is shared by session alone, with no code or Git. */
export type ShareTarget =
  | { kind: "session"; sessionId: string; projectId: string | null; branchName: string | null; name?: string | null }
  | { kind: "branch"; projectId: string; branchName: string }
  | { kind: "project"; projectId: string; projectSlug: string };

export type OwnerShare = {
  id: string;
  kind: ShareScope;
  team: { id: string; slug: string; name: string };
  sharedSessionId: string | null;
  sharedSessionName: string | null;
  branchName: string | null;
  depth: number;
  sharedBy: TeamPerson | null;
  createdAt: string;
};

export function sharesQueryKey(target: ShareTarget) {
  return target.kind === "session" ? (["listShares", "session", target.sessionId] as const) : (["listShares", target.kind, target.projectId, target.kind === "branch" ? target.branchName : ""] as const);
}
function sharesQueryData(target: ShareTarget) {
  return { query: target.kind === "session" ? { sessionId: target.sessionId } : target.kind === "branch" ? { projectId: target.projectId, branchName: target.branchName } : { projectId: target.projectId } };
}
/** The shares that reach a target, nearest first. The change feed refreshes
 * them when the owner's shares change; nothing is polled. */
export function useTargetShares(target: ShareTarget | null, enabled = true) {
  return api.listShares.useQuery({
    queryKey: target ? [...sharesQueryKey(target)] : ["listShares", "none"],
    queryData: target ? sharesQueryData(target) : { query: {} },
    enabled: enabled && target !== null,
    retry: false,
  });
}
/** Every share of the user's sessions, branches and projects (the sidebar's indicators). */
export const OWN_SHARES_QUERY_KEY = ["listOwnShares"] as const;
/** Everything that shows shares, after they changed (a share made or revoked, or a subagent detached). */
export async function invalidateShares() {
  await Promise.all([
    queryClient.invalidateQueries({ queryKey: ["listShares"] }),
    queryClient.invalidateQueries({ queryKey: [...OWN_SHARES_QUERY_KEY] }),
    queryClient.invalidateQueries({ queryKey: [...TEAM_SHARE_LIMITS_QUERY_KEY] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamWork"] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamShares"] }),
    // Whom prompt access can be given to: those who read the chat.
    queryClient.invalidateQueries({ queryKey: ["getSessionPromptAccess"] }),
  ]);
}

/** A share as it reaches something: on it (depth 0) or on the session that started it. */
export type ShareReach = Pick<OwnerShare, "kind" | "depth" | "branchName" | "sharedSessionName">;

/** How a share reaches what the dialog is about. */
export function shareLabel(share: ShareReach, projectSlug?: string): string {
  if (share.depth > 0) return `as part of ${share.sharedSessionName ? `“${share.sharedSessionName}”` : "the chat that started it"}`;
  if (share.kind === "branch") return `all chats on ${share.branchName ?? "the branch"}`;
  if (share.kind === "project") return `all chats of ${projectSlug ? `project ${projectSlug}` : "the project"}`;
  return "this chat";
}

export function listOf(items: string[]): string {
  return items.length <= 1 ? (items[0] ?? "") : `${items.slice(0, -1).join(", ")} and ${items.at(-1)}`;
}

/** How a share with a member reaches the chat the dialog is about: it is of a session alone. */
const memberShareLabel = (share: Pick<SharedMember, "depth" | "sharedSessionName">): string => shareLabel({ kind: "session", depth: share.depth, branchName: null, sharedSessionName: share.sharedSessionName });

/** Who can read something and how, for the indicators that open the dialog:
 * "Shared read-only with team Acme (all chats on fix-login)", "Shared read-only with Priya Shah (this chat)".
 * Each team, and each member it is shared with instead (`members`), once, by its nearest share. */
export function sharingSummary(
  shares: readonly (ShareReach & { team: { id: string; name: string } })[],
  projectSlug?: string,
  members: readonly Pick<SharedMember, "member" | "depth" | "sharedSessionName">[] = [],
): string {
  const byTeam = new Map<string, (typeof shares)[number]>();
  for (const share of shares) if (!byTeam.has(share.team.id)) byTeam.set(share.team.id, share);
  const teams = [...byTeam.values()].map((share) => `${share.team.name} (${shareLabel(share, projectSlug)})`);
  const byMember = new Map<string, (typeof members)[number]>();
  for (const share of members) if (!byMember.has(share.member.id)) byMember.set(share.member.id, share);
  const people = [...byMember.values()].map((share) => `${share.member.name} (${memberShareLabel(share)})`);
  const readers = [...(teams.length ? [`${teams.length === 1 ? "team" : "teams"} ${listOf(teams)}`] : []), ...(people.length ? [listOf(people)] : [])];
  return `Shared read-only with ${readers.join(teams.length > 1 || people.length > 1 ? ", and with " : " and ")}`;
}

/** The teams' archives of the owner's session (`listShares`' `teamArchives`): a
 * team archive never takes the owner's own work out of their lists, so the sharing popover says it: "Archived for
 * Acme by Sam Lee, Nov 24". */
export function teamArchivesSummary(archives: readonly TeamArchiveView[]): string {
  return archives.map((archive) => teamArchiveLabel(archive)).join(". ");
}

const SCOPE_TEXT: Record<ShareScope, { label: string; detail: (target: ShareTarget, branch: string | null, project: string) => string }> = {
  session: { label: "This chat", detail: () => "this chat and the sub-agents it starts" },
  branch: { label: "All chats on this branch", detail: (_target, branch) => `every chat on ${branch ?? "the branch"}, earlier and later ones, with their sub-agents` },
  project: { label: "All chats in this project", detail: (_target, _branch, project) => `every chat of ${project}, on every branch, earlier and later ones, with their sub-agents` },
};

/** Where a team member reads what the dialog is about through a share:
 * the session itself, the branch's team page, or the team's page for a project. */
function sharedPath(target: ShareTarget, teamSlug: string, repositoryKey: string | undefined, branch: string | null): string {
  if (target.kind === "session") return teamSessionPath(teamSlug, target.sessionId);
  if (target.kind === "branch" && repositoryKey && branch) return teamBranchPath(teamSlug, repositoryKey, branch);
  return teamPath(teamSlug);
}

/** Copies the link that whom a share is with (`name`) opens. */
function CopyShareLinkButton({ path, name }: { path: string; name: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <Button
      type="button"
      variant="ghost"
      size="sm"
      title={`Copy the link ${name} opens`}
      aria-label={`Copy the link for ${name}`}
      onClick={() => {
        void navigator.clipboard.writeText(`${window.location.origin}${path}`).then(() => {
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        });
      }}
    >
      {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
      {/* On a phone the icon alone, so that the share's words keep the row's room. */}
      <span className="max-sm:hidden">{copied ? "Copied" : "Copy link"}</span>
    </Button>
  );
}

/** Whom a session is shared with: a whole team, or some of the people in the user's teams. */
type Audience = "team" | "members";
const AUDIENCES: ReadonlyArray<{ id: Audience; label: string; detail: string }> = [
  { id: "team", label: "A team", detail: "everyone in it, also those who join later" },
  { id: "members", label: "Specific members", detail: "only the people you choose from your teams" },
];

/** One choice of a few, as a card: a radio button with what it means, and the plan it needs (`plan`) where the team
 * doesn't have it. */
function RadioCard({ name, value, checked, onChoose, label, detail, plan }: { name: string; value: string; checked: boolean; onChoose: () => void; label: string; detail: string; plan?: string | null }) {
  return (
    <label className={cn("flex cursor-pointer items-start gap-2 rounded-md border px-3 py-2 text-sm", checked && "border-primary bg-primary/5")}>
      <input type="radio" name={name} value={value} checked={checked} onChange={onChoose} className="mt-1" />
      <span className="min-w-0 flex-1">
        <span className="flex flex-wrap items-center gap-x-2 font-medium">
          {label}
          {plan ? <span className="rounded-full border px-2 py-px text-[11px] font-normal text-muted-foreground">{plan}</span> : null}
        </span>
        <span className="block text-xs text-muted-foreground">{detail}</span>
      </span>
    </label>
  );
}

export function ShareDialog({
  target,
  open,
  onOpenChange,
  promptGrantee,
  focus,
}: {
  target: ShareTarget;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** A session's Prompt access starts with this grantee (a request's Review). */
  promptGrantee?: PromptGranteeChoice | null;
  /** The section to show first. */
  focus?: "prompt-access";
}) {
  const sidebar = useSidebarControls();
  const teamsQuery = api.listTeams.useQuery({ queryKey: [...TEAMS_QUERY_KEY], queryData: {}, enabled: open });
  const sharesQuery = useTargetShares(target, open);
  const teams = teamsQuery.data?.status === 200 ? teamsQuery.data.payload.teams : [];
  const listed = sharesQuery.data?.status === 200 ? sharesQuery.data.payload : null;
  // An account workspace chat: shared by session alone, with no code or Git.
  const workspace = target.kind === "session" && target.projectId === null;
  const branch = listed?.branch?.name ?? (target.kind === "project" ? null : target.branchName);
  const projectSlug = listed?.project?.slug ?? (target.kind === "project" ? target.projectSlug : "the project");
  // A chats-only branch (no managed branch row) has no incarnation to share.
  const scopes: ShareScope[] = target.kind === "session" ? ["session", ...(listed?.branch ? (["branch"] as const) : []), ...(workspace ? [] : (["project"] as const))]
    : target.kind === "branch" ? ["branch", "project"] : ["project"];
  const [audience, setAudience] = useState<Audience>("team");
  const [team, setTeam] = useState<string>("");
  const [scope, setScope] = useState<ShareScope>(target.kind);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Without the Team plan a team shares single sessions, and only so many at a time.
  const { limitOf } = useTeamShareLimits(target.kind === "session" ? target.sessionId : null, open);
  const limit = limitOf(team);
  const refused = limit !== null && (scope !== "session" || limit.full);
  useEffect(() => {
    if (!team && teams[0]) setTeam(teams[0].slug);
  }, [team, teams]);
  useEffect(() => {
    if (open) {
      setAudience("team");
      setScope(target.kind);
      setError(null);
    }
  }, [open, target.kind]);

  const share = async () => {
    if (!team || busy || refused) return;
    setBusy("share");
    setError(null);
    try {
      const body = scope === "session" && target.kind === "session" ? { scope, team, sessionId: target.sessionId }
        : scope === "branch" && branch && target.projectId ? { scope, team, projectId: target.projectId, branchName: branch }
          : target.projectId ? { scope: "project" as const, team, projectId: target.projectId } : null;
      if (!body) return;
      await client.createShare({ body });
      await invalidateShares();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sharing didn't work."));
      // A team that got its last session meanwhile: the notice says which it shares.
      void queryClient.invalidateQueries({ queryKey: [...TEAM_SHARE_LIMITS_QUERY_KEY] });
    } finally {
      setBusy(null);
    }
  };
  const revoke = async (shareId: string) => {
    setBusy(shareId);
    setError(null);
    try {
      await client.revokeShare({ params: { shareId } });
      await invalidateShares();
    } catch (cause) {
      setError(apiErrorMessage(cause, "The share could not be revoked."));
    } finally {
      setBusy(null);
    }
  };

  const revokeButton = (shareId: string, what: string) => (
    <Button variant="ghost" size="sm" disabled={busy !== null} onClick={() => void revoke(shareId)} aria-label={`Stop sharing with ${what}`}>
      {busy === shareId ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
      <span className="max-sm:hidden">Revoke</span>
    </Button>
  );

  const shares = listed?.shares ?? [];
  // The members a session is shared with instead of a whole team.
  const members = listed?.members ?? [];
  // The teams' archives of a session, each under its team's first share ("Archived for Acme by Sam Lee, Nov 24").
  const teamArchives = listed?.teamArchives ?? [];
  const firstShareOf = new Map<string, string>();
  for (const item of shares) if (!firstShareOf.has(item.team.slug)) firstShareOf.set(item.team.slug, item.id);
  const archivesOf = (item: (typeof shares)[number]) => (firstShareOf.get(item.team.slug) === item.id ? teamArchives.filter((archive) => archive.team.slug === item.team.slug) : []);
  const unshared = teamArchives.filter((archive) => !firstShareOf.has(archive.team.slug));
  // What those it is shared with can read and do: behind the title's info button, and the dialog's description for screen
  // readers (the paragraph crowded the dialog).
  const readers = target.kind === "session" ? "Those you share it with" : "Team members";
  const about = workspace ? (
    <>
      {readers} can read the whole transcript, including tool output, and follow it live: its commands and their output, its queued
      messages and its drafts. A chat without a project has no branch, so no code or Git history is shared with it. They can also open the files its messages link,
      attach, save and upload, as they were then: only the chat's own files. They can't prompt, stop or fork a chat, stop its
      commands or answer its questions, unless you give them prompt access below.
    </>
  ) : (
    <>
      {readers} can read the whole transcript, including tool output, and follow it live: its commands and their output, its queued
      messages and drafts, and its branch's code and Git history. They can also open the files its messages link, attach, save and upload, as they were
      then: only the chat's own files, and you can stop sharing any one of them in the chat's Files. They can't prompt, stop or fork a chat, stop its commands, change its code or answer its
      questions{target.kind === "session" ? ", unless you give them prompt access below" : ""}.
    </>
  );
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {/* Wider on a desktop, so that shares and grants keep to one line. */}
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <div className="flex items-center gap-1.5">
            <DialogTitle className="flex items-center gap-2"><Share2 className="h-4 w-4" />{target.kind === "session" ? "Share" : "Share with a team"}</DialogTitle>
            <InfoPopover label={target.kind === "session" ? "What those you share it with can read" : "What team members can read"}>{about}</InfoPopover>
          </div>
          <DialogDescription className="sr-only">{about}</DialogDescription>
        </DialogHeader>

        {sharesQuery.isLoading ? <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading shares…</p> : null}
        {shares.length > 0 || members.length > 0 ? (
          <section aria-label="Current shares" className="space-y-1">
            <h3 className="text-xs font-medium text-muted-foreground">Shared now</h3>
            <ul className="divide-y rounded-md border">
              {shares.map((item) => (
                <li key={item.id} className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
                  {item.kind === "session" ? <MessageSquare className="h-4 w-4 shrink-0 text-muted-foreground" /> : item.kind === "branch" ? <GitBranch className="h-4 w-4 shrink-0 text-muted-foreground" /> : <FolderGit2 className="h-4 w-4 shrink-0 text-muted-foreground" />}
                  <span className="min-w-0 flex-1">
                    <AppLink href={`/t/${encodeURIComponent(item.team.slug)}`} className="font-medium hover:underline">{item.team.name}</AppLink>
                    <span className="text-muted-foreground"> · {shareLabel(item, projectSlug)}</span>
                  </span>
                  <CopyShareLinkButton path={sharedPath(target, item.team.slug, listed?.project?.repositoryKey, branch)} name={item.team.name} />
                  {revokeButton(item.id, `${item.team.name}: ${shareLabel(item, projectSlug)}`)}
                  {/* The team's archive of the session, under the row on its whole width. */}
                  {archivesOf(item).map((archive) => (
                    <p key={`${archive.team.slug}:${archive.scope}`} className="flex basis-full items-start gap-1 pl-6 text-xs text-muted-foreground">
                      <Archive aria-hidden className="mt-0.5 size-3 shrink-0" />
                      {teamArchiveLabel(archive)}
                    </p>
                  ))}
                </li>
              ))}
              {target.kind === "session"
                ? members.map((item) => (
                    <SharedMemberRow key={item.id} share={item} label={memberShareLabel(item)}>
                      <CopyShareLinkButton path={teamSessionPath(item.team.slug, target.sessionId)} name={item.member.name} />
                      {revokeButton(item.id, `${item.member.name}: ${memberShareLabel(item)}`)}
                    </SharedMemberRow>
                  ))
                : null}
            </ul>
            {unshared.map((archive) => (
              <p key={`${archive.team.slug}:${archive.scope}`} className="flex items-start gap-1 text-xs text-muted-foreground">
                <Archive aria-hidden className="mt-0.5 size-3 shrink-0" />
                {teamArchiveLabel(archive)}
              </p>
            ))}
            {shares.some((item) => item.depth > 0 || item.kind !== target.kind) || members.some((item) => item.depth > 0) ? (
              <p className="text-xs text-muted-foreground">Revoking a branch or project share, or the share of the chat that started this one, stops sharing everything it covers.</p>
            ) : null}
          </section>
        ) : null}

        {target.kind === "session" && teams.length > 0 ? (
          <fieldset>
            <legend className="mb-1.5 text-xs font-medium">Share with</legend>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {AUDIENCES.map((option) => (
                <RadioCard
                  key={option.id}
                  name="share-audience"
                  value={option.id}
                  checked={audience === option.id}
                  onChoose={() => {
                    setAudience(option.id);
                    setError(null);
                  }}
                  label={option.label}
                  detail={option.detail}
                />
              ))}
            </div>
          </fieldset>
        ) : null}
        {teamsQuery.isLoading ? null : teams.length > 0 && target.kind === "session" && audience === "members" ? (
          <ShareWithMembersForm key={target.sessionId} sessionId={target.sessionId} members={members} readingTeams={new Set(shares.map((item) => item.team.slug))} limitOf={limitOf} onShared={invalidateShares} onClose={() => onOpenChange(false)} />
        ) : teams.length === 0 ? (
          <div className="flex items-start gap-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
            <Users className="mt-0.5 h-4 w-4 shrink-0" />
            <span>
              You aren't in a team yet.{" "}
              {sidebar ? (
                <button
                  type="button"
                  className="cursor-pointer font-medium text-foreground underline"
                  onClick={() => {
                    onOpenChange(false);
                    sidebar.openTeams();
                  }}
                >
                  Create a team
                </button>
              ) : (
                <AppLink href="/teams" className="font-medium text-foreground underline" onClick={() => onOpenChange(false)}>
                  Create a team
                </AppLink>
              )}{" "}
              or accept an invitation first.
            </span>
          </div>
        ) : (
          <form
            className="min-w-0 space-y-3"
            onSubmit={(event) => {
              event.preventDefault();
              void share();
            }}
          >
            <label className="grid gap-1.5 text-xs font-medium">
              Team
              <select
                value={team}
                onChange={(event) => {
                  setTeam(event.target.value);
                  setError(null);
                }}
                className="h-9 rounded-md border bg-background px-2 text-sm"
              >
                {teams.map((item) => <option key={item.id} value={item.slug}>{item.name} (/t/{item.slug})</option>)}
              </select>
            </label>
            <fieldset className="grid gap-1.5">
              <legend className="mb-1 text-xs font-medium">What to share</legend>
              {scopes.map((option) => (
                <RadioCard
                  key={option}
                  name="share-scope"
                  value={option}
                  checked={scope === option}
                  onChoose={() => {
                    setScope(option);
                    setError(null);
                  }}
                  label={SCOPE_TEXT[option].label}
                  detail={SCOPE_TEXT[option].detail(target, branch, `project ${projectSlug}`)}
                  plan={offersPlans && limit && option !== "session" ? `${TEAM_PLAN.name} plan` : null}
                />
              ))}
            </fieldset>
            {limit && refused ? (
              <TeamShareLimitNotice limit={limit} scope={scope} onChanged={invalidateShares} onClose={() => onOpenChange(false)} />
            ) : (
              <>
                {limit ? <TeamShareCount limit={limit} /> : null}
                {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
              </>
            )}
            <div className="flex justify-end gap-2">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>Close</Button>
              <Button type="submit" disabled={!team || busy !== null || refused}>
                {busy === "share" ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
                Share read-only
              </Button>
            </div>
          </form>
        )}
        {/* A share that couldn't be revoked, where the form that says a share's error doesn't show. */}
        {(teams.length === 0 || (target.kind === "session" && audience === "members")) && error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        {/* Prompt access: a team that reads the chat, or one of its members who do, prompts it as you. */}
        {target.kind === "session" ? (
          <PromptAccessSection
            sessionId={target.sessionId}
            projectId={target.projectId}
            branchName={target.branchName}
            open={open}
            initialGrantee={promptGrantee ?? null}
            focus={focus === "prompt-access"}
          />
        ) : null}
        {/* Anyone with the link: a chat's own publication, project or workspace chat alike. */}
        {target.kind === "session" ? <PublishSection sessionId={target.sessionId} branchless={target.projectId === null} open={open} /> : null}
      </DialogContent>
    </Dialog>
  );
}

/** The owner's publication of a chat, refreshed by the change feed's `shares` family. */
export const sessionPublicationQueryKey = (sessionId: string) => ["getSessionPublication", sessionId] as const;
export function useSessionPublication(sessionId: string | null, enabled = true) {
  return api.getSessionPublication.useQuery({
    queryKey: [...sessionPublicationQueryKey(sessionId ?? "")],
    queryData: { params: { sessionId: sessionId ?? "" } },
    enabled: enabled && !!sessionId,
    retry: false,
  });
}

/** How a chat's publication reads in its header's Shared chip, or null while it isn't published. */
export function publicationSummary(publication: { published: boolean; inherited: { sessionName: string | null } | null; publication: unknown } | null | undefined): string | null {
  if (!publication?.published) return null;
  if (!publication.publication && publication.inherited)
    return `Published to the web as part of ${publication.inherited.sessionName ? `“${publication.inherited.sessionName}”` : "the chat that started it"}: anyone with the link can read it`;
  return "Published to the web: anyone with the link can read it";
}

/** A published chat's text link (`/p/<id>.txt`) on the origin of its public link; null if that isn't a URL. */
function publicTextUrl(publication: { sessionId: string; url: string }): string | null {
  try {
    return new URL(publicSessionTextPath(publication.sessionId), publication.url).href;
  } catch {
    return null;
  }
}

/** The text link's field, scrolled to the link's end: it starts as the public link does, so a field too narrow for the
 * whole link would look the same as the public link's, while its end (`….txt`) tells them apart. It scrolls there again
 * whenever its width changes (the window, or its button's label as Copied comes and goes), unless it has the focus. */
function TextLinkField({ url }: { url: string }) {
  const field = useRef<HTMLInputElement>(null);
  useLayoutEffect(() => {
    const input = field.current;
    if (!input) return;
    const toEnd = () => {
      if (document.activeElement !== input) input.scrollLeft = input.scrollWidth;
    };
    toEnd();
    const resized = new ResizeObserver(toEnd);
    resized.observe(input);
    return () => resized.disconnect();
  }, [url]);
  return (
    <input ref={field} readOnly value={url} aria-label="Text link" onFocus={(event) => event.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-md border bg-muted/40 px-2 font-mono text-xs" />
  );
}

/** Whether a published chat's visitors read its branch's code and Git. */
function CodeOption({ label, checked, disabled, onChange }: { label: string; checked: boolean; disabled: boolean; onChange: (checked: boolean) => void }) {
  return (
    <div className="flex items-center gap-1">
      <label className="flex min-h-8 cursor-pointer items-center gap-2 text-xs font-medium">
        <Checkbox checked={checked} disabled={disabled} onCheckedChange={(value) => onChange(value === true)} />
        {label}
      </label>
      <InfoPopover label="What the branch's code shows">
        Every file and the Git history, with its authors' email addresses, even of a private repository. The branches its sub-agents work on show too, also in
        your other projects. Without it, visitors still see the code the agent read or changed in the chat.
      </InfoPopover>
    </div>
  );
}

/**
 * Publish to the web: anyone with the link reads the chat, with its sub-agents, without signing in. Its own publication
 * can be ended here; one of the chat that started it is ended there. Its branch's code and Git show only where the owner
 * turns them on, before publishing or later. Once it is published, its text link too: its transcript as plain text
 * (`/p/<id>.txt`), which another agent reads from the link, with curl or its web fetch. `branchless`: a chat without a
 * project, whose sub-agents may have branches.
 */
function PublishSection({ sessionId, branchless, open }: { sessionId: string; branchless: boolean; open: boolean }) {
  const query = useSessionPublication(sessionId, open);
  const publication = query.data?.status === 200 ? query.data.payload : null;
  // The text is the page's, at its own path: on the server's origin, as the public link is.
  const textUrl = publication ? publicTextUrl(publication) : null;
  const [busy, setBusy] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [withCode, setWithCode] = useState(false);
  const [copied, setCopied] = useState<"page" | "text" | null>(null);
  const [error, setError] = useState<string | null>(null);
  // The question opens at the dialog's end: with its buttons in view.
  const question = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (confirming) question.current?.scrollIntoView({ block: "nearest" });
  }, [confirming]);
  const refresh = async () => {
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["getSessionPublication"] }),
      queryClient.invalidateQueries({ queryKey: ["listShares"] }),
    ]);
  };
  const run = async (request: () => Promise<unknown>, failed: string) => {
    setBusy(true);
    setError(null);
    try {
      await request();
      setConfirming(false);
      await refresh();
    } catch (cause) {
      setError(apiErrorMessage(cause, failed));
    } finally {
      setBusy(false);
    }
  };
  const publish = () => run(() => client.publishSession({ params: { sessionId }, body: { code: withCode } }), "The chat couldn't be published.");
  const unpublish = () => run(() => client.unpublishSession({ params: { sessionId } }), "The chat couldn't be unpublished.");
  const showCode = (code: boolean) => run(() => client.publishSession({ params: { sessionId }, body: { code } }), "That couldn't be changed.");
  const codeLabel = branchless ? "Show the code of its sub-agents' branches" : "Show the branch's code";
  const copy = (which: "page" | "text", url: string) => {
    void navigator.clipboard.writeText(url).then(() => {
      setCopied(which);
      setTimeout(() => setCopied((current) => (current === which ? null : current)), 1500);
    });
  };
  return (
    <section aria-label="Publish to the web" className="space-y-2 border-t pt-4">
      <h3 className="flex items-center gap-2 text-sm font-medium"><Globe className="h-4 w-4" />Anyone with the link</h3>
      {query.isLoading ? (
        <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</p>
      ) : !publication ? (
        <p className="text-sm text-muted-foreground">{query.error ? apiErrorMessage(query.error, "The chat's publication couldn't be read.") : null}</p>
      ) : publication.removal ? (
        <div role="note" className="space-y-1 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <p className="font-medium">
            {publication.removal.inherited
              ? `An administrator took ${publication.removal.sessionName ? `“${publication.removal.sessionName}”` : "the chat that started this one"} off the web, and this chat with it.`
              : "An administrator took this chat off the web."}
          </p>
          <p>{publication.removal.reason}</p>
          {publication.removal.rule ? <p>What it breaks: {publication.removal.rule}</p> : null}
          <p className="text-muted-foreground">
            It can't be published until an administrator allows it again.
            {publication.removal.contact ? (
              <>
                {" "}
                If you think this is wrong, write to{" "}
                <a href={objectToRemovalHref(publication.removal.contact, sessionId)} className="font-medium text-foreground underline underline-offset-4">
                  {publication.removal.contact}
                </a>
                .
              </>
            ) : null}
          </p>
        </div>
      ) : publication.published ? (
        <>
          <p className="text-xs text-muted-foreground">
            {publication.publication
              ? "Published: anyone with the link can read this chat and its sub-agents, without signing in. Search engines don't list it."
              : `Published as part of ${publication.inherited?.sessionName ? `“${publication.inherited.sessionName}”` : "the chat that started it"}: anyone with the link can read it. Unpublish that chat to end it.`}
          </p>
          <div className="flex items-center gap-2">
            <input readOnly value={publication.url} aria-label="Public link" onFocus={(event) => event.currentTarget.select()} className="h-9 min-w-0 flex-1 rounded-md border bg-muted/40 px-2 font-mono text-xs" />
            <Button type="button" variant="outline" size="sm" onClick={() => copy("page", publication.url)} aria-label="Copy the public link">
              {copied === "page" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
              <span className="max-sm:hidden">{copied === "page" ? "Copied" : "Copy link"}</span>
            </Button>
          </div>
          {textUrl ? (
            <>
              <p className="text-xs text-muted-foreground">As text, for another agent such as Claude Code or Codex to read: give it this link.</p>
              <div className="flex items-center gap-2">
                <TextLinkField url={textUrl} />
                <Button type="button" variant="outline" size="sm" onClick={() => copy("text", textUrl)} aria-label="Copy the text link">
                  {copied === "text" ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                  <span className="max-sm:hidden">{copied === "text" ? "Copied" : "Copy link"}</span>
                </Button>
              </div>
            </>
          ) : null}
          {publication.publication ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <CodeOption label={codeLabel} checked={publication.publication.code} disabled={busy} onChange={(code) => void showCode(code)} />
              <Button type="button" variant="ghost" size="sm" className="ml-auto" disabled={busy} onClick={() => void unpublish()}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                Unpublish
              </Button>
            </div>
          ) : null}
        </>
      ) : confirming ? (
        <div ref={question} className="scroll-mb-6 space-y-2 rounded-md border border-amber-500/40 bg-amber-500/5 p-3 text-xs">
          <p>Anyone with the link reads this chat and its sub-agents without signing in, including everything written later. They also see:</p>
          <ul className="list-disc space-y-1 pl-4">
            <li>the pictures the agent saw, such as screenshots of your browser</li>
            <li>its commands and their output, with only your saved secrets hidden</li>
            <li>the code the agent read or changed</li>
          </ul>
          <CodeOption label={codeLabel} checked={withCode} disabled={busy} onChange={setWithCode} />
          <p>
            Your instructions, your drafts and your computers' names stay out, except where the chat itself{withCode ? " or an AGENTS.md in the code" : ""} shows them.{" "}
            <a
              href={userDocsUrl("platform/publish-chats", "what-anyone-with-the-link-reads")}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-0.5 whitespace-nowrap font-medium underline underline-offset-2"
            >
              What visitors see
              <ExternalLink aria-hidden className="size-3" />
            </a>
          </p>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => setConfirming(false)}>Cancel</Button>
            <Button type="button" size="sm" disabled={busy} onClick={() => void publish()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Globe className="h-4 w-4" />}
              Publish
            </Button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="min-w-0 flex-1 text-xs text-muted-foreground">Publish this chat to the web: anyone with its link reads it, read-only, without signing in.</p>
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              setWithCode(false);
              setConfirming(true);
            }}
          >
            <Globe className="h-4 w-4" />
            Publish…
          </Button>
        </div>
      )}
      {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
    </section>
  );
}
