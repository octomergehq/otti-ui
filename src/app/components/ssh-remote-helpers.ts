/**
 * Shared types and helpers for SSH remotes and account SSH keys: the
 * project creation page, project settings and Settings → Git hosts.
 */
import { client } from "@/api/client";
import { parseGitRemoteUrl, sshRemoteOf, type SshRemote } from "../../../shared/git-remote-identity";
import { GIT_PROVIDER_DESCRIPTORS, type GitProviderDescriptor } from "../../../shared/git-providers";
import { importProgressWords } from "@ricsam/r5d-api/import-progress";

export type ProjectRepositoryView = Awaited<ReturnType<typeof client.getProjectRepoConnection>>["payload"];
export type ProjectSshRemoteView = NonNullable<ProjectRepositoryView["ssh"]>;
export type ProjectHttpsRemoteView = NonNullable<ProjectRepositoryView["https"]>;
export type GitHostView = Awaited<ReturnType<typeof client.listGitHosts>>["payload"]["hosts"][number];
export type GitSshKeyView = GitHostView["key"];
export type GitSshHostKeyView = GitHostView["hostKey"];
export type GitHostCheck = Awaited<ReturnType<typeof client.checkGitHostAccess>>["payload"]["check"];
export type RemoteAccessResult = { ok: boolean; message: string | null };
export type SshKeyKind = "deploy" | "account";

/** `host`, or `host:port` for a port other than 22. */
export const hostLabel = (host: string, port: number) => (port === 22 ? host : `${host}:${port}`);

export const SSH_URL_EXAMPLE = "git@gitlab.com:group/repo.git";
const SSH_URL_HELP = "Enter an SSH remote URL such as git@gitlab.com:group/repo.git or ssh://git@git.example.com:2222/group/repo.git.";

/** Why a host's repositories aren't added as SSH remotes for this account: they go through a provider it is
 * connected to (github.com with the GitHub grant, `useGitProviders().claimedHosts`). */
export const claimedHostMessage = (host: string, provider: GitProviderDescriptor) =>
  `${host} repositories use your ${provider.name} connection: choose ${provider.remoteNoun} instead.`;

/** A user-entered SSH remote URL, parsed like the server does, with the reason it cannot be used. A host whose
 * repositories go through a provider the account is connected to (`claimedHosts`) is added through it; an https URL
 * points to HTTPS remotes where the installation offers them (`httpsOffered`), or, for the URL of an SSH remote being
 * changed (`remoteKept`), which keeps its transport, to removing it and adding an HTTPS remote. */
export function parseSshRemoteInput(
  value: string,
  claimedHosts: ReadonlyMap<string, GitProviderDescriptor>,
  httpsOffered = false,
  remoteKept = false,
): { remote: SshRemote | null; problem: string | null } {
  const url = value.trim();
  if (!url) return { remote: null, problem: null };
  if (/^https?:\/\//i.test(url)) {
    let web: { host: string; path: string } | null = null;
    try {
      web = parseGitRemoteUrl(url);
    } catch {
      web = null;
    }
    const host = web?.host.replace(/^www\./, "") ?? null;
    const claimed = host ? claimedHosts.get(host) : undefined;
    return {
      remote: null,
      problem: claimed
        ? claimedHostMessage(host!, claimed)
        : remoteKept
          ? `This remote is reached over SSH: enter the repository's SSH URL${web ? `, such as git@${host}:${web.path}.git` : ""}.${httpsOffered ? " To reach it over HTTPS instead, replace it with an HTTPS remote (Use an HTTPS remote instead), or remove it and add one." : ""}`
          : web && httpsOffered
            ? `This is an HTTPS URL: choose HTTPS remote for it, or enter the repository's SSH URL, such as git@${host}:${web.path}.git.`
            : web
              ? `Repositories are reached over SSH here: enter the repository's SSH URL, such as git@${host}:${web.path}.git.`
              : `Git hosts are reached over SSH. ${SSH_URL_HELP}`,
    };
  }
  const remote = sshRemoteOf(url);
  if (!remote) return { remote: null, problem: SSH_URL_HELP };
  const claimed = claimedHosts.get(remote.host);
  if (claimed) return { remote, problem: claimedHostMessage(remote.host, claimed) };
  return { remote, problem: null };
}

/** A server message followed by what the user should do next. */
export const withNextStep = (message: string, next: string) => `${message.replace(/[.\s]+$/, "")}. ${next}`;

/** `text` ending as a sentence does: a reason the server words without its final period reads before the next one. */
export const asSentence = (text: string) => (/[.!?…]["”')\]]?$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * Where a project's remote stands: `connected`; `running`, its import runs now; `interrupted`, an import
 * that started stopped before it finished (the host or the network didn't answer, or the server stopped meanwhile)
 * and none runs; `failed`, an import the remote refused (`invalidReason` says why); `waiting`, an SSH or HTTPS
 * remote whose import hasn't started: the user checks access until it reads the repository (`importReadyOf`), then
 * chooses Import repository. Retry import starts an interrupted or failed one again. Null without a remote.
 */
export type ImportState = "connected" | "running" | "interrupted" | "failed" | "waiting";
export function importStateOf(view: Pick<ProjectRepositoryView, "connection" | "importRunning"> | null | undefined): ImportState | null {
  if (!view?.connection) return null;
  const connection = view.connection;
  if (connection.status === "active") return "connected";
  if (connection.status === "invalid") return "failed";
  if (!connection.transitionId) return "waiting";
  return view.importRunning ? "running" : "interrupted";
}

/**
 * Whether an SSH or HTTPS remote waiting for its import is ready for Import repository:
 * its latest Check access read the repository, over SSH with the key the remote uses now (a check with another key,
 * one replaced since, says nothing of this one). Check access never starts the import: once it reads the repository,
 * the setup offers Import repository, which checks access again before it starts.
 */
export function importReadyOf(view: Pick<ProjectRepositoryView, "connection" | "importRunning" | "ssh" | "https"> | null | undefined): boolean {
  if (!view || importStateOf(view) !== "waiting") return false;
  if (view.ssh) {
    const check = view.ssh.accessCheck;
    const key = view.ssh.keyKind === "account" ? view.ssh.accountKey : view.ssh.keyKind === "deploy" ? view.ssh.deployKey : null;
    return Boolean(check?.read.ok && key && check.keyFingerprint === key.fingerprint);
  }
  return Boolean(view.https?.accessCheck?.read.ok);
}

/** Where an import fetches the history from, in its words: the provider ("GitHub") for a provider's repository, else
 * the remote's host. */
export function importSource(view: Pick<ProjectRepositoryView, "connection" | "ssh" | "https">): string {
  const connection = view.connection;
  const descriptor = connection ? GIT_PROVIDER_DESCRIPTORS[connection.provider] : undefined;
  if (descriptor?.repositories) return descriptor.name;
  const host = view.ssh?.host ?? view.https?.host ?? (connection ? (sshRemoteOf(connection.url)?.host ?? safeHost(connection.url)) : null);
  return host ?? "the remote";
}

function safeHost(url: string): string | null {
  try {
    return new URL(url).host || null;
  } catch {
    return null;
  }
}

/**
 * A running import's step in words, such as "Fetching from GitHub (45%,
 * 120 MiB)" or "Uploading its history (60% of 781 MiB)": the server records where the import is, the repository view
 * carries it, and the change feed's `imports` family refreshes the view as it moves. Null while no import runs, and
 * for the moment before a running one reports its first step.
 */
export function importProgressText(
  view: Pick<ProjectRepositoryView, "connection" | "importRunning" | "importProgress" | "ssh" | "https"> | null | undefined,
): string | null {
  if (!view?.importRunning || !view.importProgress) return null;
  return importProgressWords(view.importProgress, importSource(view));
}

/** `text` as the rest of a sentence: its first letter in lower case ("Importing repository: fetching from GitHub…"). */
export const continuing = (text: string) => `${text.charAt(0).toLowerCase()}${text.slice(1)}`;

/** What an SSH or HTTPS remote's setup says while its import runs: where the import is, once it says. */
export function importingLine(view: Parameters<typeof importProgressText>[0]): string {
  const step = importProgressText(view);
  return `${step ? `Importing repository: ${continuing(step)}.` : "Importing repository…"} Your workers receive it the next time they synchronize.`;
}

export function formatWhen(value: string | null | undefined, never = "never"): string {
  if (!value) return never;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}
