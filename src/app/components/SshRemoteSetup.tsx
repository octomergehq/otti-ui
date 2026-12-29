/**
 * SSH remotes with r5d-generated keys: the setup panel a project's SSH
 * remote shows on the creation page and in project settings, the remote URL
 * form with its key choice, and the pieces Settings → Git hosts reuses (public
 * key box, host key confirmation, access check rows). Also the remote's state
 * every setup panel shows, the import step that follows Check access (Import
 * repository, then the import's progress), and a failed or interrupted import
 * with Retry import, which a provider's remote shows in project settings
 * and a launch link's dialog too.
 */
import { useMemo, useRef, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { AlertTriangle, Check, CheckCircle2, CircleDashed, Download, KeyRound, Link2, Loader2, Pencil, RefreshCw, RotateCcw, ShieldAlert, ShieldCheck, X, XCircle } from "lucide-react";
import { api, client, queryClient } from "@/api/client";
import { useAccount, type AccountTeam } from "@/app/account-scope";
import { AppLink } from "@/app/teams/team-ui";
import { teamWorkersPath } from "../../../shared/teams";
import { Button } from "@/components/ui/button";
import { CopyButton } from "@/components/ui/copy-button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { cn } from "@/lib/utils";
import { useBackCloses } from "@/app/navigation/use-app-history";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import type { SshRemote } from "../../../shared/git-remote-identity";
import type { GitHostKind } from "../../../shared/git-host-kinds";
import { offersProvider, useGitProviders } from "@/app/git-providers/git-providers";
import {
  asSentence,
  formatWhen,
  hostLabel,
  importingLine,
  importReadyOf,
  importStateOf,
  parseSshRemoteInput,
  SSH_URL_EXAMPLE,
  type GitHostView,
  type GitSshHostKeyView,
  type GitSshKeyView,
  type ProjectRepositoryView,
  type ProjectSshRemoteView,
  type RemoteAccessResult,
  type SshKeyKind,
  withNextStep,
} from "./ssh-remote-helpers";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";

const POLL_MS = 3000;
// After an action, follow the remote for a while: an import may have started.
const POLL_AFTER_ACTION_MS = 30_000;

export const repositoryViewQueryKey = (projectId: string) => ["getProjectRepoConnection", projectId];

// ---------------------------------------------------------------- small pieces

export function SubsectionTitle({ icon: Icon, children, aside }: { icon: typeof KeyRound; children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h3 className="flex items-center gap-2 text-sm font-medium">
        <Icon className="h-4 w-4 text-muted-foreground" />
        {children}
      </h3>
      {aside}
    </div>
  );
}

/** A public key with Copy, its fingerprint and when it was created and last used. */
export function PublicKeyBox({ sshKey, label }: { sshKey: GitSshKeyView; label: string }) {
  return (
    <div className="min-w-0 space-y-1.5">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-muted-foreground">{label}</p>
        {/* 44 px on phones, the compact size on desktop. */}
        <CopyButton text={sshKey.publicKey} variant="outline" size="icon-sm" className="size-11 md:size-8" title="Copy public key" copiedTitle="Public key copied" />
      </div>
      <textarea
        readOnly
        aria-label={`${label}: public key`}
        value={sshKey.publicKey}
        rows={3}
        onFocus={(event) => event.currentTarget.select()}
        className="block w-full resize-none rounded-md border bg-muted/50 px-3 py-2 font-mono text-xs leading-relaxed break-all outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      />
      <KeyFacts sshKey={sshKey} />
    </div>
  );
}

export function KeyFacts({ sshKey }: { sshKey: GitSshKeyView }) {
  return (
    <dl className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
      <dt>Fingerprint</dt>
      <dd className="min-w-0 break-all font-mono text-foreground">{sshKey.fingerprint}</dd>
      <dt>Created</dt>
      <dd>{formatWhen(sshKey.createdAt)}</dd>
      <dt>Last used</dt>
      <dd>{formatWhen(sshKey.lastUsedAt, "not used yet")}</dd>
    </dl>
  );
}

const strong = (text: string) => <span className="font-medium text-foreground">{text}</span>;

/** Where a deploy key with write access goes on a host of each kind (host rules). Bitbucket Cloud's access
 * keys are read-only: its key goes on a user account. */
const DEPLOY_KEY_STEPS: Readonly<Partial<Record<GitHostKind, ReactNode>>> = {
  gitlab: <>the project's Settings → Repository → Deploy keys, and check {strong("Grant write permissions to this key")}.</>,
  github: <>the repository's Settings → Deploy keys → Add deploy key, and check {strong("Allow write access")}.</>,
  gitea: <>the repository's Settings → Deploy keys, and check {strong("Enable write access")}.</>,
  "bitbucket-server": <>the repository's Settings → Access keys, with {strong("Write")} permission.</>,
  "bitbucket-cloud": <>Bitbucket Cloud's access keys are read-only: add the key to a user account's SSH keys (Personal settings → SSH keys) instead. The key then has that account's access.</>,
};
/** Where an account key goes: the user's SSH keys on a host of each kind. */
const ACCOUNT_KEY_STEPS: Readonly<Partial<Record<GitHostKind, string>>> = {
  gitlab: "User settings → SSH Keys.",
  github: "Settings → SSH and GPG keys.",
  gitea: "Settings → SSH / GPG Keys.",
  "bitbucket-server": "Manage account → SSH keys.",
  "bitbucket-cloud": "Personal settings → SSH keys.",
};

/** The kind of the host in a `host` or `host:port` label, by the account's host rules. */
function useHostKind(label: string): GitHostKind | null {
  const { kindOf } = useGitProviders();
  return kindOf(label.replace(/:\d+$/, ""));
}

/** Where to add a project's deploy key: the steps of the host's kind, or what holds on any host. */
export function DeployKeyInstructions({ host }: { host: string }) {
  const { team } = useAccount();
  const steps = DEPLOY_KEY_STEPS[useHostKind(host) ?? "other"];
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>Add this public key to the repository on {host} with write access{steps ? ":" : "."}</p>
      {steps ? (
        <p>{steps}</p>
      ) : (
        <p>
          It goes in the repository's deploy keys, with write access. Where deploy keys are read-only, add it to a user account's SSH keys
          instead: the key then has that account's access.{team ? null : <> Once {host}'s kind is set in <GitHostsLink />, its exact steps show here.</>}
        </p>
      )}
    </div>
  );
}

/** Where to add an account key: as a user SSH key, not a deploy key. */
export function AccountKeyInstructions({ host }: { host: string }) {
  const steps = ACCOUNT_KEY_STEPS[useHostKind(host) ?? "other"];
  return (
    <div className="space-y-1 text-xs text-muted-foreground">
      <p>
        Add this public key to your user account on {host} as an SSH key (not as a repository's deploy key){steps ? `: ${steps}` : ", in your user settings' SSH keys."}
      </p>
    </div>
  );
}

/** One line of an access check: allowed, refused, or not tested. */
export function AccessRow({ label, result, notTested }: { label: string; result: RemoteAccessResult | null; notTested: string }) {
  return (
    <div className="flex items-start gap-2 text-xs">
      {result === null ? (
        <CircleDashed aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-muted-foreground" />
      ) : result.ok ? (
        <CheckCircle2 aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-emerald-600 dark:text-emerald-400" />
      ) : (
        <XCircle aria-hidden className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
      )}
      <p className="min-w-0 break-words">
        <span className="font-medium">{label}:</span>{" "}
        <span className={cn(result && !result.ok ? "text-destructive" : "text-muted-foreground")}>
          {result === null ? notTested : result.ok ? (result.message ?? "allowed") : (result.message ?? "refused")}
        </span>
      </p>
    </div>
  );
}

/** The host key r5d pins for a host, and the confirmation of a key the host presented. */
export function HostKeyPanel({ hostKey, onChanged }: { hostKey: GitSshHostKeyView; onChanged: () => Promise<unknown> | void }) {
  const { client } = useAccount();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const label = hostLabel(hostKey.host, hostKey.port);
  const pinned = hostKey.source !== null && hostKey.fingerprints.length > 0;
  const observed = hostKey.observed;
  const changed = pinned && observed !== null;

  const confirm = async () => {
    if (!observed || busy) return;
    setBusy(true);
    setError(null);
    try {
      await client.confirmGitHostKey({ body: { host: hostKey.host, port: hostKey.port, fingerprint: observed.fingerprint } });
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not confirm the host key."));
    } finally {
      // Show what is pinned now, or the key the host presents now; Settings → Git lists the confirmed keys.
      void queryClient.invalidateQueries({ queryKey: ["listGitSshHostKeys"] });
      await onChanged();
      setBusy(false);
    }
  };

  return (
    <div className="space-y-2">
      {pinned ? (
        <div className="flex items-start gap-2 text-xs">
          <ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          <div className="min-w-0 space-y-1">
            <p>
              {hostKey.source === "published"
                ? `${label}'s published host key is pinned.`
                : `Pinned host key of ${label}, confirmed ${formatWhen(hostKey.confirmedAt, "earlier")}.`}
            </p>
            <ul className="space-y-0.5">
              {hostKey.fingerprints.map((fingerprint) => (
                <li key={fingerprint} className="break-all font-mono text-muted-foreground">
                  {fingerprint}
                </li>
              ))}
            </ul>
          </div>
        </div>
      ) : !observed ? (
        <div className="flex items-start gap-2 text-xs text-muted-foreground">
          <CircleDashed aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />
          <p>No host key is pinned for {label}. Check access reads the key it presents and asks you to confirm it.</p>
        </div>
      ) : null}

      {observed ? (
        <div
          className={cn(
            "space-y-2 rounded-md border p-3 text-xs",
            changed ? "border-destructive/50 bg-destructive/10" : "border-amber-500/50 bg-amber-500/10",
          )}
        >
          <p className={cn("flex items-start gap-2 font-medium", changed ? "text-destructive" : "text-amber-900 dark:text-amber-200")}>
            {changed ? <ShieldAlert aria-hidden className="mt-0.5 h-4 w-4 shrink-0" /> : <AlertTriangle aria-hidden className="mt-0.5 h-4 w-4 shrink-0" />}
            {changed
              ? "The host presented a different key than the pinned one (host key changed). Confirm only if you trust it."
              : `Confirm ${label}'s host key`}
          </p>
          <div>
            <p className="text-muted-foreground">Fingerprint the host presented {formatWhen(observed.observedAt, "")}:</p>
            <p className="mt-1 break-all rounded bg-background/70 px-2 py-1.5 font-mono text-sm font-semibold">{observed.fingerprint}</p>
          </div>
          <p className="text-muted-foreground">
            It must match the fingerprint {label}'s administrators publish. If it doesn't, don't confirm it: the connection may not reach the real
            host. {PRODUCT_NAME} connects to {label} only with a pinned key.
          </p>
          {hostKey.source === "published" ? (
            <p className="text-muted-foreground">{PRODUCT_NAME} pins the keys {label} publishes, so this key cannot be confirmed here.</p>
          ) : (
            <Button type="button" size="sm" variant={changed ? "destructive" : "default"} disabled={busy} onClick={() => void confirm()}>
              {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <ShieldCheck className="h-4 w-4" />}
              Confirm host key
            </Button>
          )}
        </div>
      ) : null}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

type Reminder = { id: string; text: string };

function ReminderList({ reminders, onDismiss }: { reminders: Reminder[]; onDismiss: (id: string) => void }) {
  if (!reminders.length) return null;
  return (
    <div className="space-y-2">
      {reminders.map((reminder) => (
        <div key={reminder.id} role="status" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-xs">
          <KeyRound aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="min-w-0 flex-1 break-words">{reminder.text}</p>
          <button type="button" aria-label="Dismiss reminder" className="flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-muted hover:text-foreground md:size-8" onClick={() => onDismiss(reminder.id)}>
            <X className="h-4 w-4" />
          </button>
        </div>
      ))}
    </div>
  );
}

/** Deploy keys of `previous` that `next` no longer has: r5d deleted their private keys. */
function droppedDeployKeyReminders(previous: ProjectSshRemoteView | null, next: ProjectSshRemoteView | null): Reminder[] {
  if (!previous) return [];
  const host = hostLabel(previous.host, previous.port);
  const kept = new Set([next?.deployKey?.id, next?.pendingDeployKey?.id].filter(Boolean));
  const reminders: Reminder[] = [];
  if (previous.deployKey && !kept.has(previous.deployKey.id))
    reminders.push({
      id: previous.deployKey.id,
      text: `${PRODUCT_NAME} deleted the private key of the previous deploy key ${previous.deployKey.fingerprint}. Remove that deploy key from the repository on ${host} too.`,
    });
  if (previous.pendingDeployKey && !kept.has(previous.pendingDeployKey.id))
    reminders.push({
      id: previous.pendingDeployKey.id,
      text: `${PRODUCT_NAME} discarded the replacement deploy key ${previous.pendingDeployKey.fingerprint}. If you added it to the repository on ${host}, remove it there.`,
    });
  return reminders;
}

/** The state of a project's remote as a chip: connected, importing, import interrupted, import failed, ready to import
 * (a check read the repository: `importReadyOf`) or waiting for access (`importStateOf`). */
export function ConnectionStatus({ view }: { view: ProjectRepositoryView }) {
  const state = importStateOf(view);
  if (state === "connected")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/15 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:text-emerald-300">
        <CheckCircle2 className="h-3 w-3" />
        Connected
      </span>
    );
  if (state === "running")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
        <Loader2 className="h-3 w-3 animate-spin" />
        {view.initialized ? "Connecting…" : "Importing…"}
      </span>
    );
  if (state === "interrupted")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
        <AlertTriangle className="h-3 w-3" />
        Import interrupted
      </span>
    );
  if (state === "failed")
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-destructive/10 px-2 py-0.5 text-xs font-medium text-destructive">
        <XCircle className="h-3 w-3" />
        Import failed
      </span>
    );
  if (importReadyOf(view))
    return (
      <span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
        <CheckCircle2 className="h-3 w-3" />
        {view.initialized ? "Ready to connect" : "Ready to import"}
      </span>
    );
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-amber-500/15 px-2 py-0.5 text-xs font-medium text-amber-800 dark:text-amber-300">
      <CircleDashed className="h-3 w-3" />
      Waiting for access
    </span>
  );
}

/** What a Retry import's answer says, when the remote's state doesn't say it alone: connected, or that it was tried
 * again when it failed or stopped again (`retriedAt`). Running, the state's spinner says it. `hadHistory`: whether the
 * project had branches before the retry (a remote added to a project with history is only recorded); after an import
 * every connected project has. */
export function retryImportOutcome(next: ProjectRepositoryView, hadHistory: boolean): { notice: string | null; retriedAt: string | null } {
  const state = importStateOf(next);
  if (state === "connected") return { notice: hadHistory ? `${PRODUCT_NAME} recorded the remote.` : "The repository is imported.", retriedAt: null };
  return { notice: null, retriedAt: state === "failed" || state === "interrupted" ? new Date().toISOString() : null };
}

/**
 * A failed or interrupted import, with why and Retry import: the caller runs the retry
 * (retryProjectRepositoryImport) with its other actions. A failed import's reason says what to fix first where
 * something must change; one that stopped (the host or the network didn't answer, or the server stopped meanwhile)
 * may just work the next time. `retriedAt`: when a retry from here ended so again.
 */
export function ImportProblem({ view, retrying, disabled, disabledReason, onRetry, retriedAt }: {
  view: ProjectRepositoryView;
  retrying: boolean;
  disabled: boolean;
  disabledReason?: string;
  onRetry: () => void;
  retriedAt?: string | null;
}) {
  const state = importStateOf(view);
  if (state !== "failed" && state !== "interrupted") return null;
  const reason = view.connection?.invalidReason ? asSentence(view.connection.invalidReason) : null;
  return (
    <div className="space-y-2">
      <p role="alert" className={cn("text-xs", state === "failed" ? "text-destructive" : "text-amber-900 dark:text-amber-200")}>
        {state === "failed"
          ? reason ? `The import failed: ${reason}` : "The import failed."
          : reason ? `The import stopped before it finished: ${reason}` : "The import stopped before it finished."}
      </p>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <Button type="button" size="sm" onClick={onRetry} disabled={disabled} title={disabledReason}>
          {retrying ? <Loader2 className="h-4 w-4 animate-spin" /> : <RotateCcw className="h-4 w-4" />}
          {retrying ? "Retrying the import…" : "Retry import"}
        </Button>
        {retriedAt && !retrying ? (
          <p role="status" className="text-xs text-muted-foreground">
            Tried again {formatWhen(retriedAt)}: it {state === "failed" ? "failed" : "stopped"} again.
          </p>
        ) : null}
      </div>
    </div>
  );
}

/** A failed or interrupted import with Retry import, on its own: a provider's remote in project settings and a
 * launch link's dialog, whose `view` comes from their own query of the repository view, which the retry updates. */
export function RetryImportPanel({ projectId, view }: { projectId: string; view: ProjectRepositoryView }) {
  const [retrying, setRetrying] = useState(false);
  const [retriedAt, setRetriedAt] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const retry = async () => {
    if (retrying) return;
    setRetrying(true);
    setError(null);
    try {
      const next = (await client.retryProjectRepositoryImport({ params: { projectId }, body: {} })).payload;
      queryClient.setQueryData<{ payload: ProjectRepositoryView }>(repositoryViewQueryKey(projectId), (old) => (old ? { ...old, payload: next } : old));
      setRetriedAt(retryImportOutcome(next, view.initialized).retriedAt);
      void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      void queryClient.invalidateQueries({ queryKey: ["getProject"] });
    } catch (cause) {
      setError(apiErrorMessage(cause, "The retry failed. Try again."));
    } finally {
      void queryClient.invalidateQueries({ queryKey: repositoryViewQueryKey(projectId) });
      setRetrying(false);
    }
  };
  return (
    <div className="space-y-2">
      <ImportProblem
        view={view}
        retrying={retrying}
        disabled={retrying}
        onRetry={() => void retry()}
        retriedAt={retriedAt}
      />
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** What Import repository's answer says, when the remote's state doesn't say it alone: connected. Running, the import
 * step's progress says it; failed, its reason. `hadHistory`: whether the project had branches before (a remote added to
 * a project with history is only recorded). */
export function importOutcome(next: ProjectRepositoryView, hadHistory: boolean): string | null {
  if (importStateOf(next) !== "connected") return null;
  return hadHistory ? `${PRODUCT_NAME} recorded the remote.` : "The repository is imported.";
}

/**
 * The step after Check access in an SSH or HTTPS remote's setup: Import repository
 * once the latest check read the repository (`importReadyOf`), then the import's progress while it runs, and why it
 * failed or stopped, with Retry import. Nothing before a check reads the repository (Check access comes first),
 * nor once the remote is connected. A project with history only records the remote: Connect remote. The caller runs
 * the requests (importProjectRepository, retryProjectRepositoryImport) with its other actions; `busy` names the one
 * that runs.
 */
export function ImportStep({ view, busy, disabled, disabledReason, onImport, onRetry, retriedAt }: {
  view: ProjectRepositoryView;
  busy: "import" | "retry" | null;
  disabled: boolean;
  disabledReason?: string;
  onImport: () => void;
  onRetry: () => void;
  retriedAt?: string | null;
}) {
  const state = importStateOf(view);
  const ready = importReadyOf(view);
  if (state === null || state === "connected" || (state === "waiting" && !ready && busy !== "import")) return null;
  const records = view.initialized;
  return (
    <section className="space-y-2">
      <SubsectionTitle icon={records ? Link2 : Download}>{records ? "Connect" : "Import"}</SubsectionTitle>
      {state === "running" ? (
        <p role="status" className="flex items-center gap-2 text-xs">
          <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" />
          {records ? `${PRODUCT_NAME} is recording the remote. The project keeps its branches and history.` : importingLine(view)}
        </p>
      ) : state === "failed" || state === "interrupted" ? (
        <ImportProblem view={view} retrying={busy === "retry"} disabled={disabled} disabledReason={disabledReason} onRetry={onRetry} retriedAt={retriedAt} />
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-muted-foreground">
            {records
              ? `${PRODUCT_NAME} can read the repository: connect it to record it as the project's remote. The project keeps its branches and history.`
              : `${PRODUCT_NAME} can read the repository: import it to give the project its history, starting with the repository's default branch. Your workers receive it the next time they synchronize.`}
          </p>
          <Button type="button" size="sm" onClick={onImport} disabled={disabled} title={disabledReason}>
            {busy === "import" ? <Loader2 className="h-4 w-4 animate-spin" /> : records ? <Link2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
            {busy === "import" ? (records ? "Connecting…" : "Importing…") : records ? "Connect remote" : "Import repository"}
          </Button>
        </div>
      )}
    </section>
  );
}

/** Import repository on its own (`ImportStep`'s button) for a remote ready for it (`importReadyOf`): New Chat's notice
 * for a project without history and a launch link's dialog, whose `view` comes from their own query of the repository
 * view, which the import updates; its progress and outcome then show there as the view follows. */
export function ImportRepositoryPanel({ projectId, view }: { projectId: string; view: ProjectRepositoryView }) {
  const [importing, setImporting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const start = async () => {
    if (importing) return;
    setImporting(true);
    setError(null);
    try {
      const next = (await client.importProjectRepository({ params: { projectId }, body: {} })).payload;
      queryClient.setQueryData<{ payload: ProjectRepositoryView }>(repositoryViewQueryKey(projectId), (old) => (old ? { ...old, payload: next } : old));
      void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
      void queryClient.invalidateQueries({ queryKey: ["getProject"] });
    } catch (cause) {
      setError(apiErrorMessage(cause, "The import didn't start. Try again."));
    } finally {
      void queryClient.invalidateQueries({ queryKey: repositoryViewQueryKey(projectId) });
      setImporting(false);
    }
  };
  const records = view.initialized;
  return (
    <div className="space-y-2">
      <Button type="button" size="sm" onClick={() => void start()} disabled={importing}>
        {importing ? <Loader2 className="h-4 w-4 animate-spin" /> : records ? <Link2 className="h-4 w-4" /> : <Download className="h-4 w-4" />}
        {importing ? (records ? "Connecting…" : "Importing…") : records ? "Connect remote" : "Import repository"}
      </Button>
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
    </div>
  );
}

/** Where the account's keys are set up: Settings → Git, or a team's Workers page, which has keys but no host aliases or
 * pinned host keys: those are only named there. */
function GitHostsLink({ children, anchor = "git-hosts" }: { children?: ReactNode; anchor?: string }) {
  const { team } = useAccount();
  const className = "text-primary underline-offset-4 hover:underline";
  if (team)
    return anchor === "git-hosts" ? (
      <AppLink href={`${teamWorkersPath(team.slug)}#${anchor}`} className={className}>
        {children ?? `${team.name}'s SSH keys`}
      </AppLink>
    ) : (
      <>{children}</>
    );
  return (
    <Link to={APP_ROUTE_PATHS.settingsGit} hash={anchor} className={className}>
      {children ?? "Settings → Git"}
    </Link>
  );
}

/** What a host's key is called: the user's account key, or the key of the team whose project it is. */
const keyWords = (team: AccountTeam | null) =>
  team
    ? { key: `${team.name}'s key`, start: `${team.name}'s key`, none: `${team.name} has no key`, use: `Use ${team.name}'s key`, actsAs: "the account that has it" }
    : { key: "your account key", start: "Your account key", none: "You have no account key", use: "Use account key", actsAs: "your account" };

/** How an address r5d connects to reads: `host`, `host:port`, or `[IPv6]:port`. */
export const sshConnectLabel = (connect: { host: string; port: number }) => {
  const host = connect.host.includes(":") ? `[${connect.host}]` : connect.host;
  return connect.port === 22 ? host : `${host}:${connect.port}`;
};

// ---------------------------------------------------------------- changing the URL

/** A remote's URL in its setup panel, with Edit URL while its import hasn't started: a mistyped host, port, user or
 * path is changed in place (setProjectRepositoryUrl), keeping the project's key or token. */
export function RemoteUrl({ url, onEdit, disabled }: { url: string; onEdit?: () => void; disabled?: boolean }) {
  return (
    <div className="flex items-start justify-between gap-2">
      <p className="min-w-0 break-all font-mono text-sm">{url}</p>
      {onEdit ? (
        <Button
          type="button"
          variant="outline"
          size="sm"
          className="shrink-0 bg-background"
          onClick={onEdit}
          disabled={disabled}
          title="Change the URL, for example a mistyped host or path"
        >
          <Pencil className="h-4 w-4" />
          Edit URL
        </Button>
      ) : null}
    </div>
  );
}

/** The form that changes a remote's URL in place: the transport's URL field and what changing it does (`children`),
 * why the last save was refused (`error`), then Save and Cancel (also Escape, and Back on a phone). */
export function RemoteUrlForm({ children, canSave, saving, saveLabel, savingLabel, error, disabled, onSave, onCancel }: {
  children: ReactNode;
  canSave: boolean;
  saving: boolean;
  saveLabel: string;
  savingLabel: string;
  error: string | null;
  disabled: boolean;
  onSave: () => void;
  onCancel: () => void;
}) {
  useBackCloses(true, () => {
    if (!saving) onCancel();
  });
  return (
    <form
      className="space-y-3"
      aria-label="Change the remote's URL"
      onSubmit={(event) => {
        event.preventDefault();
        if (canSave && !disabled) onSave();
      }}
      onKeyDown={(event) => {
        if (event.key === "Escape" && !saving) {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      {children}
      {error ? (
        <p role="alert" className="text-xs text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={disabled || !canSave}>
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Check className="h-4 w-4" />}
          {saving ? savingLabel : saveLabel}
        </Button>
        <Button type="button" size="sm" variant="outline" className="bg-background" disabled={saving} onClick={onCancel}>
          <X className="h-4 w-4" />
          Cancel
        </Button>
      </div>
    </form>
  );
}

/** What a saved URL of an SSH remote being set up leaves to do: confirm the new host's key, add the deploy key
 * generated for a host without an account key, then Check access. */
function sshUrlSavedNotice(next: ProjectRepositoryView, keyBefore: SshKeyKind | null, words: ReturnType<typeof keyWords>): string {
  const ssh = next.ssh;
  if (!ssh) return "The URL is saved.";
  const host = hostLabel(ssh.host, ssh.port);
  const pinned = ssh.hostKey.source !== null && ssh.hostKey.fingerprints.length > 0;
  const confirm = !pinned && ssh.hostKey.observed ? "confirm its host key, " : "";
  if (keyBefore === "account" && ssh.keyKind === "deploy")
    return `The URL is saved. ${words.none} for ${host}, so ${PRODUCT_NAME} generated a deploy key for this project: add its public key to the repository on ${host}, ${confirm}then Check access.`;
  return confirm ? `The URL is saved: ${confirm}then Check access.` : "The URL is saved: Check access to try it.";
}

// ---------------------------------------------------------------- the setup panel

type Busy = "check" | "import" | "deploy" | "account" | "cancel" | "retry" | "url" | null;

/**
 * A project's SSH remote: its host key, the key it uses, Check access, key
 * replacement, and the import: once a Check access reads the repository,
 * Import repository starts it (a check never does), then its progress, and
 * Retry import when it failed or stopped before it finished. Until the import
 * has started, its URL can be changed in place.
 */
export function SshRemoteSetup({ projectId }: { projectId: string }) {
  const { team } = useAccount();
  const words = keyWords(team);
  const pollUntil = useRef(0);
  const [busy, setBusy] = useState<Busy>(null);
  const busyRef = useRef(false);
  const [feedback, setFeedback] = useState<{ kind: "error" | "notice"; text: string } | null>(null);
  const [retriedAt, setRetriedAt] = useState<string | null>(null);
  const [reminders, setReminders] = useState<Reminder[]>([]);
  const [editingUrl, setEditingUrl] = useState(false);
  const urlDraft = useSshRemoteDraft({ remoteKept: true });
  const queryKey = repositoryViewQueryKey(projectId);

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
  const ssh = view?.ssh ?? null;

  const refetch = () => query.refetch();
  const refreshRelated = () => {
    void queryClient.invalidateQueries({ queryKey: ["getProjects"] });
    void queryClient.invalidateQueries({ queryKey: ["getProject"] });
    void queryClient.invalidateQueries({ queryKey: ["listGitHosts"] });
  };

  const run = async (action: Exclude<Busy, null>, request: () => Promise<ProjectRepositoryView>, success?: (next: ProjectRepositoryView) => string | null) => {
    if (busyRef.current) return false;
    busyRef.current = true;
    const previous = ssh;
    setBusy(action);
    setFeedback(null);
    setRetriedAt(null);
    try {
      const next = await request();
      queryClient.setQueryData<{ payload: ProjectRepositoryView }>(queryKey, (old) => (old ? { ...old, payload: next } : old));
      pollUntil.current = Date.now() + POLL_AFTER_ACTION_MS;
      const dropped = droppedDeployKeyReminders(previous, next.ssh);
      if (dropped.length) setReminders((current) => [...current.filter((item) => !dropped.some((drop) => drop.id === item.id)), ...dropped]);
      const message = success?.(next) ?? null;
      if (message) setFeedback({ kind: "notice", text: message });
      refreshRelated();
      void refetch();
      return true;
    } catch (cause) {
      const code = apiErrorCode(cause);
      const message = apiErrorMessage(cause, "The request failed. Try again.");
      setFeedback({
        kind: "error",
        text:
          code === "host_key_unconfirmed"
            ? withNextStep(message, `Review the host key fingerprint above and confirm it, then ${action === "import" ? "import the repository" : "Check access"} again.`)
            : // Check access reads only a host key not pinned yet: the remote still waits for access, so Edit URL is offered.
              code === "host_unreachable"
              ? withNextStep(message, "If the URL names the wrong host or port, correct it with Edit URL.")
              : message,
      });
      // A refused check may have read the host key, or the remote may have changed.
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
  if (!connection || connection.provider !== "ssh") return null;
  if (!ssh) {
    return <p className="text-sm text-destructive">The project's remote {connection.url} is not an SSH URL {PRODUCT_NAME} can use. Remove it and add it again.</p>;
  }

  const host = hostLabel(ssh.host, ssh.port);
  const state = importStateOf(view);
  // A check read the repository: Import repository is the next step.
  const ready = importReadyOf(view);
  // An import has started: it runs, or stopped before it finished and waits for Retry import.
  const importing = state === "running" || state === "interrupted";
  const settingUp = connection.status !== "active";
  const actionsDisabled = busy !== null;
  const accountKey = ssh.accountKey;
  const check = ssh.accessCheck;
  const previousPending = ssh.pendingDeployKey;

  const checkAccess = () =>
    run("check", async () => (await client.checkProjectRepositoryAccess({ params: { projectId }, body: {} })).payload, (next) => {
      const result = next.ssh?.accessCheck;
      if (!result?.read.ok) return null;
      // A check starts no import: the import step appears under Access with Import repository, which says so itself.
      if (importReadyOf(next)) return null;
      if (previousPending && !next.ssh?.pendingDeployKey) return `The new deploy key works: ${PRODUCT_NAME} uses it from now on.`;
      return null;
    });
  const importRepository = () =>
    run("import", async () => (await client.importProjectRepository({ params: { projectId }, body: {} })).payload, (next) => importOutcome(next, view.initialized));
  const setKey = (kind: SshKeyKind) =>
    run(kind, async () => (await client.setProjectRepositorySshKey({ params: { projectId }, body: { kind } })).payload, (next) => {
      if (kind === "account") return `This remote now uses ${words.key} for ${host}.`;
      if (next.ssh?.pendingDeployKey) return `Add the new public key to the repository on ${host}, then Check access. ${PRODUCT_NAME} switches to it once Check access succeeds with it.`;
      return `${PRODUCT_NAME} generated a deploy key for this project. Add its public key to the repository on ${host}, then Check access.`;
    });
  const cancelReplacement = () =>
    run("cancel", async () => (await client.cancelProjectRepositorySshKey({ params: { projectId } })).payload, () => "The replacement deploy key was discarded.");
  const retryImport = () =>
    run("retry", async () => (await client.retryProjectRepositoryImport({ params: { projectId }, body: {} })).payload, (next) => {
      const outcome = retryImportOutcome(next, view.initialized);
      setRetriedAt(outcome.retriedAt);
      return outcome.notice;
    });

  // Until the import has started, a mistyped URL is changed in place, keeping the project's key.
  const urlEditable = state === "waiting";
  const showUrlForm = editingUrl && urlEditable;
  const editUrl = () => {
    urlDraft.setUrl(connection.url);
    setFeedback(null);
    setEditingUrl(true);
  };
  const cancelUrl = () => {
    setEditingUrl(false);
    setFeedback(null);
  };
  const saveUrl = async () => {
    const url = urlDraft.url.trim(), keyBefore = ssh.keyKind;
    if (await run("url", async () => (await client.setProjectRepositoryUrl({ params: { projectId }, body: { url } })).payload, (next) => sshUrlSavedNotice(next, keyBefore, words)))
      setEditingUrl(false);
  };
  const draftRemote = showUrlForm && urlDraft.ready ? urlDraft.remote : null;
  const draftHost = draftRemote ? hostLabel(draftRemote.host, draftRemote.port) : null;
  // What the new URL's host means for the key: a deploy key stays the project's; an account key is the host's own.
  const keyNote =
    !draftRemote || (draftRemote.host === ssh.host && draftRemote.port === ssh.port)
      ? null
      : ssh.keyKind === "deploy"
        ? `The deploy key stays the same: if it isn't on the repository at ${draftHost} yet, add it there.`
        : ssh.keyKind === "account"
          ? urlDraft.accountHost
            ? `The remote uses ${words.key} for ${draftHost}.`
            : `${words.none} for ${draftHost}, so ${PRODUCT_NAME} generates a deploy key for this project, for you to add to the repository there.`
          : null;

  const spinner = (action: Busy) => (busy === action ? <Loader2 className="h-4 w-4 animate-spin" /> : null);

  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere] [&_button]:min-h-11 md:[&_button]:min-h-8">
      <div className="space-y-2 rounded-md bg-muted p-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">SSH remote</p>
          <ConnectionStatus view={view} />
        </div>
        {showUrlForm ? (
          <RemoteUrlForm
            canSave={urlDraft.ready && urlDraft.url.trim() !== connection.url}
            saving={busy === "url"}
            saveLabel="Save URL"
            savingLabel="Saving…"
            error={feedback?.kind === "error" ? feedback.text : null}
            disabled={actionsDisabled}
            onSave={() => void saveUrl()}
            onCancel={cancelUrl}
          >
            <SshRemoteUrlField draft={urlDraft} idPrefix={`${projectId}-edit`} disabled={busy === "url"} autoFocus />
            {keyNote ? <p className="text-xs text-muted-foreground">{keyNote}</p> : null}
          </RemoteUrlForm>
        ) : (
          <>
            <RemoteUrl url={connection.url} onEdit={urlEditable ? editUrl : undefined} disabled={actionsDisabled} />
            <p className="text-xs text-muted-foreground">
              Host <span className="font-mono text-foreground">{host}</span> · repository <span className="font-mono text-foreground">{ssh.path}</span>
              {connection.status === "active" ? <> · default branch <span className="font-mono text-foreground">{connection.defaultBranch}</span></> : null}
            </p>
            {ssh.connect ? (
              <p className="text-xs text-muted-foreground">
                {PRODUCT_NAME} connects to <span className="font-mono text-foreground">{sshConnectLabel(ssh.connect)}</span> for {host}: its{" "}
                <GitHostsLink anchor="ssh-host-aliases">host alias</GitHostsLink>.
              </p>
            ) : null}
          </>
        )}
        {/* The import's progress and problems show in its own step, below Access. */}
        {state === "waiting" && !ready && !showUrlForm ? (
          <p className="text-xs text-muted-foreground">
            {ssh.keyKind === "account" ? "Confirm the host key if asked, then Check access." : "Add the key on the host and confirm its host key, then Check access."}{" "}
            {view.initialized
              ? `Once ${PRODUCT_NAME} can read the repository, connect it: the project keeps its history.`
              : `Once ${PRODUCT_NAME} can read the repository, import it.`}
          </p>
        ) : null}
      </div>

      <section className="space-y-2">
        <SubsectionTitle icon={ShieldCheck}>Host key</SubsectionTitle>
        <HostKeyPanel hostKey={ssh.hostKey} onChanged={() => refetch()} />
        {ssh.hostKey.source === "confirmed" ? (
          <p className="text-xs text-muted-foreground">
            {team ? (
              <>{team.name} pins this key for every remote on {host}.</>
            ) : (
              <>
                Your account pins this key for every remote on {host}. You can remove it in{" "}
                <GitHostsLink anchor="ssh-host-keys">Settings → Git, under SSH host keys</GitHostsLink>.
              </>
            )}
          </p>
        ) : null}
      </section>

      <section className="space-y-3">
        <SubsectionTitle icon={KeyRound}>Key</SubsectionTitle>
        {ssh.keyKind === "deploy" ? (
          ssh.deployKey ? (
            <>
              <PublicKeyBox sshKey={ssh.deployKey} label={`Deploy key for this repository`} />
              {settingUp ? (
                <DeployKeyInstructions host={host} />
              ) : (
                <details className="text-xs">
                  <summary className="cursor-pointer text-muted-foreground">Where to add a deploy key</summary>
                  <div className="mt-2">
                    <DeployKeyInstructions host={host} />
                  </div>
                </details>
              )}
              <p className="text-xs text-muted-foreground">
                A deploy key reaches only this repository. {PRODUCT_NAME} keeps its private key encrypted and never shows it.
              </p>
            </>
          ) : (
            <p className="text-xs text-destructive">This remote's deploy key is missing. Generate a new one with Replace key.</p>
          )
        ) : ssh.keyKind === "account" ? (
          <div className="space-y-1 text-xs">
            <p>
              {accountKey ? (
                <>
                  Uses {words.key} for {host} (<span className="break-all font-mono">{accountKey.fingerprint}</span>).
                </>
              ) : (
                <>Uses {words.key} for {host}, which no longer exists.</>
              )}
            </p>
            <p className="text-muted-foreground">
              It acts as {words.actsAs} on {host}. Manage it in <GitHostsLink />.
            </p>
          </div>
        ) : (
          <div className="space-y-2 text-xs">
            <p>This remote has no key, so {PRODUCT_NAME} cannot reach it. Choose one:</p>
            <div className="flex flex-wrap gap-2">
              <Button type="button" size="sm" onClick={() => void setKey("deploy")} disabled={actionsDisabled}>
                {spinner("deploy") ?? <KeyRound className="h-4 w-4" />}
                Generate a deploy key
              </Button>
              {accountKey ? (
                <Button type="button" size="sm" variant="outline" onClick={() => void setKey("account")} disabled={actionsDisabled}>
                  {spinner("account")}
                  {words.use}
                </Button>
              ) : null}
            </div>
            {!accountKey ? (
              <p className="text-muted-foreground">
                To use one key for every repository on {host}, add {team ? "the host" : "an account key"} in <GitHostsLink />.
              </p>
            ) : null}
          </div>
        )}

        {ssh.pendingDeployKey ? (
          <div className="space-y-2 rounded-md border border-dashed p-3">
            <PublicKeyBox sshKey={ssh.pendingDeployKey} label="Replacement deploy key, waiting for Check access" />
            <DeployKeyInstructions host={host} />
            <p className="text-xs text-muted-foreground">
              {PRODUCT_NAME} switches to this key once Check access succeeds with it. The old key keeps working on the host until you remove it there.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => void cancelReplacement()} disabled={actionsDisabled}>
              {spinner("cancel") ?? <X className="h-4 w-4" />}
              Cancel replacement
            </Button>
          </div>
        ) : null}

        {ssh.keyKind !== null ? (
          <div className="flex flex-wrap gap-2">
            {ssh.keyKind === "deploy" && !ssh.pendingDeployKey ? (
              <Button type="button" size="sm" variant="outline" onClick={() => void setKey("deploy")} disabled={actionsDisabled}>
                {spinner("deploy") ?? <RefreshCw className="h-4 w-4" />}
                Replace key
              </Button>
            ) : null}
            {accountKey && ssh.keyKind !== "account" ? (
              <Button type="button" size="sm" variant="outline" onClick={() => void setKey("account")} disabled={actionsDisabled}>
                {spinner("account") ?? <KeyRound className="h-4 w-4" />}
                {words.use}
              </Button>
            ) : null}
            {ssh.keyKind === "account" && !ssh.pendingDeployKey ? (
              <Button type="button" size="sm" variant="outline" onClick={() => void setKey("deploy")} disabled={actionsDisabled}>
                {spinner("deploy") ?? <KeyRound className="h-4 w-4" />}
                Use a deploy key instead
              </Button>
            ) : null}
          </div>
        ) : null}
        {accountKey && ssh.keyKind === "deploy" ? (
          <p className="text-xs text-muted-foreground">
            {words.start} for {host} ({accountKey.fingerprint}) can be used instead; it acts as {words.actsAs} there. Switching deletes this project's
            deploy key.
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
              variant={(settingUp && !ready && state !== "failed" && state !== "interrupted") || ssh.pendingDeployKey ? "default" : "outline"}
              onClick={() => void checkAccess()}
              disabled={actionsDisabled || importing || showUrlForm || (ssh.keyKind === null && !ssh.pendingDeployKey)}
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
            <p className="pt-1 text-xs text-muted-foreground">
              Checked {formatWhen(check.checkedAt)}
              {check.keyFingerprint ? (
                <>
                  {" "}
                  with key <span className="break-all font-mono">{check.keyFingerprint}</span>
                </>
              ) : null}
            </p>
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

      <ReminderList reminders={reminders} onDismiss={(id) => setReminders((current) => current.filter((item) => item.id !== id))} />
      {/* The URL form shows its own refusal. */}
      {feedback && !(showUrlForm && feedback.kind === "error") ? (
        <p role={feedback.kind === "error" ? "alert" : "status"} className={cn("text-xs", feedback.kind === "error" ? "text-destructive" : "text-muted-foreground")}>
          {feedback.text}
        </p>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- remote URL form

export type SshRemoteDraft = {
  url: string;
  setUrl: (url: string) => void;
  remote: SshRemote | null;
  problem: string | null;
  /** The user's account key for the remote's host and port, if any. */
  accountHost: GitHostView | null;
  /** Where r5d connects for the remote's host when it has an alias (Settings → Git, SSH host aliases). */
  connect: { host: string; port: number } | null;
  key: SshKeyKind;
  setKey: (key: SshKeyKind) => void;
  /** Whether the draft can be submitted. */
  ready: boolean;
};

/** An SSH remote URL being entered, and the key it will use: the account key for its host when there is one, unless the user picks a deploy key.
 * A host whose repositories go through a provider the account is connected to (github.com with the GitHub grant) is refused.
 * `remoteKept`: the URL of an existing SSH remote being changed, which stays an SSH remote. */
export function useSshRemoteDraft(options: { remoteKept?: boolean } = {}): SshRemoteDraft {
  const remoteKept = options.remoteKept ?? false;
  const [url, setUrl] = useState("");
  const [choice, setChoice] = useState<SshKeyKind | null>(null);
  const providers = useGitProviders();
  const { claimedHosts } = providers;
  const httpsOffered = offersProvider(providers, "https");
  const { remote, problem } = useMemo(() => parseSshRemoteInput(url, claimedHosts, httpsOffered, remoteKept), [url, claimedHosts, httpsOffered, remoteKept]);
  const { api: accountApi, key: accountKey } = useAccount();
  const hostsQuery = accountApi.listGitHosts.useQuery({ queryKey: accountKey(["listGitHosts"]), queryData: {} });
  const accountHost =
    remote && !problem ? (hostsQuery.data?.payload.hosts.find((host) => host.host === remote.host && host.port === remote.port) ?? null) : null;
  const aliasesQuery = accountApi.listGitHostAliases.useQuery({ queryKey: accountKey(["listGitHostAliases"]), queryData: {} });
  const alias = remote && !problem ? aliasesQuery.data?.payload.aliases.find((entry) => entry.host === remote.host && entry.port === remote.port) : undefined;
  const connect = alias ? { host: alias.hostName, port: alias.hostPort } : null;
  const key: SshKeyKind = accountHost ? (choice ?? "account") : "deploy";
  return { url, setUrl, remote, problem, accountHost, connect, key, setKey: setChoice, ready: Boolean(remote && !problem) };
}

/** An SSH remote URL input with its parsed host, path and user, and where r5d connects for the host. */
export function SshRemoteUrlField({ draft, idPrefix, disabled, autoFocus }: { draft: SshRemoteDraft; idPrefix: string; disabled?: boolean; autoFocus?: boolean }) {
  const { problem } = draft;
  // A team's own project reaches github.com this way too: no person's connection is offered there.
  const { team } = useAccount();
  const remote = problem ? null : draft.remote;
  const host = remote ? hostLabel(remote.host, remote.port) : "";
  return (
    <div className="grid min-w-0 gap-2">
      <Label htmlFor={`${idPrefix}-ssh-url`} className="text-xs font-medium text-muted-foreground">
        SSH remote URL
      </Label>
      <Input
        id={`${idPrefix}-ssh-url`}
        value={draft.url}
        onChange={(event) => draft.setUrl(event.target.value)}
        placeholder={team ? "git@github.com:owner/repo.git" : SSH_URL_EXAMPLE}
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
              {remote.user ? (
                <>
                  {" "}
                  · user <span className="font-mono text-foreground">{remote.user}</span>
                </>
              ) : null}
            </>
          ) : (
            <>
              <span className="font-mono">git@host:group/repo.git</span> or <span className="font-mono">ssh://git@host:port/group/repo.git</span>, on{" "}
              {team ? "GitHub, GitLab" : "GitLab, Gitea, Forgejo"} or any other git host.
            </>
          ))}
      </p>
      {remote ? (
        <p className="text-xs text-muted-foreground">
          {draft.connect ? (
            <>
              {PRODUCT_NAME} connects to <span className="font-mono text-foreground">{sshConnectLabel(draft.connect)}</span> for {host}: its{" "}
              <GitHostsLink anchor="ssh-host-aliases">host alias</GitHostsLink>.
            </>
          ) : team ? null : (
            <>
              If {host} is reached at another address or port than its name (HostName and Port in ~/.ssh/config), add an{" "}
              <GitHostsLink anchor="ssh-host-aliases">SSH host alias</GitHostsLink> for it first.
            </>
          )}
        </p>
      ) : null}
    </div>
  );
}

/** The SSH remote URL input with its parsed host and path, and the key choice. */
export function SshRemoteFields({ draft, idPrefix, disabled }: { draft: SshRemoteDraft; idPrefix: string; disabled?: boolean }) {
  const { team } = useAccount();
  const words = keyWords(team);
  const { remote, problem, accountHost } = draft;
  const host = remote ? hostLabel(remote.host, remote.port) : "";
  return (
    <div className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <SshRemoteUrlField draft={draft} idPrefix={idPrefix} disabled={disabled} />

      {remote && !problem ? (
        <div className="grid gap-2">
          <p className="text-xs font-medium text-muted-foreground">Key</p>
          {accountHost ? (
            <RadioGroup value={draft.key} onValueChange={(value) => draft.setKey(value as SshKeyKind)} disabled={disabled} className="gap-2">
              <label
                htmlFor={`${idPrefix}-key-account`}
                className={cn("flex cursor-pointer items-start gap-3 rounded-md border p-3", draft.key === "account" && "border-primary/60 bg-primary/5")}
              >
                <RadioGroupItem id={`${idPrefix}-key-account`} value="account" className="mt-0.5" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm">
                    Use {words.key} for {host} (<span className="break-all font-mono text-xs">{accountHost.key.fingerprint}</span>)
                  </span>
                  <span className="block text-xs text-muted-foreground">
                    No key step: it acts as {words.actsAs} on {host}, with access to every repository {team ? "that account" : "you"} can reach there. Check access confirms it reads
                    this one.
                  </span>
                </span>
              </label>
              <label
                htmlFor={`${idPrefix}-key-deploy`}
                className={cn("flex cursor-pointer items-start gap-3 rounded-md border p-3", draft.key === "deploy" && "border-primary/60 bg-primary/5")}
              >
                <RadioGroupItem id={`${idPrefix}-key-deploy`} value="deploy" className="mt-0.5" />
                <span className="min-w-0 space-y-0.5">
                  <span className="block text-sm">Generate a deploy key for this project</span>
                  <span className="block text-xs text-muted-foreground">
                    Reaches only this repository. {PRODUCT_NAME} shows its public key for you to add to the repository on {host}.
                  </span>
                </span>
              </label>
            </RadioGroup>
          ) : (
            <div className="space-y-1 rounded-md border p-3 text-xs text-muted-foreground">
              <p>
                <span className="font-medium text-foreground">Deploy key.</span> {PRODUCT_NAME} generates a key pair for this project and shows its public key for
                you to add to the repository on {host}. It reaches only this repository.
              </p>
              <p>
                To use one key for every repository on {host}, add {team ? "the host" : "an account key"} in <GitHostsLink /> first.
              </p>
            </div>
          )}
        </div>
      ) : null}
    </div>
  );
}

// ---------------------------------------------------------------- project deletion

/** The deploy key reminder in a project's delete confirmation, and an HTTPS remote's token reminder. */
export function ProjectDeletionRemoteNotice({ projectId, enabled }: { projectId: string; enabled: boolean }) {
  const query = api.getProjectRepoConnection.useQuery({
    queryKey: repositoryViewQueryKey(projectId),
    queryData: { params: { projectId } },
    enabled,
  });
  const ssh = query.data?.payload.ssh ?? null;
  const https = query.data?.payload.https ?? null;
  const keys = [ssh?.deployKey, ssh?.pendingDeployKey].filter((key): key is GitSshKeyView => Boolean(key));
  if (https?.credential?.source === "project") {
    const host = https.port === 443 ? https.host : `${https.host}:${https.port}`;
    return (
      <div role="note" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
        <KeyRound aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
        <p className="min-w-0">{PRODUCT_NAME} deletes the access token it keeps for this project's remote. If nothing else uses it, revoke it on {host} too.</p>
      </div>
    );
  }
  if (!ssh || !keys.length) return null;
  const host = hostLabel(ssh.host, ssh.port);
  return (
    <div role="note" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 p-3 text-sm">
      <KeyRound aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-amber-700 dark:text-amber-300" />
      <div className="min-w-0 space-y-1">
        <p>{PRODUCT_NAME} deletes the private key of this project's deploy key. Remove the deploy key from the repository on {host} too:</p>
        <ul className="space-y-0.5">
          {keys.map((key) => (
            <li key={key.id} className="break-all font-mono text-xs">
              {key.fingerprint}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
