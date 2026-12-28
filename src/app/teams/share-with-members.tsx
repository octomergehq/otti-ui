/**
 * The Share dialog's part for specific members: a chat, with the sub-agents it starts, is shared read-only with people
 * the user is in a team with, one or several, instead of a whole team. Each reads it through that team, as its members
 * read what the whole team reads; the rest of the team doesn't. They are told by email unless the user unticks it.
 */
import { useMemo, useState, type ReactNode } from "react";
import { Loader2, Search, Share2, Users } from "lucide-react";
import { api, client } from "@/api/client";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { SharedMember, TeamShareLimit } from "../../../contract";
import { MEMBER_SHARES_MAX, teamMembersPath } from "../../../shared/teams";
import { emailDeliveryState } from "./email-delivery";
import { TeamShareCount, TeamShareLimitNotice } from "./share-limit";
import { AppLink, PersonAvatar, type TeamPerson } from "./team-ui";

type TeamName = { slug: string; name: string };
/** Someone the user is in a team with: the team the chat is shared with them in, and all they have in common. */
type Teammate = { person: TeamPerson; team: TeamName; teams: readonly TeamName[] };

/** With more people than this, a field above the list finds them by name. */
const FILTER_FROM = 8;
const NOBODY: ReadonlyArray<TeamName & { members: TeamPerson[] }> = [];

/** Everyone in the user's teams, each once: under the first team they have in common. */
function teammatesOf(teams: ReadonlyArray<TeamName & { members: readonly TeamPerson[] }>): Teammate[] {
  const found = new Map<string, { person: TeamPerson; teams: TeamName[] }>();
  for (const { slug, name, members } of teams)
    for (const person of members) {
      const known = found.get(person.id);
      if (known) known.teams.push({ slug, name });
      else found.set(person.id, { person, teams: [{ slug, name }] });
    }
  return [...found.values()].map(({ person, teams: common }) => ({ person, team: common[0]!, teams: common }));
}

/** Whether what is typed starts a word of their name, or their handle. */
function matches(person: TeamPerson, typed: string): boolean {
  const query = typed.trim().toLowerCase().replace(/^@/, "");
  const name = person.name.toLowerCase();
  return !query || person.handle.toLowerCase().startsWith(query) || name.startsWith(query) || name.includes(` ${query}`);
}

/** Shares the chat with the members the user ticks. */
export function ShareWithMembersForm({ sessionId, members, readingTeams, limitOf, onShared, onClose }: {
  sessionId: string;
  /** Whom the chat is shared with already. */
  members: readonly SharedMember[];
  /** The teams that read the chat, by slug: their members do already. */
  readingTeams: ReadonlySet<string>;
  /** What a team shares without the Team plan, by its slug; null for one without a limit. */
  limitOf: (team: string) => TeamShareLimit | null;
  /** Reads again what shows whom it is shared with. */
  onShared: () => Promise<unknown>;
  onClose: () => void;
}) {
  const [chosen, setChosen] = useState<ReadonlySet<string>>(new Set());
  const [filter, setFilter] = useState("");
  const [email, setEmail] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const query = api.listTeammates.useQuery({ queryKey: ["listTeammates"], queryData: {} });
  const teams = query.data?.status === 200 ? query.data.payload.teams : NOBODY;
  const teammates = useMemo(() => teammatesOf(teams), [teams]);
  // Shared with them on its own: a share of the chat that started it is that chat's.
  const already = useMemo(() => new Set(members.filter((share) => share.depth === 0).map((share) => share.member.id)), [members]);
  const picked = teammates.filter(({ person }) => chosen.has(person.id) && !already.has(person.id));
  const listed = teammates.filter(({ person }) => matches(person, filter));
  const inSeveralTeams = new Set(teammates.map(({ team }) => team.slug)).size > 1;
  // Someone is shared with in a team that has room for the chat, where they have several in common with the user.
  const shareThrough = (teams: readonly TeamName[]) => teams.find((team) => !limitOf(team.slug)?.full) ?? teams[0]!;
  // The teams the chat would be shared in, those with a limit: the one team there is before anyone is ticked.
  const limits = [...new Set((picked.length || inSeveralTeams ? picked : teammates).map(({ teams }) => shareThrough(teams).slug))].flatMap((slug) => limitOf(slug) ?? []);
  const full = limits.find((limit) => limit.full) ?? null;
  // Where the installation sends no email there is nothing to tick: they get the link another way.
  const settings = api.getSettings.useQuery({ queryKey: ["getSettings"], queryData: {} });
  const mailOff = settings.data?.status === 200 && settings.data.payload.installation?.email === false;

  const choose = (id: string, on: boolean) => {
    setError(null);
    setChosen((current) => {
      const next = new Set(current);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  };
  const share = async () => {
    if (busy || !picked.length || full) return;
    setBusy(true);
    setError(null);
    try {
      await client.shareSessionWithMembers({ params: { sessionId }, body: { members: picked.map(({ person, teams }) => ({ team: shareThrough(teams).slug, member: person.id })), email: email && !mailOff } });
      setChosen(new Set());
      setFilter("");
      await onShared();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Sharing didn't work."));
    } finally {
      setBusy(false);
    }
  };

  if (query.isLoading)
    return (
      <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="h-4 w-4 animate-spin" />
        Finding the people in your teams…
      </p>
    );
  if (query.data?.status !== 200)
    return (
      <p role="alert" className="text-sm text-destructive">
        {apiErrorMessage(query.error, "The people in your teams couldn't be loaded.")}
      </p>
    );
  if (!teammates.length)
    return (
      <div className="flex items-start gap-2 rounded-md border border-dashed p-3 text-sm text-muted-foreground">
        <Users aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
        <span>
          Nobody else is in your {teams.length === 1 ? "team" : "teams"} yet. Invite someone to{" "}
          {teams.map((team, index) => (
            <span key={team.slug}>
              {index ? (index === teams.length - 1 ? " or " : ", ") : null}
              <AppLink href={teamMembersPath(team.slug)} className="font-medium text-foreground underline" onClick={onClose}>
                {team.name}
              </AppLink>
            </span>
          ))}
          .
        </span>
      </div>
    );
  return (
    <form
      className="min-w-0 space-y-3"
      onSubmit={(event) => {
        event.preventDefault();
        void share();
      }}
    >
      <div className="space-y-1.5">
        {teammates.length > FILTER_FROM ? (
          <div className="relative">
            <Search aria-hidden className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={filter} onChange={(event) => setFilter(event.target.value)} aria-label="Find someone in your teams" placeholder="Name or handle" autoComplete="off" autoCapitalize="none" spellCheck={false} className="h-9 pl-8" />
          </div>
        ) : null}
        <ul aria-label="People in your teams" className="max-h-64 divide-y overflow-y-auto overscroll-contain rounded-md border">
          {listed.map(({ person, team, teams: common }, index) => {
            const shared = already.has(person.id);
            const through = common.filter((entry) => readingTeams.has(entry.slug)).map((entry) => entry.name);
            const heading = inSeveralTeams && team.slug !== listed[index - 1]?.team.slug;
            return (
              <li key={person.id}>
                {heading ? <p className="border-b bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">{team.name}</p> : null}
                <label className={cn("flex min-h-10 items-center gap-2.5 px-3 py-1.5 text-sm max-md:min-h-11", shared ? "cursor-default" : "cursor-pointer hover:bg-muted/40")}>
                  <Checkbox checked={shared || chosen.has(person.id)} disabled={shared || busy} onCheckedChange={(checked) => choose(person.id, checked === true)} />
                  <PersonAvatar person={person} />
                  <span className="min-w-0 flex-1 truncate">
                    <span className="font-medium">{person.name}</span> <span className="text-muted-foreground">@{person.handle}</span>
                  </span>
                  {shared || through.length ? <span className="shrink-0 text-xs text-muted-foreground">{shared ? "Shared" : `Reads it through ${through.join(", ")}`}</span> : null}
                </label>
              </li>
            );
          })}
          {listed.length ? null : <li className="px-3 py-2 text-sm text-muted-foreground">Nobody in your teams matches “{filter.trim()}”.</li>}
        </ul>
        <p className="text-xs text-muted-foreground">
          They read this chat and the sub-agents it starts{readingTeams.size ? "" : "; the rest of the team doesn't"}.
          {picked.length > MEMBER_SHARES_MAX ? ` Choose at most ${MEMBER_SHARES_MAX} at once, or share it with the team.` : ""}
        </p>
      </div>
      {mailOff ? (
        <p className="text-xs text-muted-foreground">This installation doesn't send email: copy the link for them once you share it.</p>
      ) : (
        <label className="flex w-fit cursor-pointer items-center gap-2 text-sm">
          <Checkbox checked={email} onCheckedChange={(checked) => setEmail(checked === true)} />
          Email them the link
        </label>
      )}
      {full ? (
        <TeamShareLimitNotice limit={full} scope="session" onChanged={onShared} onClose={onClose} />
      ) : (
        <>
          {limits.length === 1 ? <TeamShareCount limit={limits[0]!} /> : null}
          {error ? <p role="alert" className="text-sm text-destructive">{error}</p> : null}
        </>
      )}
      <div className="flex justify-end gap-2">
        <Button type="button" variant="outline" onClick={onClose}>Close</Button>
        <Button type="submit" disabled={busy || !picked.length || picked.length > MEMBER_SHARES_MAX || full !== null}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Share2 className="h-4 w-4" />}
          Share read-only
        </Button>
      </div>
    </form>
  );
}

/** A member the chat is shared with, in the dialog's Shared now: who they are and in which team, how it reaches them, and
 * what became of the email that told them; then the dialog's actions on the share (`children`). */
export function SharedMemberRow({ share, label, children }: {
  share: SharedMember;
  /** How the share reaches this chat ("this chat", "as part of …"). */
  label: string;
  children: ReactNode;
}) {
  const delivery = share.depth === 0 ? emailDeliveryState(share.emailDelivery) : null;
  return (
    <li className="flex flex-wrap items-center gap-x-2 gap-y-1 px-3 py-2 text-sm">
      <PersonAvatar person={share.member} />
      <span className="min-w-0 flex-1">
        <span className="font-medium">{share.member.name}</span>
        <span className="text-muted-foreground"> @{share.member.handle} in {share.team.name} · {label}</span>
        {delivery ? (
          <span className="flex items-start gap-1 text-xs text-muted-foreground">
            <span className="mt-px">{delivery.icon}</span>
            <span>{delivery.text}</span>
          </span>
        ) : null}
      </span>
      {children}
    </li>
  );
}
