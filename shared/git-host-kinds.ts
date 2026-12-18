import { z } from "zod";
import { parseGitRemoteUrl } from "./git-remote-identity";

/**
 * Host rules: what r5d knows of a git host it has no provider for, as data and not code. A host's kind gives the
 * shape of its issue and review URLs, their labels (`!12` for a GitLab merge request, `#12` elsewhere), what it
 * calls a review, its link templates (a branch, a commit, a comparison, a new review) and one line of agent context.
 * github.com, gitlab.com and bitbucket.org have theirs built in, so an account that reaches github.com by SSH still
 * gets `#42` on a link; an administrator sets other hosts' kinds for the installation (Admin settings → Git hosts),
 * a person for themselves (Settings → Git). Without a kind, a link is labelled by its host and path (`urlHostPath`).
 *
 * Everything here is plain functions of a URL and a kind, the same in the web app, the server and the CLI.
 */

export const GIT_HOST_KINDS = ["github", "gitlab", "gitea", "bitbucket-server", "bitbucket-cloud", "other"] as const;
export type GitHostKind = (typeof GIT_HOST_KINDS)[number];
export const gitHostKindSchema = z.enum(GIT_HOST_KINDS);
/** The kinds an administrator or a person chooses from. Bitbucket Cloud is bitbucket.org alone, built in. */
export const CHOOSABLE_GIT_HOST_KINDS = ["gitlab", "gitea", "github", "bitbucket-server", "other"] as const satisfies readonly GitHostKind[];

/** Where a host's kind comes from, most binding first: built in, the installation's (Admin settings), the account's
 * own (Settings → Git). A host has the first of them; the account's applies only to hosts the others leave out. */
export const GIT_HOST_KIND_SOURCES = ["built-in", "installation", "account"] as const;
export type GitHostKindSource = (typeof GIT_HOST_KIND_SOURCES)[number];

export const gitHostKindRuleSchema = z.object({ host: z.string(), kind: gitHostKindSchema });
export type GitHostKindRule = z.infer<typeof gitHostKindRuleSchema>;
/** A host's kind as an account sees it: the rule and where it comes from. */
export const effectiveGitHostKindSchema = gitHostKindRuleSchema.extend({ source: z.enum(GIT_HOST_KIND_SOURCES) });
export type EffectiveGitHostKind = z.infer<typeof effectiveGitHostKindSchema>;

export const BUILT_IN_GIT_HOST_KINDS: readonly GitHostKindRule[] = Object.freeze([
  { host: "github.com", kind: "github" },
  { host: "gitlab.com", kind: "gitlab" },
  { host: "bitbucket.org", kind: "bitbucket-cloud" },
]);

/** At most this many host kinds per installation, and per account. */
export const MAX_GIT_HOST_KINDS = 200;

const HOST_NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A host name as rules name it (`git.example.com`): lowercased, without a scheme, port, user or path; null for
 * anything that isn't a dotted host name. */
export function gitHostRuleName(value: string): string | null {
  const host = value.trim().toLowerCase().replace(/\.$/, "");
  return host.length <= 253 && HOST_NAME.test(host) ? host : null;
}

/** A host's kind, or null for a host without one. */
export type HostKindLookup = (host: string) => GitHostKind | null;

/** The lookup of a list of rules: the built-in hosts first, then the rules in their order (the server sends the
 * installation's before the account's), the first rule of a host winning. */
export function hostKindLookup(rules: readonly GitHostKindRule[] = []): HostKindLookup {
  const kinds = new Map<string, GitHostKind>();
  for (const rule of [...BUILT_IN_GIT_HOST_KINDS, ...rules]) {
    const host = gitHostRuleName(rule.host);
    if (host && !kinds.has(host)) kinds.set(host, rule.kind);
  }
  return (host) => kinds.get(host.toLowerCase()) ?? null;
}

/** The lookup with the built-in hosts alone, where no rules are at hand. */
export const BUILT_IN_HOST_KIND_LOOKUP: HostKindLookup = hostKindLookup();

/** An issue or a review a URL names, as its host's kind reads it. */
export type HostItem = {
  type: "issue" | "review";
  /** The URL's host, lowercased. */
  host: string;
  hostKind: GitHostKind;
  /** The repository's path as its remote names it (`group/sub/repo`; Bitbucket Server's `KEY/repo`). */
  repository: string;
  number: number;
  /** Where there is room: `acme/api#42`, `group/repo!12`. */
  label: string;
  /** In compact rows: `#42`, `!12`. */
  shortLabel: string;
  /** What it is called: "issue", "pull request", "merge request". */
  noun: string;
  /** The repository as a remote URL a launch link could name (`https://host/path`), for matching a project's remote
   * by its identity; null where the web path isn't the remote's (Bitbucket Server). */
  repositoryUrl: string | null;
};
/** Reads one URL; null when it isn't an issue or review it knows. */
export type HostItemDescriber = (url: URL) => HostItem | null;

type ItemRef = { type: "issue" | "review"; repository: string; number: number };
type KindRule = {
  /** How choosers name it. */
  title: string;
  /** What it calls a review. */
  reviewNoun: string;
  /** The mark before a review's and an issue's number. */
  reviewMark: string;
  issueMark: string;
  /** An issue or review path (the URL's path segments) as its repository and number. */
  itemOf?: (segments: string[]) => ItemRef | null;
  /** The web path of a repository whose remote path is `path` (Bitbucket Server's `KEY/repo` is
   * `projects/KEY/repos/repo`); the same path elsewhere. */
  webPath?: (path: string) => string | null;
  /** Its links below the repository's web address (`base`). */
  links?: {
    branch: (base: string, branch: string) => string;
    commit: (base: string, sha: string) => string;
    compare: (base: string, from: string, to: string) => string;
    newReview: (base: string, branch: string, target: string) => string;
  };
  /** Whether a remote's web address is its repository's (false for Bitbucket Server, whose remote path isn't). */
  repositoryUrl: boolean;
  /** Its part of a line of agent context: how its labels look, and its CLI (agent-context.ts on the server). */
  agentLine: string | null;
};

const NUMBER = /^[1-9][0-9]{0,9}$/;
const SEGMENT = /^[A-Za-z0-9_.-]+$/;
const segmentsOk = (segments: readonly string[]) => segments.length > 0 && segments.every((segment) => SEGMENT.test(segment) && segment !== "." && segment !== "..");
/** A branch name in a URL's path: each segment encoded, the slashes kept. */
const pathOf = (name: string) => name.split("/").map(encodeURIComponent).join("/");
const query = (value: string) => encodeURIComponent(value);

/** `owner/repo/<kind>/<n>[/…]`, on GitHub, Gitea and Forgejo, and Bitbucket Cloud. */
function ownerRepoItem(issue: string, review: string) {
  return (segments: string[]): ItemRef | null => {
    const [owner, repo, kind, number] = segments;
    if (!owner || !repo || !number || !segmentsOk([owner, repo]) || !NUMBER.test(number)) return null;
    const type = kind === issue ? "issue" : kind === review ? "review" : null;
    return type ? { type, repository: `${owner}/${repo}`, number: Number(number) } : null;
  };
}

const RULES: Readonly<Record<GitHostKind, KindRule>> = {
  github: {
    title: "GitHub Enterprise Server",
    reviewNoun: "pull request",
    reviewMark: "#",
    issueMark: "#",
    itemOf: ownerRepoItem("issues", "pull"),
    links: {
      branch: (base, branch) => `${base}/tree/${pathOf(branch)}`,
      commit: (base, sha) => `${base}/commit/${sha}`,
      compare: (base, from, to) => `${base}/compare/${pathOf(from)}...${pathOf(to)}`,
      newReview: (base, branch, target) => `${base}/compare/${pathOf(target)}...${pathOf(branch)}?expand=1`,
    },
    repositoryUrl: true,
    agentLine: "pull requests are labelled #12 and issues #12; `gh` opens and reads pull requests where it is installed and signed in for this host",
  },
  gitlab: {
    title: "GitLab",
    reviewNoun: "merge request",
    reviewMark: "!",
    issueMark: "#",
    // group/sub/repo/-/merge_requests/12, …/-/issues/12, …/-/work_items/12
    itemOf: (segments) => {
      const dash = segments.indexOf("-");
      const repository = segments.slice(0, dash);
      const [kind, number] = segments.slice(dash + 1);
      if (dash < 2 || !segmentsOk(repository) || !number || !NUMBER.test(number)) return null;
      const type = kind === "merge_requests" ? "review" : kind === "issues" || kind === "work_items" ? "issue" : null;
      return type ? { type, repository: repository.join("/"), number: Number(number) } : null;
    },
    links: {
      branch: (base, branch) => `${base}/-/tree/${pathOf(branch)}`,
      commit: (base, sha) => `${base}/-/commit/${sha}`,
      compare: (base, from, to) => `${base}/-/compare/${pathOf(from)}...${pathOf(to)}`,
      newReview: (base, branch, target) =>
        `${base}/-/merge_requests/new?merge_request%5Bsource_branch%5D=${query(branch)}&merge_request%5Btarget_branch%5D=${query(target)}`,
    },
    repositoryUrl: true,
    agentLine: "merge requests are labelled !12 and issues #12; `glab` opens and reads merge requests where it is installed and signed in for this host",
  },
  gitea: {
    title: "Gitea or Forgejo",
    reviewNoun: "pull request",
    reviewMark: "#",
    issueMark: "#",
    itemOf: ownerRepoItem("issues", "pulls"),
    links: {
      branch: (base, branch) => `${base}/src/branch/${pathOf(branch)}`,
      commit: (base, sha) => `${base}/commit/${sha}`,
      compare: (base, from, to) => `${base}/compare/${pathOf(from)}...${pathOf(to)}`,
      newReview: (base, branch, target) => `${base}/compare/${pathOf(target)}...${pathOf(branch)}`,
    },
    repositoryUrl: true,
    agentLine: "pull requests are labelled #12 and issues #12; `tea` opens and reads pull requests where it is installed and signed in for this host",
  },
  "bitbucket-server": {
    title: "Bitbucket Server or Data Center",
    reviewNoun: "pull request",
    reviewMark: "#",
    issueMark: "#",
    // [context/]projects/KEY/repos/repo/pull-requests/12, [context/]users/name/repos/repo/pull-requests/12
    itemOf: (segments) => {
      const at = segments.findIndex((segment, index) => (segment === "projects" || segment === "users") && segments[index + 2] === "repos");
      if (at < 0) return null;
      const [scope, owner, , repo, kind, number] = segments.slice(at);
      if (!owner || !repo || kind !== "pull-requests" || !number || !segmentsOk([owner, repo]) || !NUMBER.test(number)) return null;
      return { type: "review", repository: `${scope === "users" ? "~" : ""}${owner}/${repo}`, number: Number(number) };
    },
    webPath: (path) => {
      const [owner, repo, ...rest] = path.split("/");
      if (!owner || !repo || rest.length) return null;
      return owner.startsWith("~") ? `users/${owner.slice(1)}/repos/${repo}` : `projects/${owner}/repos/${repo}`;
    },
    links: {
      branch: (base, branch) => `${base}/browse?at=${query(`refs/heads/${branch}`)}`,
      commit: (base, sha) => `${base}/commits/${sha}`,
      compare: (base, from, to) => `${base}/compare/commits?sourceBranch=${query(`refs/heads/${to}`)}&targetBranch=${query(`refs/heads/${from}`)}`,
      newReview: (base, branch, target) => `${base}/pull-requests?create&sourceBranch=${query(`refs/heads/${branch}`)}&targetBranch=${query(`refs/heads/${target}`)}`,
    },
    repositoryUrl: false,
    agentLine: "pull requests are labelled #12",
  },
  "bitbucket-cloud": {
    title: "Bitbucket Cloud",
    reviewNoun: "pull request",
    reviewMark: "#",
    issueMark: "#",
    itemOf: ownerRepoItem("issues", "pull-requests"),
    links: {
      branch: (base, branch) => `${base}/src/${pathOf(branch)}`,
      commit: (base, sha) => `${base}/commits/${sha}`,
      compare: (base, from, to) => `${base}/branches/compare/${pathOf(to)}%0D${pathOf(from)}`,
      newReview: (base, branch, target) => `${base}/pull-requests/new?source=${query(branch)}&dest=${query(target)}`,
    },
    repositoryUrl: true,
    agentLine: "pull requests are labelled #12 and issues #12",
  },
  other: {
    title: "Other",
    reviewNoun: "review",
    reviewMark: "#",
    issueMark: "#",
    repositoryUrl: false,
    agentLine: null,
  },
};

/** How choosers and messages name a kind: "GitLab", "Gitea or Forgejo", "GitHub Enterprise Server". */
export function gitHostKindTitle(kind: GitHostKind, host?: string): string {
  if (kind === "github" && host === "github.com") return "GitHub";
  return RULES[kind].title;
}

/** What a host of the kind calls a review; "review" without a kind. */
export function gitHostReviewNoun(kind: GitHostKind | null): string {
  return kind ? RULES[kind].reviewNoun : "review";
}

/** How a kind labels its links, in words: "merge requests !12, issues #12"; for Other, by host and path. */
export function gitHostKindSummary(kind: GitHostKind): string {
  const rule = RULES[kind];
  if (!rule.itemOf) return "links labelled by host and path";
  return kind === "bitbucket-server" ? `${rule.reviewNoun}s ${rule.reviewMark}12` : `${rule.reviewNoun}s ${rule.reviewMark}12, issues ${rule.issueMark}12`;
}

/** The kind's part of a line of agent context (how its reviews and issues are labelled, and its CLI), or null. */
export function gitHostKindAgentLine(kind: GitHostKind | null): string | null {
  return kind ? RULES[kind].agentLine : null;
}

function itemOfUrl(url: URL, host: string, kind: GitHostKind): HostItem | null {
  const rule = RULES[kind];
  if (!rule.itemOf || (url.protocol !== "https:" && url.protocol !== "http:")) return null;
  let segments: string[];
  try {
    segments = url.pathname.split("/").filter(Boolean).map(decodeURIComponent);
  } catch {
    return null;
  }
  const ref = rule.itemOf(segments);
  if (!ref) return null;
  const mark = ref.type === "review" ? rule.reviewMark : rule.issueMark;
  return {
    type: ref.type,
    host,
    hostKind: kind,
    repository: ref.repository,
    number: ref.number,
    label: `${ref.repository}${mark}${ref.number}`,
    shortLabel: `${mark}${ref.number}`,
    noun: ref.type === "review" ? rule.reviewNoun : "issue",
    repositoryUrl: rule.repositoryUrl && !url.port ? `https://${host}/${ref.repository}` : null,
  };
}

/** A kind's Items on one host only: a provider's own (GitHub's on github.com). */
export function gitHostKindItems(kind: GitHostKind, host: string): HostItemDescriber {
  return (url) => (url.hostname.toLowerCase() === host ? itemOfUrl(url, host, kind) : null);
}

/**
 * The issue or review a URL names: the providers' Items first (`providers`), then the kind its host has by
 * `kindOf`; null for any other URL, which is then labelled by its host and path.
 */
export function describeHostItem(value: string, kindOf: HostKindLookup, providers: readonly HostItemDescriber[] = []): HostItem | null {
  let url: URL;
  try {
    url = new URL(value.trim());
  } catch {
    return null;
  }
  if ((url.protocol !== "https:" && url.protocol !== "http:") || url.username || url.password) return null;
  for (const describe of providers) {
    const item = describe(url);
    if (item) return item;
  }
  const host = url.hostname.toLowerCase();
  const kind = kindOf(host);
  return kind ? itemOfUrl(url, host, kind) : null;
}

/** The links of the repository a remote URL names (https or SSH), from its host's kind (`kindOf`); null for a
 * host without a kind, or a URL that isn't a remote. */
export function remoteUrlLinks(url: string, kindOf: HostKindLookup): GitHostLinks | null {
  let remote: { host: string; path: string; port: number | null; scheme: string };
  try {
    remote = parseGitRemoteUrl(url);
  } catch {
    return null;
  }
  // A web address with a port isn't the host's own web address.
  if ((remote.scheme === "https" || remote.scheme === "http") && remote.port) return null;
  return gitHostLinks({ host: remote.host, path: remote.path }, kindOf(remote.host));
}

/** A repository's links on its host (7.3's Links). */
export type GitHostLinks = {
  repository: string;
  branch: (name: string) => string;
  commit: (sha: string) => string;
  compare: (from: string, to: string) => string;
  newReview: (branch: string, target: string) => string;
};

/** The links of a repository at `path` on `host` (both as its remote names them), from the host's kind; null for a
 * kind without links (Other) or a path its kind can't place. */
export function gitHostLinks(remote: { host: string; path: string }, kind: GitHostKind | null): GitHostLinks | null {
  const rule = kind ? RULES[kind] : null;
  if (!rule?.links) return null;
  const webPath = rule.webPath ? rule.webPath(remote.path) : remote.path;
  if (!webPath) return null;
  const base = `https://${remote.host}/${webPath}`;
  const { links } = rule;
  return {
    repository: base,
    branch: (name) => links.branch(base, name),
    commit: (sha) => links.commit(base, sha),
    compare: (from, to) => links.compare(base, from, to),
    newReview: (branch, target) => links.newReview(base, branch, target),
  };
}
