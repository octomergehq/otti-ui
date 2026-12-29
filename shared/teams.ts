/**
 * Teams (https://docs.octomerge.dev/platform/teams): names and paths shared by the server, the web
 * app and the agent's context.
 *
 * A team page groups shared sessions by repository and branch:
 * - a repository is a project's identifying remote, by its normalized
 *   identity (`github.com/acme/api`), so members' projects for the same
 *   repository meet on one page; a project without a remote is
 *   `~<owner's handle>/<project>` (an identity always starts with a host, never `~`);
 * - a branch's permanent page is `/t/<team>/<repository>/tree/<branch>`.
 */

import { parseHandle } from "./handles";

export type TeamRole = "admin" | "member";
/** What a share covers: one session, every session of a branch incarnation,
 * or every session of a project. Each includes the subagents of what it covers. */
export type ShareScope = "session" | "branch" | "project";
export const SHARE_SCOPES: readonly ShareScope[] = ["session", "branch", "project"];

/** One URL path segment: `/t/<slug>`. */
export const TEAM_SLUG_PATTERN = /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/;
export const TEAM_SLUG_HINT = "Lowercase letters, digits and hyphens, up to 40 characters, starting and ending with a letter or digit.";
export const TEAM_NAME_MAX_LENGTH = 100;

export function isValidTeamSlug(value: string): boolean {
  return TEAM_SLUG_PATTERN.test(value);
}

/** A slug suggested from a team's name: `Acme Platform` → `acme-platform`. */
export function suggestTeamSlug(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 40)
    .replace(/-+$/g, "");
}

/** An invitee as typed: an account's handle (an optional leading `@`),
 * or an email address, lowercased: of someone without an account, or the
 * address an account signs in with (the invitation then names that account). */
export function parseTeamInvitee(value: string): { handle: string } | { email: string } | null {
  const trimmed = value.trim();
  if (trimmed.includes("@") && !trimmed.startsWith("@")) {
    const email = trimmed.toLowerCase();
    return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) && email.length <= 320 ? { email } : null;
  }
  const handle = parseHandle(trimmed);
  return handle ? { handle } : null;
}

/** Emails that tell someone a chat was shared with them, limited so that sharing can't be used to send unwanted email:
 * one account's shares send at most `perSenderPerDay` in 24 hours, one person gets at most `perRecipientPerDay` in 24
 * hours from everyone together, and the same chat emails the same person at most once in 24 hours, however often it is
 * shared with them again. Over a limit the chat is still shared, without the email. */
export const SHARE_EMAIL_LIMITS = { perSenderPerDay: 20, perRecipientPerDay: 10 } as const;

/** The most members one request shares a chat with; with more of a team, share it with the team. */
export const MEMBER_SHARES_MAX = 100;

/** Team invitation emails, limited so that invitations can't be used to send unwanted email: one account's
 * invitations and resends send at most `perAccountPerDay` in 24 hours, one address gets at most `perAddressPerDay` in
 * 24 hours across all teams, and so an invitation's email is sent again (Resend) only `resendIntervalMs` after its
 * last one that may have reached them. Over a limit an invitation is still made, without its email. */
export const TEAM_INVITATION_EMAIL_LIMITS = { perAccountPerDay: 20, perAddressPerDay: 1, resendIntervalMs: 24 * 60 * 60_000 } as const;

/** How long a wait is, rounded up, for "Resend in …" and the limits' refusals: "9 minutes", "23 hours"; `short`:
 * "9 min", "23 h". */
export function teamInvitationWait(ms: number, short = false): string {
  const minutes = Math.max(1, Math.ceil(ms / 60_000));
  if (minutes < 60) return short ? `${minutes} min` : `${minutes} minute${minutes === 1 ? "" : "s"}`;
  const hours = Math.ceil(minutes / 60);
  return short ? `${hours} h` : `${hours} hour${hours === 1 ? "" : "s"}`;
}

/** The key a team page groups a project's sessions under; an account workspace conversation (no project: `projectSlug`
 * null) is grouped under its owner's workspace (`teamWorkspaceKey`). */
export function teamRepositoryKey(remoteIdentity: string | null | undefined, ownerHandle: string, projectSlug: string | null): string {
  if (projectSlug === null) return teamWorkspaceKey(ownerHandle);
  return remoteIdentity || `~${ownerHandle.toLowerCase()}/${projectSlug}`;
}

/** The key a team page groups an account workspace conversation under: its owner's workspace, `~<handle>`. A
 * project's key always holds a slash (an identity has a host and a path, a project without a remote is
 * `~<owner>/<project>`), so none is a workspace's. */
export function teamWorkspaceKey(ownerHandle: string): string {
  return `~${ownerHandle.toLowerCase()}`;
}

/** Whether a repository key is an owner's account workspace (`teamWorkspaceKey`), which has no branches, code or Git. */
export function isTeamWorkspaceKey(key: string): boolean {
  return key.startsWith("~") && !key.includes("/");
}

/** A member's choice of a team's projects in their sidebar: the longest
 * repository key it takes, and how many projects of one team a member hides at most (`setTeamSidebar`). */
export const TEAM_SIDEBAR_KEY_MAX_LENGTH = 512;
export const TEAM_SIDEBAR_HIDDEN_MAX = 1000;

/** The sidebar's group of a team project (a repository the reader has no live project for):
 * `repo:<repository key>`, which no project ID or `workspace` can be. */
export const TEAM_PROJECT_GROUP_PREFIX = "repo:";
export const teamProjectGroupKey = (repositoryKey: string) => `${TEAM_PROJECT_GROUP_PREFIX}${repositoryKey}`;
/** The repository key of a team project's group key; null for any other group. */
export const teamProjectOfGroup = (groupKey: string): string | null =>
  groupKey.startsWith(TEAM_PROJECT_GROUP_PREFIX) && groupKey.length > TEAM_PROJECT_GROUP_PREFIX.length ? groupKey.slice(TEAM_PROJECT_GROUP_PREFIX.length) : null;

/** The handle of a team's own account, which no person's can be: theirs have no dot. It stands in the address of a
 * project without a remote, never on a page. */
const TEAM_ACCOUNT_ENDING = ".team";
export const teamAccountHandle = (slug: string) => `${slug}${TEAM_ACCOUNT_ENDING}`;

/** How a repository key reads: the identity, `owner / project` for a project without a remote (the project alone for
 * one of a team's own), or `owner's chats` for an owner's account workspace. */
export function teamRepositoryLabel(key: string): string {
  if (!key.startsWith("~")) return key;
  // A member's chats without a project.
  if (isTeamWorkspaceKey(key)) return `${key.slice(1)}'s chats`;
  const [owner = "", ...project] = key.slice(1).split("/");
  return owner.endsWith(TEAM_ACCOUNT_ENDING) ? project.join("/") : `${owner} / ${project.join("/")}`;
}

/** A remote URL of a team project's repository, what the user's projects and git providers are searched with when the
 * user adds it as a project of theirs (the team project's `+`): the HTTPS clone URL of its identity, which a provider
 * with repositories (GitHub) reads as its repository, and whose transport the dialog then preselects for a remote
 * (`resolveLaunchRemote`). An identity with a port keeps the SSH form: a port other than the default is mostly SSH's
 * (a Gitea or GitLab answering SSH on 2222), and the HTTPS remote made of it then has none. Null for a project
 * without a remote (`~owner/project`). */
export function teamRepositoryRemoteUrl(key: string): string | null {
  const slash = key.indexOf("/");
  if (key.startsWith("~") || slash <= 0 || slash === key.length - 1) return null;
  const host = key.slice(0, slash), path = key.slice(slash + 1);
  return host.includes(":") ? `ssh://git@${host}/${path}.git` : `https://${host}/${path}.git`;
}

/** The repository's web page, for remotes on hosts whose page URL is known. */
export function teamRepositoryWebUrl(key: string): string | null {
  return key.startsWith("github.com/") || key.startsWith("gitlab.com/") ? `https://${key}` : null;
}

/** A repository's names, shortest first: its last segment (`api`), its owner and name (`acme/api`), the whole label
 * (`github.com/acme/api`; `priya / notes` for a project without a remote). An owner's workspace (`~priya`) is named
 * `workspace`, `priya/workspace` and its label, `priya's chats`. */
export function teamRepositoryNames(key: string): string[] {
  const label = teamRepositoryLabel(key);
  if (isTeamWorkspaceKey(key)) return [...new Set(["workspace", `${key.slice(1)}/workspace`, label])];
  const parts = (key.startsWith("~") ? key.slice(1).replace(`${TEAM_ACCOUNT_ENDING}/`, "/") : key).split("/").map((part) => part.trim()).filter(Boolean);
  const names = [parts.at(-1) ?? label, parts.length > 1 ? parts.slice(-2).join("/") : label, label];
  return [...new Set(names)];
}

/** A team project's name, as short as it can be among the others it stands beside (`taken`, in lower case): the name
 * of its teammates' project (`name`, which keeps the case the repository key loses), else its repository's name (`api`),
 * else its owner and name (`acme/api`), else the whole key. A member's account workspace (`~alice`) is its label,
 * "alice's chats", as the team pages name it: handles are unique, and `workspace` alone would say whose it isn't. */
export function teamProjectName(key: string, taken?: ReadonlySet<string>, name?: string | null): string {
  if (isTeamWorkspaceKey(key)) return teamRepositoryLabel(key);
  const names = [...new Set([...(name?.trim() ? [name.trim()] : []), ...teamRepositoryNames(key)])];
  return names.find((candidate) => !taken?.has(candidate.toLowerCase())) ?? names.at(-1)!;
}

/** The names of the team projects in the sidebar's list, by their repository keys: beside the reader's own projects
 * (`own`, their names), and in the list's order, each as short as those before it leave it. */
export function teamProjectNames(own: readonly string[], projects: ReadonlyArray<{ repositoryKey: string; name: string | null }>): Map<string, string> {
  const taken = new Set(own.map((name) => name.toLowerCase()));
  return new Map(
    projects.map(({ repositoryKey, name }) => {
      const shown = teamProjectName(repositoryKey, taken, name);
      taken.add(shown.toLowerCase());
      return [repositoryKey, shown];
    }),
  );
}

/** What `project:` in a list's filter (chat-filter.ts) finds the chats of a team project by: the name the list has for it
 * (`shown`, by default its repository's), and its longer ones, which stay its own whatever stands beside it and whichever
 * was active last (`acme/api`, `github.com/acme/api`). A member's chats without a project have names in the list too, and
 * are without one all the same: null. */
export function teamProjectFilterNames(key: string, shown?: string): Array<string | null> {
  const [short, ...longer] = teamRepositoryNames(key);
  return [...(isTeamWorkspaceKey(key) ? [null] : []), shown ?? short!, ...longer];
}

const encodeSegments = (value: string) => value.split("/").map(encodeURIComponent).join("/");

export function teamPath(teamSlug: string): string {
  return `/t/${encodeURIComponent(teamSlug)}`;
}

export function teamMembersPath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/members`;
}

/** The team page's Workers: the team's own workers, projects, secrets and Git access. */
export function teamWorkersPath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/workers`;
}

/** Adding a project of the team's own. */
export function teamNewProjectPath(teamSlug: string): string {
  return `${teamWorkersPath(teamSlug)}/new-project`;
}

/** The team page's Archive: branches archived for the team, and those their owners archived. */
export function teamArchivePath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/archive`;
}

/** The team's integrations: API keys, webhooks and their delivery log. Admins only. */
export function teamIntegrationsPath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/integrations`;
}

/** The team's Billing tab: its Team plan, where billing is on. */
export function teamBillingPath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/billing`;
}

/** A shared session as a team member reads it. */
export function teamSessionPath(teamSlug: string, sessionId: string): string {
  return `${teamPath(teamSlug)}/s/${encodeURIComponent(sessionId)}`;
}

/** The team page's Files tab: every file the team can open, from the conversations shared with it and those shared on
 * their own. */
export function teamFilesPath(teamSlug: string): string {
  return `${teamPath(teamSlug)}/files`;
}

/**
 * A conversation's file as a team member opens it, on a page of its own: the newest version shared with the team, of
 * the conversation the team reads or of the file shared on its own. `path` is the file
 * as the conversation names it, `$OTTI_SESSION_ID` resolved.
 */
export function teamFilePagePath(teamSlug: string, sessionId: string, path: string): string {
  return `${teamSessionPath(teamSlug, sessionId)}/file?${new URLSearchParams({ path: path.replaceAll("$OTTI_SESSION_ID", sessionId) })}`;
}

/** A branch's permanent team page. Readable: slashes in the repository key
 * and the branch name stay slashes. */
export function teamBranchPath(teamSlug: string, repositoryKey: string, branchName: string): string {
  return `${teamPath(teamSlug)}/${encodeSegments(repositoryKey)}/tree/${encodeSegments(branchName)}`;
}

/**
 * The (repository key, branch) readings of a branch page's path after
 * `/t/<team>/`, at each `tree` segment, the first one first. A repository key
 * may itself contain a `tree` segment, so the server picks the reading whose
 * repository the team has.
 */
export function teamBranchPathReadings(path: string): Array<{ repositoryKey: string; branchName: string }> {
  const parts = path.split("/").filter((part) => part.length > 0);
  const readings: Array<{ repositoryKey: string; branchName: string }> = [];
  for (let index = 1; index < parts.length - 1; index++) {
    if (parts[index] === "tree") readings.push({ repositoryKey: parts.slice(0, index).join("/"), branchName: parts.slice(index + 1).join("/") });
  }
  return readings;
}
