import { useState } from "react";
import { FolderGit2, GitBranch, Loader2, LogOut, MessageSquare, Trash2, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { Onboarding } from "@/app/chat/onboarding";
import { useSidebarControls } from "@/app/sidebar/sidebar-context";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { TeamPageFrame } from "@/app/team-list/TeamPageFrame";
import { useTeamTabCounts } from "@/app/team-list/team-list-data";
import { refreshBilling, useBilling } from "@/app/billing/billing-api";
import { formatUsd } from "../../../shared/billing-plans";
import { teamRepositoryLabel } from "../../../shared/teams";
import { TeamNotFound } from "./team-page";
import { AppLink, PersonAvatar, relativeTime, TEAMS_QUERY_KEY } from "./team-ui";
import { TEAM_SHARE_LIMITS_QUERY_KEY, TeamShareUse, useTeamShareLimits } from "./share-limit";
import { apiErrorMessage } from "@/api/api-error";
import { Invitations } from "./team-invitations";

/** `/t/<team>/members`: the team page's Members and shares tab: members,
 * invitations and the team's shares. Where the team's Team plan covers it, inviting,
 * removing and leaving say what they change on the bill and in coverage. */
export function TeamMembersPage({ team }: { team: string }) {
  const userQuery = api.getCurrentUser.useQuery({ queryKey: ["getCurrentUser"], queryData: {} });
  if (userQuery.isLoading) return <div role="status" className="p-8 text-sm text-muted-foreground">Loading…</div>;
  if (userQuery.data?.status !== 200) return <Onboarding prompt="" onSuccess={() => void userQuery.refetch()} />;
  return <Members team={team} userId={userQuery.data.payload.id} />;
}

function Members({ team, userId }: { team: string; userId: string }) {
  const sidebar = useSidebarControls();
  const teamQuery = api.getTeam.useQuery({ queryKey: ["getTeam", team], queryData: { params: { team } }, retry: false });
  const sharesQuery = api.getTeamShares.useQuery({ queryKey: ["getTeamShares", team], queryData: { params: { team } }, retry: false });
  const tabs = useTeamTabCounts(team);
  const { billing } = useBilling();
  // What the team shares without the Team plan; null where it has no limit.
  const { limitOf } = useTeamShareLimits(null);
  const [pending, setPending] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // What a dialog asks about first: leaving, deleting the team, or removing the member it names.
  const [confirm, setConfirm] = useState<null | "leave" | "delete" | { id: string; name: string }>(null);
  if (teamQuery.isLoading) return <div role="status" className="flex items-center gap-2 p-8 text-sm text-muted-foreground"><Loader2 className="h-4 w-4 animate-spin" />Loading…</div>;
  if (teamQuery.error || teamQuery.data?.status !== 200) return <TeamNotFound />;
  const { team: view, members, invitations } = teamQuery.data.payload;
  const admin = view.role === "admin";
  const shareLimit = limitOf(view.slug);
  const shares = sharesQuery.data?.status === 200 ? sharesQuery.data.payload.shares : [];
  // The team's Team plan, where it covers the team: what a member costs it a period.
  const subscription = billing?.teams.find((entry) => entry.slug === view.slug)?.subscription;
  const seatPrice = subscription?.entitled && billing?.teamPlan ? `${formatUsd(billing.teamPlan.seatPrices[subscription.interval])}/${subscription.interval}` : null;

  const refresh = () => Promise.all([
    queryClient.invalidateQueries({ queryKey: ["getTeam", team] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamShares", team] }),
    queryClient.invalidateQueries({ queryKey: [...TEAM_SHARE_LIMITS_QUERY_KEY] }),
    queryClient.invalidateQueries({ queryKey: ["getTeamWork", team] }),
    queryClient.invalidateQueries({ queryKey: [...TEAMS_QUERY_KEY] }),
    // Members are who the team's Team plan covers and bills.
    billing ? refreshBilling() : null,
  ]);
  const run = async (key: string, action: () => Promise<unknown>, after?: () => void) => {
    setPending(key);
    setError(null);
    try {
      await action();
      await refresh();
      after?.();
    } catch (cause) {
      setError(apiErrorMessage(cause, "That didn't work."));
    } finally {
      setPending(null);
    }
  };
  const goToTeams = () => sidebar?.openTeams({ leave: true });
  const removing = confirm !== null && typeof confirm === "object" ? confirm : null;

  return (
    <TeamPageFrame team={view} members={members} tabs={tabs} current="members">
      <div className="space-y-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <p className="max-w-2xl text-sm text-muted-foreground">
            You are {admin ? "an admin" : "a member"} of {view.name}. {admin ? "Admins invite and remove members and remove shares." : "Admins manage members and shares."}
          </p>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => setConfirm("leave")}><LogOut className="h-4 w-4" />Leave team</Button>
            {admin ? <Button variant="outline" size="sm" className="text-destructive" onClick={() => setConfirm("delete")}><Trash2 className="h-4 w-4" />Delete team</Button> : null}
          </div>
        </div>
        {error ? <p role="alert" className="rounded-md bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p> : null}

        <section aria-labelledby="members-heading" className="space-y-2">
          <h2 id="members-heading" className="text-sm font-medium">Members ({members.length})</h2>
          <ul className="divide-y rounded-lg border">
            {members.map((member) => (
              <li key={member.id} className="flex flex-wrap items-center gap-3 p-3">
                <PersonAvatar person={member} className="size-7" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{member.name}{member.id === userId ? " (you)" : ""}</span>
                  <span className="block truncate text-xs text-muted-foreground">@{member.handle} · joined {relativeTime(member.joinedAt)}</span>
                </span>
                {member.disabled ? (
                  <span className="inline-flex h-5 shrink-0 items-center rounded-md border border-border bg-muted/60 px-1.5 text-[11px] font-medium leading-none text-muted-foreground">Account disabled</span>
                ) : null}
                {admin && member.id !== userId ? (
                  <select
                    aria-label={`Role of ${member.name}`}
                    value={member.role}
                    disabled={pending !== null}
                    onChange={(event) => void run(`role:${member.id}`, () => client.updateTeamMember({ params: { team, userId: member.id }, body: { role: event.target.value as "admin" | "member" } }))}
                    className="h-8 rounded-md border bg-background px-2 text-xs"
                  >
                    <option value="member">Member</option>
                    <option value="admin">Admin</option>
                  </select>
                ) : (
                  <span className="rounded bg-muted px-2 py-0.5 text-xs text-muted-foreground">{member.role === "admin" ? "Admin" : "Member"}</span>
                )}
                {admin && member.id !== userId ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    aria-label={`Remove ${member.name}`}
                    disabled={pending !== null}
                    onClick={() => setConfirm({ id: member.id, name: member.name })}
                  >
                    {pending === `remove:${member.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                    Remove
                  </Button>
                ) : null}
              </li>
            ))}
          </ul>
          <p className="text-xs text-muted-foreground">
            A member who leaves or is removed takes their shares with them{seatPrice ? `, and their seat (${seatPrice}) off the Team plan's bill, prorated` : ""}.
          </p>
        </section>

        {admin ? <Invitations team={team} members={members} invitations={invitations} pending={pending} run={run} seatPrice={seatPrice} teamName={view.name} /> : null}

        <section aria-labelledby="shares-heading" className="space-y-2">
          <h2 id="shares-heading" className="text-sm font-medium">Shared with {view.name}</h2>
          {shareLimit ? <TeamShareUse limit={shareLimit} /> : null}
          {shares.length === 0 ? (
            <p className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">{view.accountId ? "No member shares a chat of theirs yet." : "Nothing is shared with the team yet."}</p>
          ) : (
            <ul className="divide-y rounded-lg border">
              {shares.map((share) => (
                <li key={share.id} className="flex flex-wrap items-center gap-3 p-3">
                  {share.kind === "session" ? <MessageSquare className="h-4 w-4 text-muted-foreground" /> : share.kind === "branch" ? <GitBranch className="h-4 w-4 text-muted-foreground" /> : <FolderGit2 className="h-4 w-4 text-muted-foreground" />}
                  <span className="min-w-0 flex-1 text-sm">
                    {share.kind === "session" && share.session ? (
                      <AppLink href={share.session.path} className="font-medium hover:underline">{share.session.name ?? "Untitled chat"}</AppLink>
                    ) : share.kind === "branch" && share.branchPath ? (
                      <>All chats on <AppLink href={share.branchPath} className="font-mono font-medium hover:underline">{share.branchName}</AppLink></>
                    ) : (
                      <>All chats of project <span className="font-mono font-medium">{share.projectSlug}</span></>
                    )}
                    <span className="block truncate text-xs text-muted-foreground">
                      <span className="font-mono">{teamRepositoryLabel(share.repositoryKey)}</span> · shared by {share.owner.name} · {relativeTime(share.createdAt)}
                    </span>
                  </span>
                  {share.canRemove ? (
                    <Button variant="ghost" size="sm" disabled={pending !== null} onClick={() => void run(`share:${share.id}`, () => client.revokeShare({ params: { shareId: share.id } }))}>
                      {pending === `share:${share.id}` ? <Loader2 className="h-4 w-4 animate-spin" /> : <X className="h-4 w-4" />}
                      {share.owner.id === userId ? "Stop sharing" : "Remove"}
                    </Button>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>

      <Dialog open={confirm !== null} onOpenChange={(open) => !open && setConfirm(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{removing ? `Remove ${removing.name} from ${view.name}?` : confirm === "delete" ? `Delete ${view.name}?` : `Leave ${view.name}?`}</DialogTitle>
            <DialogDescription>
              {removing
                ? `${removing.name} can no longer open ${view.accountId ? `${view.name}'s projects and chats, or what its members shared` : `what ${view.name}'s members shared`}. What they shared with the team, or with members of it, stops being shared.${view.accountId ? " Agents that work for them stop, and their waiting messages are removed." : ""}${seatPrice ? ` Their seat (${seatPrice}) comes off the Team plan's bill, prorated.` : ""}`
                : confirm === "delete"
                ? `Members lose access to everything shared with the team, or with them in it, its shares and invitations are removed, and its links stop working.${view.accountId ? " Its workers are disconnected and its secrets deleted. If it still has projects of its own, delete them on its Workers page first." : ""} This can't be undone.${seatPrice ? " A team whose Team plan still renews can't be deleted: cancel the plan on the Billing tab first." : ""}`
                : `You lose access to ${view.accountId ? `${view.name}'s projects and chats, and to ` : ""}what the team's members shared, and what you shared with the team, or with members of it, stops being shared.${view.accountId ? " Agents that work for you in its chats stop, and your waiting messages are removed." : ""}${seatPrice ? " The team's Team plan stops covering you: you go on with Free, unless you have a plan of your own." : ""}`}
            </DialogDescription>
          </DialogHeader>
          <div className="flex justify-end gap-2">
            <Button variant="outline" onClick={() => setConfirm(null)}>Cancel</Button>
            <Button
              variant="destructive"
              disabled={pending !== null}
              onClick={() => {
                setConfirm(null);
                if (removing) void run(`remove:${removing.id}`, () => client.removeTeamMember({ params: { team, userId: removing.id } }));
                else if (confirm === "delete") void run("delete", () => client.deleteTeam({ params: { team } }), goToTeams);
                else void run("leave", () => client.removeTeamMember({ params: { team, userId } }), goToTeams);
              }}
            >
              {removing ? "Remove" : confirm === "delete" ? "Delete team" : "Leave team"}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </TeamPageFrame>
  );
}
