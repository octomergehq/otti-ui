/**
 * The identity of a project's identifying git remote.
 *
 * A project is identified across users by one git remote. Spellings of the
 * same remote must compare equal, so the identity is the URL normalized:
 *
 * - the scheme, user info and default ports are ignored;
 * - the host is lowercased;
 * - a trailing `.git` and trailing slashes are dropped;
 * - the path is lowercased for hosts known to ignore case (github.com,
 *   gitlab.com and whatever the deployment adds to the list).
 *
 * `https://github.com/Acme/API.git`, `git@github.com:acme/api.git` and
 * `ssh://git@github.com/acme/api` all become `github.com/acme/api`. A
 * non-default port stays part of the identity (`git.example.com:2222/acme/api`).
 */
export type GitRemote = {
  scheme: "https" | "http" | "ssh" | "git" | "scp";
  host: string;
  /** Null for the scheme's default port and for scp-like URLs. */
  port: number | null;
  /** Without leading or trailing slashes and without a trailing `.git`. */
  path: string;
};

export const DEFAULT_CASE_INSENSITIVE_GIT_HOSTS: readonly string[] = ["github.com", "gitlab.com"];
const DEFAULT_PORTS: Record<GitRemote["scheme"], number | null> = { https: 443, http: 80, ssh: 22, git: 9418, scp: null };
const HOST = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

export class InvalidGitRemoteError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "InvalidGitRemoteError";
  }
}

function normalizePath(raw: string): string {
  let path = raw.replace(/\\/g, "/").replace(/\/{2,}/g, "/").replace(/^\/+|\/+$/g, "");
  if (/\.git$/i.test(path)) path = path.slice(0, -4).replace(/\/+$/g, "");
  if (!path || path.split("/").some((segment) => !segment || segment === "." || segment === "..")) throw new InvalidGitRemoteError("A git remote URL needs a repository path");
  return path;
}

/** Parses an https, http, ssh, git or scp-like (`user@host:path`) remote URL. */
export function parseGitRemoteUrl(url: string): GitRemote {
  const value = url.trim();
  if (!value || value.length > 2048 || /[\s\0]/.test(value)) throw new InvalidGitRemoteError("Invalid git remote URL");
  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(value)?.[1]?.toLowerCase();
  if (scheme) {
    if (scheme !== "https" && scheme !== "http" && scheme !== "ssh" && scheme !== "git")
      throw new InvalidGitRemoteError(`Unsupported git remote scheme ${scheme}://`);
    let parsed: URL;
    try {
      parsed = new URL(value);
    } catch {
      throw new InvalidGitRemoteError("Invalid git remote URL");
    }
    if (parsed.search || parsed.hash) throw new InvalidGitRemoteError("A git remote URL has no query or fragment");
    const host = parsed.hostname.toLowerCase();
    if (!HOST.test(host)) throw new InvalidGitRemoteError("Invalid git remote host");
    const port = parsed.port ? Number(parsed.port) : null;
    return { scheme, host, port: port === DEFAULT_PORTS[scheme] ? null : port, path: normalizePath(decodeURIComponent(parsed.pathname)) };
  }
  // scp-like: [user@]host:path, where the path never starts with a slash-slash.
  const scp = /^(?:[^@/:]+@)?([^@/:]+):(?!\/\/)(.+)$/.exec(value);
  if (!scp) throw new InvalidGitRemoteError("Unsupported git remote URL; use https://, ssh:// or user@host:path");
  const host = scp[1]!.toLowerCase();
  if (!HOST.test(host)) throw new InvalidGitRemoteError("Invalid git remote host");
  return { scheme: "scp", host, port: null, path: normalizePath(scp[2]!) };
}

/** The normalized identity of a remote URL: `host[:port]/path`. */
export function gitRemoteIdentity(url: string, options: { caseInsensitiveHosts?: readonly string[] } = {}): string {
  const remote = parseGitRemoteUrl(url);
  const hosts = (options.caseInsensitiveHosts ?? DEFAULT_CASE_INSENSITIVE_GIT_HOSTS).map((host) => host.toLowerCase());
  const path = hosts.includes(remote.host) ? remote.path.toLowerCase() : remote.path;
  return `${remote.host}${remote.port ? `:${remote.port}` : ""}/${path}`;
}

/** The `owner/name` of a github.com remote, in the spelling the URL uses, or null for any other remote. */
export function githubRepositoryOf(url: string): { owner: string; name: string } | null {
  let remote: GitRemote;
  try {
    remote = parseGitRemoteUrl(url);
  } catch {
    return null;
  }
  if (remote.host !== "github.com" || remote.port) return null;
  const segments = remote.path.split("/");
  if (segments.length !== 2 || !segments.every((segment) => /^[A-Za-z0-9_.-]+$/.test(segment))) return null;
  return { owner: segments[0]!, name: segments[1]! };
}

/** The https clone URL of a github.com remote (`https://github.com/owner/name.git`), or null for any other remote. */
export function githubCloneUrlOf(url: string): string | null {
  const repository = githubRepositoryOf(url);
  return repository ? `https://github.com/${repository.owner}/${repository.name}.git` : null;
}

/** An SSH remote: `user@host:path` or `ssh://user@host[:port]/path`. */
export type SshRemote = {
  /** The SSH user of the URL (usually `git`), or null when the URL names none. */
  user: string | null;
  host: string;
  /** The SSH port: 22 unless the URL names another. */
  port: number;
  /** The repository path without leading or trailing slashes and without `.git`. */
  path: string;
};

const SSH_USER = /^[A-Za-z0-9._-]{1,64}$/;

/** The parts of an SSH remote URL, or null for any other URL (https, git://, a
 * local path) and for one git or ssh could misread: a user or path that
 * starts with `-`, quotes, or characters outside a conservative set. */
export function sshRemoteOf(url: string): SshRemote | null {
  let remote: GitRemote;
  try {
    remote = parseGitRemoteUrl(url);
  } catch {
    return null;
  }
  if (remote.scheme !== "ssh" && remote.scheme !== "scp") return null;
  const value = url.trim();
  let user: string | null = null;
  if (remote.scheme === "ssh") {
    const parsed = new URL(value);
    if (parsed.password) return null;
    user = parsed.username ? decodeURIComponent(parsed.username) : null;
  } else {
    const at = value.indexOf("@"), colon = value.indexOf(":");
    user = at >= 0 && at < colon ? value.slice(0, at) : null;
  }
  if (user !== null && !SSH_USER.test(user)) return null;
  if (!/^[A-Za-z0-9._~/+-]+$/.test(remote.path) || remote.path.split("/").some((segment) => segment.startsWith("-"))) return null;
  return { user, host: remote.host, port: remote.port ?? 22, path: remote.path };
}

/** An HTTPS remote: `https://host[:port]/path`, reached with a username and an access token kept apart from the
 * URL. */
export type HttpsRemote = {
  host: string;
  /** The HTTPS port: 443 unless the URL names another. */
  port: number;
  /** The repository path without leading or trailing slashes and without `.git`. */
  path: string;
  /** `https://host[:port]`: where the remote's credential is sent, and nowhere else. */
  origin: string;
};

/** The parts of an HTTPS remote URL, or null for any other URL (SSH, plain http, git://) and for one that carries a
 * user or password (the credential is entered apart from the URL), a query or a fragment, or a path outside the
 * conservative set SSH remotes take. */
export function httpsRemoteOf(url: string): HttpsRemote | null {
  let remote: GitRemote;
  try {
    remote = parseGitRemoteUrl(url);
  } catch {
    return null;
  }
  if (remote.scheme !== "https") return null;
  const parsed = new URL(url.trim());
  if (parsed.username || parsed.password) return null;
  if (!/^[A-Za-z0-9._~/+-]+$/.test(remote.path) || remote.path.split("/").some((segment) => segment.startsWith("-"))) return null;
  const port = remote.port ?? 443;
  return { host: remote.host, port, path: remote.path, origin: `https://${remote.host}${port === 443 ? "" : `:${port}`}` };
}

/** Where a remote of either transport lives: its host and port, and the repository's path there. */
export type RemoteLocation = { transport: "ssh" | "https"; host: string; port: number; path: string };

/** The location of an SSH or HTTPS remote URL, or null for any other. Host rules (shared/git-host-kinds.ts) label
 * and link a remote by its host and path, whichever transport reaches it. */
export function remoteLocationOf(url: string): RemoteLocation | null {
  const ssh = sshRemoteOf(url);
  if (ssh) return { transport: "ssh", host: ssh.host, port: ssh.port, path: ssh.path };
  const https = httpsRemoteOf(url);
  return https ? { transport: "https", host: https.host, port: https.port, path: https.path } : null;
}

/**
 * A repository's remote URL over `transport`, made of any git remote URL of it: an SSH URL with its user as it is,
 * else `git@host:path.git` (`ssh://git@host:port/path.git` for an ssh:// URL with a port); over HTTPS the clone URL
 * `https://host[:port]/path.git`, with `.git` always, since a host that redirects a URL without it (GitLab) refuses
 * the import. A port goes only to its own scheme: another scheme's port isn't this transport's. Throws
 * InvalidGitRemoteError for a URL that is no git remote's.
 */
export function remoteUrlOver(url: string, transport: "ssh" | "https"): string {
  const remote = parseGitRemoteUrl(url);
  if (transport === "https") return `https://${remote.host}${remote.scheme === "https" && remote.port ? `:${remote.port}` : ""}/${remote.path}.git`;
  const ssh = sshRemoteOf(url);
  if (ssh?.user) return url.trim();
  return ssh && ssh.port !== 22 ? `ssh://git@${ssh.host}:${ssh.port}/${ssh.path}.git` : `git@${remote.host}:${remote.path}.git`;
}
