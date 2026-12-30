/**
 * What a team shares without the Team plan, where someone shares with it (the Share dialog, the launch dialog): how many
 * sessions it shares of those it can, and what to do when one more has no room, or when a whole branch or project is
 * chosen: stop sharing one, or get the Team plan. The server decides anyway, wherever a session is shared from. Inside
 * the iPhone app, which offers no plan, only stopping is offered.
 */
import { useState } from "react";
import { Loader2, X } from "lucide-react";
import { api, client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { offersPlans } from "@/app/billing/plan-offers";
import { Button } from "@/components/ui/button";
import { Callout } from "@/app/onboarding/onboarding-ui";
import type { TeamShareLimit } from "../../../contract";
import { TEAM_PLAN, teamSharesText } from "../../../shared/billing-plans";
import { teamBillingPath, teamSessionPath, type ShareScope } from "../../../shared/teams";
import { AppLink } from "./team-ui";

export const TEAM_SHARE_LIMITS_QUERY_KEY = ["getTeamShareLimits"] as const;
const NONE: readonly TeamShareLimit[] = [];

/** The user's teams that share only so many sessions at a time, read as the dialog opens; `limitOf` a team, null for one
 * without a limit. `sessionId`: the session to share, null for one that doesn't exist yet. `known`: whether they are read,
 * or can't be. */
export function useTeamShareLimits(sessionId: string | null, enabled = true) {
  const query = api.getTeamShareLimits.useQuery({
    queryKey: [...TEAM_SHARE_LIMITS_QUERY_KEY, sessionId ?? ""],
    queryData: { query: sessionId ? { sessionId } : {} },
    enabled,
    retry: false,
    // A teammate may have shared since it was last read: each opening reads it again, and the change feed when one
    // shares, or stops sharing, with the whole team. It says nothing of a session shared with members this one isn't
    // among, so while a team has no room it is read every few seconds too: whoever was asked to stop sharing one does
    // so while the dialog is open.
    staleTime: 0,
    refetchOnMount: "always",
    refetchInterval: (query) => (query.state.data?.status === 200 && query.state.data.payload.teams.some((limit) => limit.full) ? 5_000 : false),
  });
  const limits = query.data?.status === 200 ? query.data.payload.teams : NONE;
  return { limitOf: (slug: string) => limits.find((limit) => limit.team.slug === slug) ?? null, known: query.data?.status === 200 || query.isError };
}

/** "Acme shares 2 of 3 chats.", for a session that has room. A team that shares more than it could now (it did before
 * the limit, or under a Team plan that ended) has room only for what adds none: nothing to count then. */
export function TeamShareCount({ limit }: { limit: TeamShareLimit }) {
  return limit.shared > limit.limit ? null : <p className="text-xs text-muted-foreground">{teamSharesText(limit.team.name, limit.shared, limit.limit)}.</p>;
}

/** What a team without the Team plan shares, where its shares are listed: how many sessions, with how many of them that
 * list leaves out, and for an admin the plan that has no limit. */
export function TeamShareUse({ limit }: { limit: TeamShareLimit }) {
  const withMembers = limit.sessions.filter((session) => !session.wholeTeam).length;
  // The team's own chats count with those that its members share.
  const own = limit.sessions.filter((session) => session.ownedByTeam).length;
  return (
    <p className="text-sm text-muted-foreground">
      {teamSharesText(limit.team.name, limit.shared, limit.limit)}.{" "}
      {own ? `${own === limit.shared && own > 1 ? "All" : own} of them ${own === 1 ? "is" : "are"} ${limit.team.name}'s own. ` : ""}
      {withMembers ? `${withMembers} of them ${withMembers === 1 ? "is" : "are"} shared with specific members. ` : ""}
      {offersPlans && limit.role === "admin" ? (
        <>
          With{" "}
          <AppLink href={teamBillingPath(limit.team.slug)} className="font-medium text-foreground underline underline-offset-4">
            the {TEAM_PLAN.name} plan
          </AppLink>{" "}
          it shares any number of them, and whole branches and projects.
        </>
      ) : null}
    </p>
  );
}

const listOf = (names: readonly string[]) => (names.length <= 1 ? (names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`);

/** Why the team can't have the share as it is chosen: no room for one more session, with those it shares, or a whole
 * branch or project. An admin gets the way to the Team plan, a member whom to ask. */
export function TeamShareLimitNotice({ limit, scope, onChanged, onClose }: {
  limit: TeamShareLimit;
  scope: ShareScope;
  /** Reads the shares again. */
  onChanged: () => Promise<unknown>;
  /** Closes the dialog for a page this links. */
  onClose: () => void;
}) {
  const [stopping, setStopping] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { team, sessions, shared } = limit;
  const admin = limit.role === "admin";
  const admins = listOf(limit.admins.slice(0, 3).map((person) => person.name));
  // One where it shares three; more where it shares more than it could now.
  const stop = shared - limit.limit + 1;
  const canStop = sessions.some((session) => session.shareIds.length > 0);
  const stopSharing = async (key: string, shareIds: readonly string[]) => {
    setStopping(key);
    setError(null);
    try {
      for (const shareId of shareIds) await client.revokeShare({ params: { shareId } });
    } catch (cause) {
      setError(apiErrorMessage(cause, "It is still shared."));
    } finally {
      await onChanged();
      setStopping(null);
    }
  };
  return (
    <Callout
      tone="info"
      role="status"
      title={
        scope === "session"
          ? `${teamSharesText(team.name, shared, limit.limit)}.`
          : offersPlans
            ? `Sharing a whole ${scope} needs the ${TEAM_PLAN.name} plan.`
            : `${team.name} can't share a whole ${scope}.`
      }
      actions={
        offersPlans && admin ? (
          <Button asChild size="sm" variant="outline">
            <AppLink href={teamBillingPath(team.slug)} onClick={onClose}>
              Get the {TEAM_PLAN.name} plan
            </AppLink>
          </Button>
        ) : null
      }
    >
      {scope === "session" ? (
        <>
          <ul className="my-2 max-h-56 divide-y overflow-y-auto overscroll-contain rounded-md border bg-background" aria-label={`Chats ${team.name} shares`}>
            {sessions.map((session, index) => {
              const key = session.id ?? `hidden-${index}`;
              const name = session.name?.trim() || "Untitled chat";
              return (
                <li key={key} className="flex min-w-0 items-center gap-2 px-3 py-1.5">
                  <span className="min-w-0 flex-1">
                    {session.id ? (
                      <AppLink href={teamSessionPath(team.slug, session.id)} onClick={onClose} className="line-clamp-2 font-medium text-foreground [overflow-wrap:anywhere] hover:underline" title={name}>
                        {name}
                      </AppLink>
                    ) : (
                      <span className="block text-foreground">{session.owner.name}'s chat</span>
                    )}
                    <span className="block truncate text-xs text-muted-foreground">
                      {session.ownedByTeam ? `On ${team.name}'s workers` : session.wholeTeam ? session.owner.name : session.id ? `${session.owner.name}, with specific members` : "With specific members"}
                    </span>
                  </span>
                  {session.shareIds.length ? (
                    <Button type="button" variant="ghost" size="sm" disabled={stopping !== null} onClick={() => void stopSharing(key, session.shareIds)} aria-label={`Stop sharing ${session.id ? name : "it"}`}>
                      {stopping === key ? <Loader2 aria-hidden className="animate-spin" /> : <X aria-hidden />}
                      {/* On a phone the icon alone, as for the shares above: the session's name keeps the row's room. */}
                      <span className="max-sm:hidden">Stop sharing</span>
                    </Button>
                  ) : null}
                </li>
              );
            })}
          </ul>
          {shared > sessions.length ? <p>And {shared - sessions.length} more.</p> : null}
          {error ? <p role="alert" className="text-destructive">{error}</p> : null}
          <p>
            {sessions.some((session) => session.ownedByTeam) ? `Archiving a chat on ${team.name}'s workers makes room too. ` : ""}
            {!offersPlans
              ? admin || canStop
                ? `Stop sharing ${stop === 1 ? "one" : stop}.`
                : `Ask ${admins || "an admin"} to stop sharing ${stop === 1 ? "one" : stop}.`
              : admin
                ? `Stop sharing ${stop === 1 ? "one" : stop}, or get the ${TEAM_PLAN.name} plan to share any number of chats.`
                : canStop
                  ? `Stop sharing ${stop === 1 ? "one" : stop}, or ask ${admins || "an admin"} to get the ${TEAM_PLAN.name} plan, which shares any number of chats.`
                  : `Ask ${admins || "an admin"} to stop sharing ${stop === 1 ? "one" : stop}, or to get the ${TEAM_PLAN.name} plan, which shares any number of chats.`}
          </p>
        </>
      ) : (
        <p>
          {team.name} shares single chats, up to {limit.limit} at a time.{offersPlans && !admin ? ` Ask ${admins || "an admin"} for the ${TEAM_PLAN.name} plan.` : ""}
        </p>
      )}
    </Callout>
  );
}
