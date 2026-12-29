/**
 * Settings → Git → Git hosts: account SSH keys, one r5d-generated
 * key per git host and port that acts as the user there, for every project from
 * that host without its own deploy key and for agents' git commands anywhere.
 *
 * Hosts are compact rows with a ⋯ menu; a row opens its details (public key,
 * host key, projects, Check access) in a sheet, and Add host opens in a sheet.
 */
import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { Link } from "@richie-router/react";
import { KeyRound, Loader2, Plus, RefreshCw, ShieldAlert, Trash2, X } from "lucide-react";
import { isErrorResponse, queryClient } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
import { APP_ROUTE_PATHS } from "@/app/route-paths";
import {
  CompactList,
  EmptyState,
  ErrorState,
  formatDateTime,
  formatRelativeTime,
  ListRow,
  LoadingState,
  MoreDetails,
  ResponsiveSheet,
  RowMenu,
  SettingsSection,
  StatusBadge,
  TOUCH_BUTTON,
  TOUCH_ICON_BUTTON,
  useConfirm,
  type StatusTone,
} from "@/app/settings/settings-ui";
import { AccessRow, AccountKeyInstructions, HostKeyPanel, PublicKeyBox, sshConnectLabel } from "./SshRemoteSetup";
import { formatWhen, hostLabel, withNextStep, type GitHostCheck, type GitHostView } from "./ssh-remote-helpers";
import { useGitProviders } from "@/app/git-providers/git-providers";
import type { GitProviderDescriptor } from "../../../shared/git-providers";
import { apiErrorCode, apiErrorMessage } from "@/api/api-error";
import { PRODUCT_NAME } from "@/app/product-name";

const GIT_HOSTS_QUERY_KEY = ["listGitHosts"];
const refreshHosts = () => queryClient.invalidateQueries({ queryKey: GIT_HOSTS_QUERY_KEY });
const labelOf = (host: Pick<GitHostView, "host" | "port">) => hostLabel(host.host, host.port);
const projectCount = (count: number) => (count === 0 ? "No projects" : count === 1 ? "1 project" : `${count} projects`);

/** A host the user entered: `host`, or `host:port` in the host field. A host whose repositories go through a provider
 * the account is connected to (github.com with the GitHub grant) is refused. */
function parseHostInput(hostValue: string, portValue: string, claimedHosts: ReadonlyMap<string, GitProviderDescriptor>): { host: string; port: number } | { problem: string } | null {
  let host = hostValue.trim().toLowerCase();
  if (!host) return null;
  let port = portValue.trim() ? Number(portValue.trim()) : 22;
  const withPort = /^([^:/@\s]+):(\d{1,5})$/.exec(host);
  if (withPort) {
    host = withPort[1]!;
    port = Number(withPort[2]);
  }
  if (/[\s/@:]/.test(host)) return { problem: "Enter only the host name, such as gitlab.company.com, and its port if it is not 22." };
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { problem: "The port must be a number from 1 to 65535." };
  const claimed = claimedHosts.get(host);
  if (claimed) return { problem: `${host} uses your ${claimed.name} connection; account keys are for other git hosts.` };
  return { host, port };
}

/** The amber warning of the add flow and each host's details. Everyone in a team has its keys on its workers. */
function AccountKeyWarning() {
  const { team } = useAccount();
  if (team)
    return (
      <Alert role="note" className="border-amber-600/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
        <ShieldAlert />
        <AlertTitle>Everyone in {team.name} can use this key</AlertTitle>
        <AlertDescription className="text-amber-900/90 dark:text-amber-200/90">
          It reaches every repository of the account you add it to. Add it to an account of the team&apos;s there, not to your own.
        </AlertDescription>
      </Alert>
    );
  return (
    <Alert role="note" className="border-amber-600/40 bg-amber-500/10 text-amber-900 dark:text-amber-200">
      <ShieldAlert />
      <AlertTitle>An account key acts as you on its host</AlertTitle>
      <AlertDescription className="text-amber-900/90 dark:text-amber-200/90">
        It can reach every repository your account there can reach. A project's deploy key reaches one repository and takes precedence over the
        account key, so use deploy keys where you want narrower access.
      </AlertDescription>
    </Alert>
  );
}

/** The host key's state as a badge: what the row shows and the details open with. */
function hostKeyStatus(hostKey: GitHostView["hostKey"]): { text: string; title: string; tone: StatusTone } {
  if (hostKey.observed && hostKey.source) return { text: "Host key changed", title: "The host presented a different key than the pinned one: confirm it", tone: "error" };
  if (hostKey.observed) return { text: "Confirm host key", title: "The host key needs confirmation", tone: "warn" };
  if (hostKey.source === "published") return { text: "Published host key", title: "The host's published host key is pinned", tone: "ok" };
  if (hostKey.source === "confirmed") return { text: "Host key confirmed", title: "You confirmed the pinned host key", tone: "ok" };
  return { text: "No host key", title: "No host key is pinned: Check access reads the key the host presents and asks you to confirm it", tone: "muted" };
}

function LastUsed({ value }: { value: string | null }) {
  const relative = formatRelativeTime(value);
  return relative ? <span title={formatDateTime(value)}>Last used {relative}</span> : <span>Never used</span>;
}

function AddHostSheet({ open, onOpenChange, onAdded }: { open: boolean; onOpenChange: (open: boolean) => void; onAdded: (host: GitHostView) => void }) {
  const { client } = useAccount();
  const [hostValue, setHostValue] = useState("");
  const [portValue, setPortValue] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const parsed = parseHostInput(hostValue, portValue, useGitProviders().claimedHosts);
  const problem = parsed && "problem" in parsed ? parsed.problem : null;

  const close = (next: boolean) => {
    if (!next) {
      setHostValue("");
      setPortValue("");
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!parsed || "problem" in parsed || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.addGitHost({ body: { host: parsed.host, port: parsed.port } });
      await refreshHosts();
      close(false);
      onAdded(payload);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not add the host."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title="Add git host"
      description={`${PRODUCT_NAME} generates an Ed25519 key pair for this host and shows its public key, which you add to your user account there.`}
      dismissible={!busy}
      error={error}
      footer={
        <>
          <Button type="button" variant="ghost" className={TOUCH_BUTTON} onClick={() => close(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="git-host-add-form" className={TOUCH_BUTTON} disabled={!parsed || Boolean(problem) || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            Add host
          </Button>
        </>
      }
    >
      <form
        id="git-host-add-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        <div className="grid gap-3 sm:grid-cols-[1fr_7rem]">
          <div className="grid gap-1.5">
            <Label htmlFor="git-host-name">Host</Label>
            <Input
              id="git-host-name"
              autoFocus
              value={hostValue}
              onChange={(event) => setHostValue(event.target.value)}
              placeholder="gitlab.company.com"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(problem)}
              aria-describedby="git-host-name-problem"
              className="h-11 font-mono text-sm md:h-9"
            />
          </div>
          <div className="grid gap-1.5">
            <Label htmlFor="git-host-port">SSH port</Label>
            <Input
              id="git-host-port"
              value={portValue}
              onChange={(event) => setPortValue(event.target.value)}
              placeholder="22"
              inputMode="numeric"
              disabled={busy}
              className="h-11 font-mono text-sm md:h-9"
            />
          </div>
        </div>
        <p id="git-host-name-problem" className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
          {problem ?? "Enter the host's name, with its SSH port if it is not 22."}
        </p>
        <AccountKeyWarning />
      </form>
    </ResponsiveSheet>
  );
}

type HostBusy = "check" | "replace" | "cancel" | "remove";
/** What a host's actions left behind: shown in its details, kept while the page is open. */
type HostUi = { busy: HostBusy | null; error: string | null; notice: string | null; check: GitHostCheck | null; repository: string };
const EMPTY_UI: HostUi = { busy: null, error: null, notice: null, check: null, repository: "" };

/** Projects, each linked to its settings, with its remote's URL. */
export function ProjectList({ projects }: { projects: GitHostView["projects"] }) {
  return (
    <ul className="space-y-0.5 text-xs">
      {projects.map((project) => (
        <li key={project.id} className="min-w-0">
          <Link to={APP_ROUTE_PATHS.projectSettings} params={{ projectId: project.id }} className="font-mono text-primary underline-offset-4 hover:underline">
            {project.slug}
          </Link>{" "}
          <span className="break-all text-muted-foreground">{project.url}</span>
        </li>
      ))}
    </ul>
  );
}

function DetailsSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2">
      <h3 className="text-xs font-medium text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

/** A host's details: today's card content, in a sheet. */
function GitHostDetails({
  host,
  ui,
  justAdded,
  onRepositoryChange,
  onCheck,
  onReplace,
  onCancelReplacement,
  onRemove,
}: {
  host: GitHostView;
  ui: HostUi;
  justAdded: boolean;
  onRepositoryChange: (value: string) => void;
  onCheck: () => void;
  onReplace: () => void;
  onCancelReplacement: () => void;
  onRemove: () => void;
}) {
  const label = labelOf(host);
  const busy = ui.busy;
  const check = ui.check;
  const hostKeyPending = host.hostKey.observed !== null || host.hostKey.source === null;
  const status = hostKeyStatus(host.hostKey);

  return (
    <div className="min-w-0 space-y-5">
      <div className="flex flex-wrap gap-2">
        <StatusBadge tone={status.tone} title={status.title}>
          {status.text}
        </StatusBadge>
        {host.pendingKey ? <StatusBadge tone="info">Replacement pending</StatusBadge> : null}
      </div>
      {ui.notice ? (
        <p role="status" className="rounded-md border bg-muted/40 p-3 text-sm">
          {ui.notice}
        </p>
      ) : null}
      {ui.error ? (
        <p role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive">
          {ui.error}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <Button
          type="button"
          size="sm"
          variant="outline"
          className={TOUCH_BUTTON}
          onClick={onReplace}
          disabled={busy !== null || Boolean(host.pendingKey)}
          title={host.pendingKey ? "A replacement key is waiting for Check access" : undefined}
        >
          {busy === "replace" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
          Replace key
        </Button>
        <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "text-destructive")} onClick={onRemove} disabled={busy !== null}>
          {busy === "remove" ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          Remove
        </Button>
      </div>

      <div className="space-y-2">
        <PublicKeyBox sshKey={host.key} label="Account key" />
        <details className="text-xs" open={justAdded}>
          <summary className={cn("flex cursor-pointer items-center text-muted-foreground", TOUCH_BUTTON)}>Where to add this key</summary>
          <div className="mt-2">
            <AccountKeyInstructions host={label} />
          </div>
        </details>
      </div>

      <AccountKeyWarning />

      {host.pendingKey ? (
        <div className="space-y-2 rounded-md border border-dashed p-3">
          <PublicKeyBox sshKey={host.pendingKey} label="Replacement key, waiting for Check access" />
          <AccountKeyInstructions host={label} />
          <p className="text-xs text-muted-foreground">
            Check access switches to it once {label} accepts it. The current key keeps working on {label} until you remove it from your account there.
          </p>
          <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} onClick={onCancelReplacement} disabled={busy !== null}>
            {busy === "cancel" ? <Loader2 className="size-4 animate-spin" /> : <X className="size-4" />}
            Cancel replacement
          </Button>
        </div>
      ) : null}

      <DetailsSection title="Host key">
        <HostKeyPanel hostKey={host.hostKey} onChanged={() => refreshHosts()} />
      </DetailsSection>

      <DetailsSection title="Projects using this key">
        {host.projects.length ? (
          <ProjectList projects={host.projects} />
        ) : (
          <p className="text-xs text-muted-foreground">
            None yet. Projects added from {label} use this key unless you give them a deploy key; agents' git commands use it anywhere.
          </p>
        )}
      </DetailsSection>

      <DetailsSection title="Check access">
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            onCheck();
          }}
        >
          <div className="grid min-w-[14rem] flex-1 gap-1">
            <Label htmlFor={`git-host-check-${label}`} className="text-xs text-muted-foreground">
              Repository (optional): path or SSH URL
            </Label>
            <Input
              id={`git-host-check-${label}`}
              value={ui.repository}
              onChange={(event) => onRepositoryChange(event.target.value)}
              placeholder="group/repo"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-11 font-mono text-sm md:h-8"
            />
          </div>
          <Button
            type="submit"
            size="sm"
            className={TOUCH_BUTTON}
            variant={host.pendingKey || hostKeyPending || !host.key.lastUsedAt ? "default" : "outline"}
            disabled={busy !== null}
          >
            {busy === "check" ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Check access
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">
          Connects to {label}
          {host.connect ? (
            <>
              {" "}
              at <span className="font-mono">{sshConnectLabel(host.connect)}</span>, its SSH host alias,
            </>
          ) : null}{" "}
          with {host.pendingKey ? "the replacement key" : "this key"}. With a repository, it also tests read access and write access
          (with a dry-run push, which changes nothing).
        </p>
        {check ? (
          <div className="space-y-1 rounded-md border p-3">
            <AccessRow label={`Sign-in to ${label}`} result={check.login} notTested="not tested" />
            {check.repository ? (
              <>
                <p className="pt-1 text-xs text-muted-foreground">
                  Repository <span className="break-all font-mono">{check.repository}</span>
                </p>
                <AccessRow label="Read" result={check.read} notTested="not tested" />
                <AccessRow label="Write" result={check.write} notTested="not tested (read access failed)" />
              </>
            ) : null}
            <p className="pt-1 text-xs text-muted-foreground">
              Checked {formatWhen(check.checkedAt)} with key <span className="break-all font-mono">{check.keyFingerprint}</span>
            </p>
          </div>
        ) : null}
      </DetailsSection>
    </div>
  );
}

/** One line for a toast about an access check: what was allowed, or what failed first. */
function announceCheck(label: string, check: GitHostCheck) {
  const results = [
    ["Sign-in", check.login],
    ["read", check.read],
    ["write", check.write],
  ] as const;
  const failed = results.find(([, result]) => result && !result.ok);
  if (failed) {
    toast.error(`Access to ${label} failed`, `${failed[0]}: ${failed[1]?.message ?? "refused"}`);
    return;
  }
  const allowed = results.filter(([, result]) => result?.ok).map(([name]) => name);
  toast(`Access to ${label} works`, { description: `${allowed.join(", ")} allowed${check.repository ? ` for ${check.repository}` : ""}.` });
}

/** Settings → Git → Git hosts. */
export function GitHostsSettings() {
  const { api, client, key, team } = useAccount();
  const hostsQuery = api.listGitHosts.useQuery({ queryKey: key(GIT_HOSTS_QUERY_KEY), queryData: {} });
  // A host reached through a provider connection (github.com with the GitHub grant) takes no account key.
  const claimed = [...useGitProviders().claimedHosts].map(([host, provider]) => ({ host, provider }));
  const hosts = hostsQuery.data?.payload.hosts ?? [];
  const loaded = Boolean(hostsQuery.data);
  const [adding, setAdding] = useState(false);
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState<string | null>(null);
  const [removed, setRemoved] = useState<Array<{ id: string; host: string; fingerprint: string | null }>>([]);
  const [ui, setUi] = useState<Record<string, HostUi>>({});
  const busyRef = useRef(new Set<string>());
  const { confirm, dialog } = useConfirm();
  const openHost = openLabel ? hosts.find((host) => labelOf(host) === openLabel) : undefined;

  // Links from project setup open the Git page at #git-hosts; scroll after the router's own scroll handling.
  useEffect(() => {
    if (!loaded || typeof window === "undefined" || window.location.hash !== "#git-hosts") return;
    const frame = window.requestAnimationFrame(() => document.getElementById("git-hosts")?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [loaded]);

  const patch = useCallback((label: string, next: Partial<HostUi>) => {
    setUi((current) => ({ ...current, [label]: { ...(current[label] ?? EMPTY_UI), ...next } }));
  }, []);

  /** One action per host at a time; the ref guards taps before the next render. */
  const begin = (label: string, action: HostBusy) => {
    if (busyRef.current.has(label)) return false;
    busyRef.current.add(label);
    patch(label, { busy: action, error: null, notice: null });
    return true;
  };
  const finish = (label: string) => {
    busyRef.current.delete(label);
    patch(label, { busy: null });
  };
  const fail = (label: string, title: string, message: string) => {
    patch(label, { error: message });
    toast.error(title, message);
  };

  const checkAccess = async (host: GitHostView) => {
    const label = labelOf(host);
    if (!begin(label, "check")) return;
    const pending = host.pendingKey;
    const previousFingerprint = host.key.fingerprint;
    const repository = (ui[label]?.repository ?? "").trim();
    try {
      const { payload } = await client.checkGitHostAccess({
        body: { host: host.host, port: host.port, ...(repository ? { repository } : {}) },
      });
      patch(label, { check: payload.check });
      if (pending && payload.check.login.ok && !payload.host.pendingKey) {
        const notice = `The new key works: ${PRODUCT_NAME} uses it from now on and deleted the previous key's private key. Remove the previous key ${previousFingerprint} from your account on ${label}.`;
        patch(label, { notice });
        toast.info(`${label} uses the new key`, notice);
      } else {
        announceCheck(label, payload.check);
      }
    } catch (cause) {
      const message = apiErrorMessage(cause, "Could not check access.");
      if (apiErrorCode(cause) === "host_key_unconfirmed") {
        // A step to take, not a failure: the details show the fingerprint to confirm, and the reminder leaves by itself
        // instead of staying over the page after the key is confirmed, as an error would.
        patch(label, { error: withNextStep(message, "Review the host key fingerprint below and confirm it, then Check access again.") });
        toast.info(`Confirm the host key of ${label}`, withNextStep(message, `Review its fingerprint in ${label}'s details and confirm it, then Check access again.`));
      } else fail(label, `Could not check access to ${label}`, message);
    } finally {
      await refreshHosts();
      finish(label);
    }
  };

  const replaceKey = async (host: GitHostView) => {
    const label = labelOf(host);
    if (!begin(label, "replace")) return;
    try {
      await client.replaceGitHostKey({ body: { host: host.host, port: host.port } });
      const notice = `Add the new public key to your account on ${label}, then Check access. ${PRODUCT_NAME} switches to it once the host accepts it.`;
      patch(label, { notice });
      toast.info(`New key for ${label}`, notice);
    } catch (cause) {
      fail(label, `Could not replace the key for ${label}`, apiErrorMessage(cause, "Could not replace the key."));
    } finally {
      await refreshHosts();
      finish(label);
    }
  };

  const cancelReplacement = async (host: GitHostView) => {
    const label = labelOf(host);
    if (!begin(label, "cancel")) return;
    try {
      await client.cancelGitHostKeyReplacement({ query: { host: host.host, port: host.port } });
      const notice = `The replacement key was discarded. ${PRODUCT_NAME} keeps using the current key for ${label}.`;
      patch(label, { notice });
      toast(notice);
    } catch (cause) {
      fail(label, `Could not discard the replacement key for ${label}`, apiErrorMessage(cause, "Could not discard the replacement key."));
    } finally {
      await refreshHosts();
      finish(label);
    }
  };

  /** Deletes the key; a 409 lists the projects that use it, and removing it anyway needs a second confirmation. */
  const deleteKey = async (host: GitHostView, force: boolean): Promise<{ error: string; projects: GitHostView["projects"] } | null> => {
    const label = labelOf(host);
    if (!begin(label, "remove")) return null;
    let removedKey = false;
    try {
      const { payload } = await client.deleteGitHost({
        query: { host: host.host, port: host.port, ...(force ? { confirm: "true" as const } : {}) },
      });
      removedKey = true;
      setOpenLabel((current) => (current === label ? null : current));
      setJustAdded((current) => (current === label ? null : current));
      setRemoved((current) => [...current, { id: `${label}:${payload.fingerprint ?? Date.now()}`, host: label, fingerprint: payload.fingerprint }]);
      toast(`Removed the account key for ${label}`, { description: "Delete its public key from your account there too." });
      await refreshHosts();
      void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection"] });
      return null;
    } catch (cause) {
      const projects = isErrorResponse(cause) && cause.status === 409 ? (cause.payload as { projects?: GitHostView["projects"] }).projects : undefined;
      if (Array.isArray(projects) && projects.length) return { error: apiErrorMessage(cause, "Projects use this key."), projects };
      fail(label, `Could not remove the key for ${label}`, apiErrorMessage(cause, "Could not remove the key."));
      return null;
    } finally {
      finish(label);
      // A host added again later starts without the removed key's check results.
      if (removedKey)
        setUi((current) => {
          const next = { ...current };
          delete next[label];
          return next;
        });
    }
  };

  const removeHost = async (host: GitHostView) => {
    const label = labelOf(host);
    if (busyRef.current.has(label)) return;
    const confirmed = await confirm({
      title: `Remove your account key for ${label}?`,
      description: <p>{PRODUCT_NAME} deletes its private key: agents' git commands and projects that use it can no longer reach {label} with it.</p>,
      confirmLabel: "Remove key",
      destructive: true,
    });
    if (!confirmed) return;
    const inUse = await deleteKey(host, false);
    if (!inUse) return;
    const anyway = await confirm({
      title: `Projects use the key for ${label}`,
      description: (
        <>
          <p className="font-medium text-destructive">{inUse.error}</p>
          <ProjectList projects={inUse.projects} />
          <p>
            These projects lose remote access (Pull, Push and agents' git commands to their remote) until each has another key, such as a deploy key set in
            its project settings.
          </p>
        </>
      ),
      confirmLabel: "Remove anyway",
      destructive: true,
    });
    if (anyway) await deleteKey(host, true);
  };

  return (
    <SettingsSection
      id="git-hosts"
      title={team ? "SSH keys" : "Git hosts"}
      description={
        team
          ? `For ${team.name}'s repositories on GitHub, GitLab or any other git host.`
          : claimed.length
          ? `Account SSH keys for git hosts other than ${claimed.map((entry) => entry.host).join(" and ")}, such as GitLab, Gitea or Forgejo.`
          : "Account SSH keys for git hosts, such as GitLab, Gitea or Forgejo."
      }
      docs={{ page: "platform/git-remotes", anchor: "git-hosts-account-keys" }}
      actions={
        <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={!loaded} onClick={() => setAdding(true)}>
          <Plus className="size-4" />
          Add host
        </Button>
      }
    >
      {team ? null : <MoreDetails summary="How account keys work">
        <p>
          {claimed.map((entry) => `${entry.host} uses your ${entry.provider.name} connection instead. `).join("")}{PRODUCT_NAME} generates one key per host; you add its public key to your
          user account there. Projects from that host then need no key step, and agents' git commands use the key anywhere, for example{" "}
          <code>git clone</code> in a chat without a project. {PRODUCT_NAME} keeps the private key encrypted and never shows it.
        </p>
      </MoreDetails>}

      {removed.map((item) => (
        <div key={item.id} role="status" className="flex items-start gap-2 rounded-md border border-amber-500/50 bg-amber-500/10 py-1 pl-3 pr-1 text-xs">
          <KeyRound aria-hidden className="mt-2.5 size-4 shrink-0 text-amber-700 dark:text-amber-300" />
          <p className="min-w-0 flex-1 break-words py-2">
            The account key for {item.host} was removed and {PRODUCT_NAME} deleted its private key.
            {item.fingerprint ? (
              <>
                {" "}
                Delete the public key <span className="break-all font-mono">{item.fingerprint}</span> from your account on {item.host} too.
              </>
            ) : null}
          </p>
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label="Dismiss reminder"
            className={cn(TOUCH_ICON_BUTTON, "shrink-0 text-muted-foreground")}
            onClick={() => setRemoved((current) => current.filter((entry) => entry.id !== item.id))}
          >
            <X className="size-4" />
          </Button>
        </div>
      ))}

      {hostsQuery.isLoading ? (
        <LoadingState label="Loading git hosts…" />
      ) : hostsQuery.isError && !loaded ? (
        <ErrorState message={apiErrorMessage(hostsQuery.error, "Could not load git hosts.")} onRetry={() => void hostsQuery.refetch()} />
      ) : (
        <CompactList
          items={hosts}
          label="Git hosts"
          getKey={labelOf}
          search={{ placeholder: "Search hosts", text: labelOf }}
          empty={<EmptyState>{team ? "No SSH keys yet." : "No git hosts yet. Add a host to use one key for all your repositories there."}</EmptyState>}
          renderItem={(host) => {
            const label = labelOf(host);
            const status = hostKeyStatus(host.hostKey);
            const busy = ui[label]?.busy ?? null;
            return (
              <ListRow
                title={<span className="font-mono">{label}</span>}
                openLabel={`Open ${label}`}
                onOpen={() => setOpenLabel(label)}
                badges={
                  <>
                    <StatusBadge tone={status.tone} title={status.title}>
                      {status.text}
                    </StatusBadge>
                    {host.pendingKey ? (
                      <StatusBadge tone="info" title="A replacement key is waiting for Check access">
                        Replacement pending
                      </StatusBadge>
                    ) : null}
                  </>
                }
                subtitle={
                  <>
                    <LastUsed value={host.key.lastUsedAt} /> · {projectCount(host.projects.length)}
                  </>
                }
                trailing={busy ? <Loader2 role="status" aria-label={`Working on ${label}`} className="size-4 animate-spin text-muted-foreground" /> : undefined}
                menu={
                  <RowMenu
                    label={`Actions for ${label}`}
                    items={[
                      {
                        label: "Check access",
                        icon: RefreshCw,
                        disabled: busy !== null,
                        onSelect: () => {
                          setOpenLabel(label);
                          void checkAccess(host);
                        },
                      },
                      {
                        label: "Replace key",
                        icon: KeyRound,
                        disabled: busy !== null || Boolean(host.pendingKey),
                        onSelect: () => {
                          setOpenLabel(label);
                          void replaceKey(host);
                        },
                      },
                      { label: "Remove", icon: Trash2, destructive: true, separated: true, disabled: busy !== null, onSelect: () => void removeHost(host) },
                    ]}
                  />
                }
              />
            );
          }}
        />
      )}

      <AddHostSheet
        open={adding}
        onOpenChange={setAdding}
        onAdded={(host) => {
          const label = labelOf(host);
          setJustAdded(label);
          setOpenLabel(label);
          toast(`Added ${label}`, { description: "Add its public key to your user account there, then Check access." });
        }}
      />

      <ResponsiveSheet
        open={openHost !== undefined}
        onOpenChange={(open) => {
          if (!open) setOpenLabel(null);
        }}
        title={openHost ? labelOf(openHost) : "Git host"}
        description={
          openHost ? (
            <>
              <LastUsed value={openHost.key.lastUsedAt} /> · {projectCount(openHost.projects.length)}
            </>
          ) : undefined
        }
        wide
      >
        {openHost ? (
          <GitHostDetails
            host={openHost}
            ui={ui[labelOf(openHost)] ?? EMPTY_UI}
            justAdded={justAdded === labelOf(openHost)}
            onRepositoryChange={(repository) => patch(labelOf(openHost), { repository })}
            onCheck={() => void checkAccess(openHost)}
            onReplace={() => void replaceKey(openHost)}
            onCancelReplacement={() => void cancelReplacement(openHost)}
            onRemove={() => void removeHost(openHost)}
          />
        ) : null}
      </ResponsiveSheet>
      {dialog}
    </SettingsSection>
  );
}
