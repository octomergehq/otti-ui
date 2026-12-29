/**
 * The skills a composer's `/` offers: those of the conversation the message
 * goes to, its account's and its project branch's. A chat asks by its session,
 * so the list follows it to another branch; New Chat by the project and branch
 * chosen there; a teammate with prompt access through the team, for the
 * owner's skills. In a team's own chat the account is the team's.
 */
import { useEffect, useMemo } from "react";
import { api } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { skillReferenceOf, type SkillReference } from "../../../shared/skill-references";

/** Whose skills a composer offers. */
export type SkillSource =
  | { kind: "chat"; sessionId: string }
  | { kind: "teammate"; team: string; sessionId: string }
  | { kind: "branch"; projectId: string; branchName: string }
  /** A chat without a project: the account's alone. */
  | { kind: "account" }
  /** Not known yet: New Chat while its projects load. */
  | { kind: "pending" };

/** A skill as the list shows it and a message names it. */
export type ChatSkill = SkillReference & { description: string };

export type ChatSkills = {
  /** Null until they are read, also when that failed. */
  skills: readonly ChatSkill[] | null;
  loading: boolean;
  failed: boolean;
  /** Only the project's could not be read: `skills` holds the account's. */
  projectFailed: boolean;
};

/** A list is offered as it was read for ten seconds: a skill added since shows the next time it opens. */
const READ = { staleTime: 10_000, retry: 1, refetchOnWindowFocus: false } as const;

const NO_SKILLS: ChatSkills = { skills: null, loading: false, failed: false, projectFailed: false };

/** A project's skills first, then the account's, each by name. */
const inOrder = (skills: ChatSkill[]) =>
  skills.sort((a, b) => (a.scope === b.scope ? a.name.localeCompare(b.name) || a.path.localeCompare(b.path) : a.scope === "project" ? -1 : 1));

/**
 * The skills of `source`, read once the field had the focus (`visited`) or its
 * text names some (`named`), so that the list is there when `/` opens it
 * (`open`), and again when the last read is no longer fresh by then. Without a
 * source the field offers none.
 */
export function useChatSkills(source: SkillSource | null, { visited, named, open }: { visited: boolean; named: boolean; open: boolean }): ChatSkills {
  const enabled = visited || named || open;
  const teammate = source?.kind === "teammate" ? source : null;
  const own = source && source.kind !== "teammate" && source.kind !== "pending" ? source : null;
  const account = useAccount();
  const ownQuery = account.api.r5dctlSkillsList.useQuery({
    queryKey: account.key(["r5dctlSkillsList", own]),
    queryData: { query: own?.kind === "chat" ? { session: own.sessionId } : own?.kind === "branch" ? { project: own.projectId, branch: own.branchName } : {} },
    enabled: enabled && !!own,
    ...READ,
  });
  const teammateQuery = api.getTeamSessionSkills.useQuery({
    queryKey: ["getTeamSessionSkills", teammate?.team ?? "", teammate?.sessionId ?? ""],
    queryData: { params: { team: teammate?.team ?? "", sessionId: teammate?.sessionId ?? "" } },
    enabled: enabled && !!teammate,
    ...READ,
  });
  const query = teammate ? teammateQuery : ownQuery;
  const { isStale, refetch } = query;
  const readable = !!own || !!teammate;
  useEffect(() => {
    if (readable && (open || named) && isStale) void refetch({ cancelRefetch: false });
    // Only as the list opens or the text begins to name skills.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, named]);

  const ownList = own && ownQuery.data?.status === 200 ? ownQuery.data.payload : null;
  const teammateList = teammate && teammateQuery.data?.status === 200 ? teammateQuery.data.payload : null;
  const skills = useMemo(() => {
    if (ownList) return inOrder(ownList.skills.filter((skill) => skill.valid).map((skill) => ({ ...skillReferenceOf(skill), description: skill.description })));
    return teammateList ? inOrder(teammateList.skills.map((skill) => ({ ...skill }))) : null;
  }, [ownList, teammateList]);
  if (!source) return NO_SKILLS;
  return { skills, loading: !skills && !query.isError, failed: !skills && query.isError, projectFailed: (ownList ?? teammateList)?.projectUnreadable === true };
}

/** The unfinished `/name` at the caret, at the start of the text or after a space: a slash inside a path or an address is not one. */
export function skillAtCursor(value: string, cursor: number): { start: number; end: number; query: string } | null {
  const match = /(?:^|\s)\/([A-Za-z0-9-]*)$/.exec(value.slice(0, cursor));
  return match ? { start: cursor - match[1]!.length - 1, end: cursor, query: match[1]! } : null;
}

/** The whole `/name` the text up to `end` ends with, also before punctuation: "/deploy", "/deploy,", "/deploy.". */
export function skillNameBefore(value: string, end: number): { start: number; end: number; name: string } | null {
  const match = /(?:^|\s)\/([A-Za-z0-9-]+)([.,;:!?…)\]}"'”’]*)$/.exec(value.slice(0, end));
  if (!match) return null;
  const nameEnd = end - match[2]!.length;
  return { start: nameEnd - match[1]!.length - 1, end: nameEnd, name: match[1]! };
}

/** How well `/query` names a skill, best first: its whole name, its start, the start of a later word of it; null when it doesn't. */
function matchRank(name: string, query: string): number | null {
  if (!query || name === query) return 0;
  if (name.startsWith(query)) return 1;
  return name.includes(`-${query}`) ? 2 : null;
}

export type SkillGroup = { scope: SkillReference["scope"]; skills: ChatSkill[] };

/** The skills `/query` names, by whose they are, best match first: Enter picks the first. */
export function matchingSkills(skills: readonly ChatSkill[], typed: string): SkillGroup[] {
  const query = typed.toLowerCase();
  const found = skills.flatMap((skill) => {
    const rank = matchRank(skill.name, query);
    return rank === null ? [] : [{ skill, rank }];
  });
  return (["project", "account"] as const)
    .map((scope) => ({ scope, matches: found.filter(({ skill }) => skill.scope === scope).sort((a, b) => a.rank - b.rank) }))
    .filter(({ matches }) => matches.length)
    .sort((a, b) => a.matches[0]!.rank - b.matches[0]!.rank)
    .map(({ scope, matches }) => ({ scope, skills: matches.map(({ skill }) => skill) }));
}

/** The skill `/typed` names in full, a project's before the account's of the same name. */
export function skillNamed(skills: readonly ChatSkill[] | null, typed: string): ChatSkill | undefined {
  const name = typed.toLowerCase();
  return name ? skills?.find((skill) => skill.name === name) : undefined;
}
