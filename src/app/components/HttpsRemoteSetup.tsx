/**
 * HTTPS remotes: the setup panel a project's HTTPS remote shows on the creation
 * page and in project settings (its credential, Check access, and the import: Import repository once a check reads the
 * repository, then its progress, with Retry import when it failed or stopped), and the form that enters one: its URL,
 * and the username and access token r5d keeps for the project.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { AlertTriangle, CheckCircle2, KeyRound, Loader2, RefreshCw, X } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { useAccount, type AccountTeam } from "@/app/account-scope";
import { AppLink } from "@/app/teams/team-ui";
import { teamWorkersPath } from "../../../shared/teams";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import { offersProvider, useGitProviders } from "@/app/git-providers/git-providers";
import { httpsRemoteOf, sshRemoteOf, type HttpsRemote } from "../../../shared/git-remote-identity";
import type { GitHostKind } from "../../../shared/git-host-kinds";
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { AccessRow, ConnectionStatus, importOutcome, ImportStep, RemoteUrl, RemoteUrlForm, repositoryViewQueryKey, retryImportOutcome, SubsectionTitle } from "./SshRemoteSetup";
import { claimedHostMessage, formatWhen, importReadyOf, importStateOf, type ProjectRepositoryView } from "./ssh-remote-helpers";
import { PRODUCT_NAME } from "@/app/product-name";

const POLL_MS = 3000;
// After an action, follow the remote for a while: an import may have started.
const POLL_AFTER_ACTION_MS = 30_000;

export const HTTPS_URL_EXAMPLE = "https://gitlab.com/group/repo.git";
const HTTPS_URL_HELP = "Enter the repository's HTTPS clone URL, such as https://gitlab.com/group/repo.git.";
/** The username r5d sends with a token entered without one (the server's default). */
const DEFAULT_USERNAME = "git";

/** `host`, or `host:port` for a port other than 443. */
export const httpsHostLabel = (host: string, port: number) => (port === 443 ? host : `${host}:${port}`);

/** A user-entered HTTPS remote URL, parsed like the server does, with the reason it cannot be used. `remoteKept`: the
 * URL of an existing HTTPS remote being changed, which stays an HTTPS remote. */
export function parseHttpsRemoteInput(
  value: string,
  claimedHosts: ReadonlyMap<string, GitProviderDescriptor>,
  sshOffered: boolean,
  remoteKept = false,
): { remote: HttpsRemote | null; problem: string | null } {
  const url = value.trim();
  if (!url) return { remote: null, problem: null };
  const remote = httpsRemoteOf(url);
  if (remote) {
    const claimed = claimedHosts.get(remote.host);
    return { remote, problem: claimed ? claimedHostMessage(remote.host, claimed) : null };
  }
  if (sshRemoteOf(url))
    return {
      remote: null,
      problem: remoteKept
        ? `This remote is reached over HTTPS: enter the repository's HTTPS URL.${sshOffered ? " To reach it over SSH instead, replace it with an SSH remote (Use an SSH remote instead), or remove it and add one." : ""}`
        : sshOffered
          ? "This is an SSH URL: choose SSH remote for it, or enter the repository's HTTPS URL."
          : HTTPS_URL_HELP,
    };
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "http:") return { remote: null, problem: `${PRODUCT_NAME} reaches git hosts over HTTPS only: enter the repository's https:// URL.` };
    if (parsed.protocol === "https:" && (parsed.username || parsed.password))
      return { remote: null, problem: "Remove the username (and any password) from the URL: enter them in the fields below, which keep the token apart from the URL." };
    if (parsed.protocol === "https:" && (parsed.search || parsed.hash)) return { remote: null, problem: "Enter the repository's clone URL, without a query (?…) or a fragment (#…)." };
  } catch {
    // Not a URL: the help says what one looks like.
  }
  return { remote: null, problem: HTTPS_URL_HELP };
}

/** Why a username and token can't be sent, or null; neither is a public repository's. */
export function httpsCredentialProblem(username: string, token: string): string | null {
  if (!token) return username.trim() ? "Enter the access token for this username, or leave both empty for a public repository." : null;
  if (/[:\s]/.test(username.trim()) || /[\x00-\x1f\x7f]/.test(username)) return "The username can't contain a colon or spaces.";
  if (/[\x00-\x1f\x7f]/.test(token)) return "The token can't contain line breaks or control characters.";
  return null;
}

/** What a token needs on a host of each kind (host rules), for reading and pushing. */
const TOKEN_STEPS: Readonly<Partial<Record<GitHostKind, string>>> = {
  gitlab: "A personal, project or group access token with the read_repository and write_repository scopes (User or project settings → Access tokens). Any username works.",
  github: "A fine-grained personal access token with read and write access to the repository's contents. Any username works.",
  gitea: "An access token with read and write access to repositories (Settings → Applications), with your username.",
  "bitbucket-server": "An HTTP access token with repository write permission, with your username.",
  "bitbucket-cloud": "An access token with the username x-token-auth, or an app password with your Bitbucket username, with repository read and write.",
};

/** The username and token fields, with what a token needs on the host. */
export function HttpsCredentialFields({
  idPrefix,
  host,
  username,
  token,
  onUsername,
  onToken,
  disabled,
  problem,
  optional = true,
}: {
  idPrefix: string;
  host: string | null;
  username: string;
  token: string;
  onUsername: (value: string) => void;
  onToken: (value: string) => void;
  disabled?: boolean;
  problem: string | null;
  /** Whether leaving both empty is offered (a public repository). */
  optional?: boolean;
}) {
  const { kindOf } = useGitProviders();
  const steps = host ? TOKEN_STEPS[kindOf(host.replace(/:\d+$/, "")) ?? "other"] : undefined;
  return (
    <div className="grid min-w-0 gap-3 sm:grid-cols-2">
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={`${idPrefix}-https-username`} className="text-xs font-medium text-muted-foreground">
          Username
        </Label>
        <Input
          id={`${idPrefix}-https-username`}
          value={username}
          onChange={(event) => onUsername(event.target.value)}
          placeholder={DEFAULT_USERNAME}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          disabled={disabled}
          className="h-11 min-w-0 font-mono text-base md:h-9 md:text-sm"
        />
      </div>
      <div className="grid min-w-0 gap-1.5">
        <Label htmlFor={`${idPrefix}-https-token`} className="text-xs font-medium text-muted-foreground">
          Access token or password
        </Label>
        <Input
          id={`${idPrefix}-https-token`}
          type="password"
          value={token}
          onChange={(event) => onToken(event.target.value)}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="new-password"
          disabled={disabled}
          aria-invalid={Boolean(problem)}
          className="h-11 min-w-0 font-mono text-base md:h-9 md:text-sm"
        />
      </div>
      <div className="space-y-1 text-xs sm:col-span-2">
        {problem ? (
          <p className="text-destructive">{problem}</p>
        ) : (
          <>
            <p className="text-muted-foreground">
              {steps ?? "A token or password the host accepts for git over HTTPS, with write access so that Push and your agents can push."}
              {steps ? "" : ` Without a username, ${PRODUCT_NAME} sends "${DEFAULT_USERNAME}", which hosts that read only the token accept.`}
            </p>
            <p className="text-muted-foreground">
              {PRODUCT_NAME} keeps the token encrypted and never shows it again. It goes to {host ?? "the host"} only: from {PRODUCT_NAME} for imports and Check access, from the
              worker for Pull and Push, and to this project's agents for their own git commands.
              {optional ? " Leave both empty for a public repository you only pull from." : ""}
            </p>
          </>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------- the URL form

type AccountHost = Awaited<ReturnType<typeof client.listGitHttpsHosts>>["payload"]["hosts"][number];
/** Which credential a new remote gets: the account's for its host, or its own. */
export type HttpsCredentialChoice = "account" | "project";

export type HttpsRemoteDraft = {
  url: string;
  setUrl: (url: string) => void;
  remote: HttpsRemote | null;
  problem: string | null;
  /** The account's credential for the remote's host and port (Settings → Git, HTTPS hosts), if any. */
  accountHost: AccountHost | null;
  /** The account's credential when there is one, unless the user enters the project's own. */
  choice: HttpsCredentialChoice;
  setChoice: (choice: HttpsCredentialChoice) => void;
  username: string;
  setUsername: (value: string) => void;
  token: string;
  setToken: (value: string) => void;
  credentialProblem: string | null;
  /** Whether the draft can be submitted. */
  ready: boolean;
  /** The body's remote, for createProject and connectProjectRepository. */
  input: () => { type: "https"; url: string; username?: string; token?: string };
  reset: () => void;
};

/** An HTTPS remote being entered, with its credential: the account's for its host when there is one, unless the user
 * enters one for the project. A host whose repositories go through a provider the account is connected to
 * (github.com with the GitHub grant) is refused, as over SSH. `remoteKept`: the URL of an existing HTTPS remote being
 * changed, which keeps its transport and credential (only its URL is used). */
export function useHttpsRemoteDraft(options: { remoteKept?: boolean } = {}): HttpsRemoteDraft {
  const remoteKept = options.remoteKept ?? false;
  const [url, setUrl] = useState("");
  const [username, setUsername] = useState("");
  const [token, setToken] = useState("");
  const [picked, setChoice] = useState<HttpsCredentialChoice | null>(null);
  const view = useGitProviders();
  const sshOffered = offersProvider(view, "ssh");
  const { remote, problem } = useMemo(() => parseHttpsRemoteInput(url, view.claimedHosts, sshOffered, remoteKept), [url, view.claimedHosts, sshOffered, remoteKept]);
  const { api: accountApi, key: accountKey, team } = useAccount();
  const hostsQuery = accountApi.listGitHttpsHosts.useQuery({ queryKey: accountKey(["listGitHttpsHosts"]), queryData: {} });
  const accountHost = remote && !problem ? (hostsQuery.data?.payload.hosts.find((host) => host.host === remote.host && host.port === remote.port) ?? null) : null;
  const choice: HttpsCredentialChoice = accountHost ? (picked ?? "account") : "project";
  // The project's own credential: optional without an account credential (a public repository), required to
  // choose it over the account's.
  const credentialProblem =
    choice === "account" ? null : accountHost && !token ? `Enter the access token for this project, or use ${credentialWords(team).credential}.` : httpsCredentialProblem(username, token);
  return {
    url,
    setUrl,
    remote,
    problem,
    accountHost,
    choice,
    setChoice,
    username,
    setUsername,
    token,
    setToken,
    credentialProblem,
    ready: Boolean(remote && !problem && !credentialProblem),
    input: () => ({ type: "https", url: url.trim(), ...(choice === "project" && token ? { username: username.trim() || undefined, token } : {}) }),
    reset: () => {
      setUrl("");
      setUsername("");
      setToken("");
      setChoice(null);
    },
  };
}

/** Where the account's access tokens are set up: Settings → Git, under HTTPS hosts, or a team's Workers page. */
function HttpsHostsLink() {
  const { team } = useAccount();
  const className = "text-primary underline-offset-4 hover:underline";
  return team ? (
    <AppLink href={`${teamWorkersPath(team.slug)}#https-hosts`} className={className}>
      {team.name}&apos;s access tokens
    </AppLink>
  ) : (
    <>
      <Link to={APP_ROUTE_PATHS.settingsGit} hash="https-hosts" className={className}>
        Settings → Git
      </Link>
      , under HTTPS hosts
    </>
  );
}

/** What a host's credential is called: the user's account credential, or that of the team whose project it is. */
const credentialWords = (team: AccountTeam | null) =>
  team
    ? { credential: `${team.name}'s credential`, start: `${team.name}'s credential`, none: `${team.name} has no credential`, use: `Use ${team.name}'s credential instead`, actsAs: "the account the token is of" }
    : { credential: "your account credential", start: "Your account credential", none: "You have no credential", use: "Use account credential instead", actsAs: "your account" };

/** An HTTPS remote URL input with its parsed host and path. */
export function HttpsRemoteUrlField({ draft, idPrefix, disabled, autoFocus }: { draft: HttpsRemoteDraft; idPrefix: string; disabled?: boolean; autoFocus?: boolean }) {
  const { remote, problem } = draft;
  const { team } = useAccount();
  const example = team ? "https://github.com/owner/repo.git" : HTTPS_URL_EXAMPLE;
  const host = remote ? httpsHostLabel(remote.host, remote.port) : null;
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={`${idPrefix}-https-url`} className="text-xs font-medium text-muted-foreground">
        HTTPS remote URL
      </Label>
      <Input
        id={`${idPrefix}-https-url`}
        value={draft.url}
        onChange={(event) => draft.setUrl(event.target.value)}
        placeholder={example}
        spellCheck={false}
        autoCapitalize="off"
        autoComplete="off"
        autoFocus={autoFocus}
        disabled={disabled}
        aria-invalid={Boolean(problem)}
        className="h-11 min-w-0 font-mono text-base md:h-9 md:text-sm"
      />
      <p className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
        {problem ??
          (remote ? (
            <>
              Host <span className="font-mono text-foreground">{host}</span> · repository <span className="font-mono text-foreground">{remote.path}</span>
            </>
          ) : (
            <>
              The clone URL the host shows, such as <span className="font-mono">{example}</span>, on {team ? "GitHub, GitLab" : "GitLab, Gitea, Forgejo, Bitbucket"} or
              any other git host.
            </>
          ))}
      </p>
    </div>
  );
}

/** The HTTPS remote URL input with its parsed host and path, and the credential it gets. */
export function HttpsRemoteFields({ draft, idPrefix, disabled }: { draft: HttpsRemoteDraft; idPrefix: string; disabled?: boolean }) {
  const words = credentialWords(useAccount().team);
  const { remote, problem, accountHost } = draft;
  const host = remote ? httpsHostLabel(remote.host, remote.port) : null;
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <HttpsRemoteUrlField draft={draft} idPrefix={idPrefix} disabled={disabled} />
      {remote && !problem ? (
        accountHost ? (
          <div className="grid gap-2">
            <p className="text-xs font-medium text-muted-foreground">Credentials</p>
            <RadioGroup value={draft.choice} onValueChange={(value) => draft.setChoice(value as HttpsCredentialChoice)} disabled={disabled} className="gap-2">
              <label
                htmlFor={`${idPrefix}-https-account`}
                className={cn("flex cursor-pointer items-start gap-3 rounded-md border p-3", draft.choice === "account" && "border-primary/60 bg-primary/5")}
              >
                <RadioGroupItem id={`${idPrefix}-https-account`} value="account" className="mt-0.5" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm">
                    Use {words.credential} for {host} (<span className="break-all font-mono text-xs">{accountHost.username}</span>)
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    Nothing to enter: it acts as {words.actsAs} on {host}. {PRODUCT_NAME} checks that it reads this repository.
                  </span>
                </span>
              </label>
              <label
                htmlFor={`${idPrefix}-https-project`}
                className={cn("flex cursor-pointer items-start gap-3 rounded-md border p-3", draft.choice === "project" && "border-primary/60 bg-primary/5")}
              >
                <RadioGroupItem id={`${idPrefix}-https-project`} value="project" className="mt-0.5" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm">Enter a username and token for this project</span>
                  <span className="block text-xs text-muted-foreground">For example a token that reaches only this repository.</span>
                </span>
              </label>
            </RadioGroup>
            {draft.choice === "project" ? (
              <HttpsCredentialFields
                idPrefix={idPrefix}
                host={host}
                username={draft.username}
                token={draft.token}
                onUsername={draft.setUsername}
                onToken={draft.setToken}
                disabled={disabled}
                problem={draft.credentialProblem}
                optional={false}
              />
            ) : null}
          </div>
        ) : (
          <div className="space-y-2">
            <HttpsCredentialFields
              idPrefix={idPrefix}
              host={host}
              username={draft.username}
              token={draft.token}
              onUsername={draft.setUsername}
              onToken={draft.setToken}
              disabled={disabled}
              problem={draft.credentialProblem}
            />
            <p className="text-xs text-muted-foreground">
              To use one token for every repository on {host}, add it in <HttpsHostsLink /> first.
            </p>
          </div>
        )
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- the setup panel

type Busy = "check" | "import" | "credential" | "retry" | "url" | null;

/** What a saved URL of an HTTPS remote being set up led to: the Check access that ran with it read the repository
 * (the import step then offers Import repository: saving a URL starts no import), or didn't. */
function httpsUrlSavedNotice(next: ProjectRepositoryView): string {
  const check = next.https?.accessCheck ?? null;
  if (!check) return "The URL is saved: Check access to try it.";
  return check.read.ok ? "The URL is saved." : "The URL is saved, but Check access can't read the repository with it: Access below says why.";
}

/**
 * A project's HTTPS remote: its credential, Check access, replacing the credential, and the import: once a Check
 * access reads the repository, Import repository starts it (a check never does), then its progress, and Retry import
 * when it failed or stopped before it finished. Until the import has started, its URL can be changed in place.
 */
export function HttpsRemoteSetup({ projectId }: { projectId: string }) {
  const words = credentialWords(useAccount().team);
  const pollUntil = useRef(0);
  const [busy, setBusy] = useState<Busy>(null);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "notice"; text: string } | null>(null);
  const [retriedAt, setRetriedAt] = useState<string | null>(null);
  const [replacing, setReplacing] = useState(false);
  const [username, setUsername] = useState("");
  const [token, setToken] = useState("");
  const [editingUrl, setEditingUrl] = useState(false);
  const urlDraft = useHttpsRemoteDraft({ remoteKept: true });
  const queryKey = repositoryViewQueryKey(projectId);
  const cancelCredentials = () => {
    setReplacing(false);
    setUsername("");
    setToken("");
  };
  // On a phone Back is the credentials' Cancel too.
  useBackCloses(replacing, () => {
    if (busy !== "credential") cancelCredentials();
  });

  const query = api.getProjectRepoConnection.useQuery({
    queryKey,
    queryData: { params: { projectId } },
    refetchInterval: (current) => {
      const connection = current.state.data?.payload.connection;
      return (connection?.status === "connecting" && connection.transitionId) || Date.now() < pollUntil.current ? POLL_MS : false;
    },
  });
  const view = query.data?.payload ?? null;
  const connection = view?.connection ?? null;
  const https = view?.https ?? null;

  const refetch = () => query.refetch();
  const run = async (action: Exclude<Busy, null>, request: () => Promise<ProjectRepositoryView>, success?: (next: ProjectRepositoryView) => string | null) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    setBusy(action);
    setFeedback(null);
    setRetriedAt(null);
    try {
      const next = await request();
      queryClient.setQueryData<{ payload: ProjectRepositoryView }>(queryKey, (old) => (old ? { ...old, payload: next } : old));
      pollUntil.current = Date.now() + POLL_AFTER_ACTION_MS;
      const message = success?.(next) ?? null;
      if (message) setFeedback({ kind: "notice", text: message });
      void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      void queryClient.invalidateQueries({ queryKey: ["getProject"] });
      void refetch();
      return true;
    } catch (cause) {
      setFeedback({ kind: "error", text: apiErrorMessage(cause, "The request failed. Try again.") });
      void refetch();
      return false;
    } finally {
      busyRef.current = false;
      setBusy(null);
    }
  };

  if (query.isLoading && !view) {
    return (
      <div className="flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-4 w-4 animate-spin" />
        Loading the remote…
      </div>
    );
  }
  if (!view) {
    return (
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <p role="alert" className="text-destructive">
          {apiErrorMessage(query.error, "Could not load the project's remote.")}
        </p>
        <Button type="button" variant="outline" size="sm" onClick={() => void refetch()} disabled={query.isFetching}>
          <RefreshCw className="h-4 w-4" />
          Retry
        </Button>
      </div>
    );
  }
  if (!connection || connection.provider !== "https") return null;
  if (!https) return <p className="text-sm text-destructive">The project's remote {connection.url} is not an HTTPS URL {PRODUCT_NAME} can use. Remove it and add it again.</p>;

  const host = httpsHostLabel(https.host, https.port);
  const state = importStateOf(view);
  // A check read the repository: Import repository is the next step.
  const ready = importReadyOf(view);
  // An import has started: it runs, or stopped before it finished and waits for Retry import.
  const importing = state === "running" || state === "interrupted";
  const settingUp = connection.status !== "active";
  const actionsDisabled = busy !== null;
  const check = https.accessCheck;
  const own = https.credential?.source === "project" ? https.credential : null;
  const account = https.accountCredential;
  // A project credential is required to replace the account's; without an account credential, none is a choice.
  const credentialProblem = account && !token ? "Enter the access token for this project." : httpsCredentialProblem(username, token);
  const spinner = (action: Busy) => (busy === action ? <Loader2 className="h-4 w-4 animate-spin" /> : null);

  // A check starts no import: once it reads the repository, the import step appears under Access with Import repository.
  const checkAccess = () => run("check", async () => (await client.checkProjectRepositoryAccess({ params: { projectId }, body: {} })).payload);
  const importRepository = () =>
    run("import", async () => (await client.importProjectRepository({ params: { projectId }, body: {} })).payload, (next) => importOutcome(next, view.initialized));
  const retryImport = () =>
    run("retry", async () => (await client.retryProjectRepositoryImport({ params: { projectId }, body: {} })).payload, (next) => {
      const outcome = retryImportOutcome(next, view.initialized);
      setRetriedAt(outcome.retriedAt);
      return outcome.notice;
    });
  /** Saves the project's own credential, or with none removes it: the account's then applies, or none. A remote being
   * set up is checked with it; once that check reads the repository, the import step offers Import repository. */
  const saveCredential = async (body: { username?: string; token?: string }) => {
    const saved = await run(
      "credential",
      async () => (await client.setProjectRepositoryHttpsCredential({ params: { projectId }, body })).payload,
      (next) =>
        next.https?.credential?.source === "project"
          ? `${PRODUCT_NAME} uses this project's credentials from now on.`
          : next.https?.credential?.source === "account"
            ? `${PRODUCT_NAME} uses ${words.credential} for ${host} from now on.`
            : `${PRODUCT_NAME} reads this repository without credentials from now on.`,
    );
    if (saved) cancelCredentials();
  };

  // Until the import has started, a mistyped URL is changed in place, keeping the project's credential; the change
  // checks access with the new URL at once, as adding the remote did, and starts no import.
  const urlEditable = state === "waiting";
  const showUrlForm = editingUrl && urlEditable;
  const editUrl = () => {
    urlDraft.setUrl(connection.url);
    setFeedback(null);
    setReplacing(false);
    setEditingUrl(true);
  };
  const cancelUrl = () => {
    setEditingUrl(false);
    setFeedback(null);
  };
  const saveUrl = async () => {
    const url = urlDraft.url.trim();
    if (await run("url", async () => (await client.setProjectRepositoryUrl({ params: { projectId }, body: { url } })).payload, (next) => httpsUrlSavedNotice(next)))
      setEditingUrl(false);
  };
  const draftRemote = showUrlForm && urlDraft.ready ? urlDraft.remote : null;
  const draftHost = draftRemote ? httpsHostLabel(draftRemote.host, draftRemote.port) : null;
  const hostChanges = !!draftRemote && (draftRemote.host !== https.host || draftRemote.port !== https.port);
  // What the new URL's host means for the credential: the project's own token goes with the URL; an account
  // credential is its host's own.
  const credentialNote = !hostChanges ? null : own ? (
    <p role="note" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-2 text-xs text-amber-900 dark:text-amber-200">
      <AlertTriangle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0" />
      <span className="min-w-0">
        This project's access token ({own.username}) goes with the URL: {PRODUCT_NAME} sends it to {draftHost} from now on, starting with the Check access
        that runs when you save.
      </span>
    </p>
  ) : (
    <p className="text-xs text-muted-foreground">
      {urlDraft.accountHost
        ? `The remote uses ${words.credential} for ${draftHost} (${urlDraft.accountHost.username}).`
        : `${words.none} for ${draftHost}: ${PRODUCT_NAME} reads the repository without one, as a public repository allows. Add credentials for this project afterwards if it needs them.`}
    </p>
  );

  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere] [&_button]:min-h-11 md:[&_button]:min-h-8">
      <div className="space-y-2 rounded-md bg-muted p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">HTTPS remote</p>
          <ConnectionStatus view={view} />
        </div>
        {showUrlForm ? (
          <RemoteUrlForm
            canSave={urlDraft.ready && urlDraft.url.trim() !== connection.url}
            saving={busy === "url"}
            saveLabel="Save and check access"
            savingLabel="Checking access…"
            error={feedback?.kind === "error" ? feedback.text : null}
            disabled={actionsDisabled}
            onSave={() => void saveUrl()}
            onCancel={cancelUrl}
          >
            <HttpsRemoteUrlField draft={urlDraft} idPrefix={`${projectId}-edit`} disabled={busy === "url"} autoFocus />
            {credentialNote}
          </RemoteUrlForm>
        ) : (
          <>
            <RemoteUrl url={connection.url} onEdit={urlEditable ? editUrl : undefined} disabled={actionsDisabled} />
            <p className="text-xs text-muted-foreground">
              Host <span className="font-mono text-foreground">{host}</span> · repository <span className="font-mono text-foreground">{https.path}</span>
              {connection.status === "active" ? (
                <>
                  {" "}
                  · default branch <span className="font-mono text-foreground">{connection.defaultBranch}</span>
                </>
              ) : null}
            </p>
          </>
        )}
        {/* The import's progress and problems show in its own step, below Access. */}
        {state === "waiting" && !ready && !showUrlForm ? (
          <p className="text-xs text-muted-foreground">
            Check access reads the repository with the credentials below.{" "}
            {view.initialized
              ? `Once ${PRODUCT_NAME} can read the repository, connect it: the project keeps its history.`
              : `Once ${PRODUCT_NAME} can read the repository, import it.`}
          </p>
        ) : null}
      </div>

      <section className="space-y-3">
        <SubsectionTitle icon={KeyRound}>Credentials</SubsectionTitle>
        {https.credential ? (
          <div className="space-y-1">
            <p className="text-xs">
              {https.credential.source === "project" ? (
                "This project's own credential."
              ) : (
                <>
                  {words.start} for {host}, from <HttpsHostsLink />.
                </>
              )}
            </p>
            <dl className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
              <dt>Username</dt>
              <dd className="min-w-0 break-all font-mono text-foreground">{https.credential.username}</dd>
              <dt>Access token</dt>
              <dd>saved {formatWhen(https.credential.createdAt)}, kept encrypted and never shown</dd>
              <dt>Last used</dt>
              <dd>{formatWhen(https.credential.lastUsedAt, "not used yet")}</dd>
            </dl>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            None: {PRODUCT_NAME} reads this repository without signing in, as a public repository allows. Pushing, from the Git page or your agents, needs an
            access token: add one for this project, or one for every repository on {host} in <HttpsHostsLink />.
          </p>
        )}
        {replacing ? (
          <form
            className="space-y-3 rounded-md border border-dashed p-3"
            onSubmit={(event) => {
              event.preventDefault();
              if (!credentialProblem) void saveCredential(token ? { username: username.trim() || undefined, token } : {});
            }}
          >
            <HttpsCredentialFields
              idPrefix={`${projectId}-replace`}
              host={host}
              username={username}
              token={token}
              onUsername={setUsername}
              onToken={setToken}
              disabled={actionsDisabled}
              problem={credentialProblem}
              optional={!account}
            />
            <p className="text-xs text-muted-foreground">
              {settingUp
                ? `${PRODUCT_NAME} saves them and checks access with them.`
                : `${PRODUCT_NAME} switches to them once they read the repository; until then the project keeps its current credentials.`}
            </p>
            <div className="flex flex-wrap gap-2">
              <Button type="submit" size="sm" disabled={actionsDisabled || Boolean(credentialProblem)}>
                {spinner("credential") ?? <KeyRound className="h-4 w-4" />}
                {token ? "Save credentials" : own ? "Remove this project's credentials" : "Use no credentials"}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={busy === "credential"}
                onClick={cancelCredentials}
              >
                <X className="h-4 w-4" />
                Cancel
              </Button>
            </div>
          </form>
        ) : (
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setReplacing(true)}
              disabled={actionsDisabled || importing || showUrlForm}
              title={showUrlForm ? "Save or cancel the URL first" : undefined}
            >
              <RefreshCw className="h-4 w-4" />
              {own ? "Replace credentials" : https.credential ? "Use credentials for this project" : "Add credentials"}
            </Button>
            {own && account ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void saveCredential({})}
                disabled={actionsDisabled || importing || showUrlForm}
                title={showUrlForm ? "Save or cancel the URL first" : undefined}
              >
                {spinner("credential") ?? <KeyRound className="h-4 w-4" />}
                {words.use}
              </Button>
            ) : null}
          </div>
        )}
        {own && account ? (
          <p className="text-xs text-muted-foreground">
            {words.start} for {host} ({account.username}) can be used instead. Switching deletes this project's own token.
          </p>
        ) : null}
      </section>

      <section className="space-y-2">
        <SubsectionTitle
          icon={CheckCircle2}
          aside={
            <Button
              type="button"
              size="sm"
              variant={settingUp && !ready && state !== "failed" && state !== "interrupted" ? "default" : "outline"}
              onClick={() => void checkAccess()}
              disabled={actionsDisabled || importing || showUrlForm}
              title={
                state === "interrupted"
                  ? "The import stopped before it finished: Retry import starts it again"
                  : importing
                    ? "The import is running"
                    : showUrlForm
                      ? "Save or cancel the URL first"
                      : undefined
              }
            >
              {spinner("check") ?? <RefreshCw className="h-4 w-4" />}
              Check access
            </Button>
          }
        >
          Access
        </SubsectionTitle>
        {check ? (
          <div className="space-y-1 rounded-md border p-3">
            <AccessRow label="Read" result={check.read} notTested="not tested" />
            <AccessRow label="Write" result={check.write} notTested="not tested (read access failed)" />
            <p className="pt-1 text-xs text-muted-foreground">Checked {formatWhen(check.checkedAt)}</p>
          </div>
        ) : (
          <p className="text-xs text-muted-foreground">
            Not checked yet. Check access reads the repository with <code>git ls-remote</code> and tests write access with a dry-run push, which changes
            nothing.
          </p>
        )}
      </section>

      <ImportStep
        view={view}
        busy={busy === "import" || busy === "retry" ? busy : null}
        disabled={actionsDisabled || showUrlForm}
        disabledReason={showUrlForm ? "Save or cancel the URL first" : undefined}
        onImport={() => void importRepository()}
        onRetry={() => void retryImport()}
        retriedAt={retriedAt}
      />

      {/* The URL form shows its own refusal. */}
      {feedback && !(showUrlForm && feedback.kind === "error") ? (
        <p role={feedback.kind === "error" ? "alert" : "status"} className={cn("text-xs", feedback.kind === "error" ? "text-destructive" : "text-muted-foreground")}>
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}

/** A note for dialogs that delete an HTTPS remote's credential: revoke the token on the host too. */
export function HttpsCredentialRemovalNote({ host }: { host: string }) {
  return <p>{PRODUCT_NAME} deletes the access token it keeps for this project. If nothing else uses it, revoke it on {host} too.</p>;
}
