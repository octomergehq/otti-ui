/**
 * Settings → Git → HTTPS hosts: the account's username and access token per git
 * host and port, for every HTTPS remote there without a credential of its own and for agents' git commands anywhere.
 * Rows with a ⋯ menu; Add host and a row open a sheet (replace the credential, check access on a repository, the
 * projects that use it).
 */
import { useState } from "react";
import { Link } from "@richie-router/react";
import { Globe, Loader2, Plus, RefreshCw, Trash2 } from "lucide-react";
import { isErrorResponse, queryClient, type client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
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
  TOUCH_BUTTON,
  useConfirm,
} from "@/app/settings/settings-ui";
import { useGitProviders } from "@/app/git-providers/git-providers";
import { AccessRow } from "./SshRemoteSetup";
import { HttpsCredentialFields, httpsCredentialProblem, httpsHostLabel } from "./HttpsRemoteSetup";
import { formatWhen } from "./ssh-remote-helpers";
import { PRODUCT_NAME } from "@/app/product-name";

type HostView = Awaited<ReturnType<typeof client.listGitHttpsHosts>>["payload"]["hosts"][number];
type HostCheck = Awaited<ReturnType<typeof client.checkGitHttpsHostAccess>>["payload"]["check"];
export const HTTPS_HOSTS_QUERY_KEY = ["listGitHttpsHosts"];
const refreshHosts = () => {
  void queryClient.invalidateQueries({ queryKey: HTTPS_HOSTS_QUERY_KEY });
  // Remote panels show which credential each HTTPS remote uses.
  void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection"] });
};
const labelOf = (host: Pick<HostView, "host" | "port">) => httpsHostLabel(host.host, host.port);
const projectCount = (count: number) => (count === 0 ? "No projects" : count === 1 ? "1 project" : `${count} projects`);
const NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;

/** A host the user entered: `host` or `host:port`, or the origin of an https URL. */
function parseHostInput(value: string): { host: string; port: number } | { problem: string } | null {
  let text = value.trim().toLowerCase();
  if (!text) return null;
  const url = /^https:\/\/([^/?#]+)/.exec(text);
  if (url) text = url[1]!;
  const match = /^([^:/@\s]+)(?::(\d{1,5}))?$/.exec(text);
  if (!match || !NAME.test(match[1]!)) return { problem: "Enter the host's name, such as gitlab.company.com, with :port if its HTTPS port is not 443." };
  const port = match[2] ? Number(match[2]) : 443;
  if (!Number.isInteger(port) || port < 1 || port > 65535) return { problem: "The port must be a number from 1 to 65535." };
  return { host: match[1]!, port };
}

function LastUsed({ value }: { value: string | null }) {
  const relative = formatRelativeTime(value);
  return relative ? <span title={formatDateTime(value)}>Last used {relative}</span> : <span>Never used</span>;
}

/** Adding a host, or replacing a host's credential (`host` given). */
function CredentialSheet({ host, open, onOpenChange }: { host: HostView | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { client } = useAccount();
  const [hostValue, setHostValue] = useState(() => (host ? labelOf(host) : ""));
  const [username, setUsername] = useState("");
  const [token, setToken] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { claimedHosts } = useGitProviders();
  const parsed = parseHostInput(hostValue);
  const claimed = parsed && !("problem" in parsed) ? claimedHosts.get(parsed.host) : undefined;
  const problem =
    (parsed && "problem" in parsed ? parsed.problem : null) ??
    (claimed && parsed && !("problem" in parsed) ? `${parsed.host} uses your ${claimed.name} connection; HTTPS credentials are for other git hosts.` : null) ??
    (token ? httpsCredentialProblem(username, token) : null);
  const ready = Boolean(parsed && !("problem" in parsed) && token && !problem);

  const close = (next: boolean) => {
    if (!next) {
      setHostValue(host ? labelOf(host) : "");
      setUsername("");
      setToken("");
      setError(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!ready || busy || !parsed || "problem" in parsed) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.setGitHttpsHost({ body: { host: parsed.host, port: parsed.port, ...(username.trim() ? { username: username.trim() } : {}), token } });
      refreshHosts();
      toast(host ? `Replaced the credential for ${labelOf(payload)}` : `Added ${labelOf(payload)}`, {
        description: "HTTPS remotes there without a credential of their own use it, and so do your agents' git commands.",
      });
      close(false);
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save the credential."));
    } finally {
      setBusy(false);
    }
  };

  const label = parsed && !("problem" in parsed) ? httpsHostLabel(parsed.host, parsed.port) : null;
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title={host ? `Replace the credential for ${labelOf(host)}` : "Add HTTPS host"}
      description="A username and access token for every HTTPS remote on this host without a credential of its own, and for your agents' git commands anywhere."
      dismissible={!busy}
      error={error}
      footer={
        <>
          <Button type="button" variant="ghost" className={TOUCH_BUTTON} onClick={() => close(false)} disabled={busy}>
            Cancel
          </Button>
          <Button type="submit" form="https-host-form" className={TOUCH_BUTTON} disabled={!ready || busy}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
            {host ? "Replace credential" : "Add host"}
          </Button>
        </>
      }
    >
      <form
        id="https-host-form"
        className="space-y-4"
        onSubmit={(event) => {
          event.preventDefault();
          void submit();
        }}
      >
        {host ? null : (
          <div className="grid gap-1.5">
            <Label htmlFor="https-host-name">Host</Label>
            <Input
              id="https-host-name"
              autoFocus
              value={hostValue}
              onChange={(event) => setHostValue(event.target.value)}
              placeholder="gitlab.company.com"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              disabled={busy}
              aria-invalid={Boolean(parsed && "problem" in parsed)}
              className="h-11 font-mono text-sm md:h-9"
            />
            <p className={cn("text-xs", parsed && "problem" in parsed ? "text-destructive" : "text-muted-foreground")}>
              {parsed && "problem" in parsed ? parsed.problem : "The host's name, with :port if its HTTPS port is not 443."}
            </p>
          </div>
        )}
        <HttpsCredentialFields
          idPrefix="https-host"
          host={label}
          username={username}
          token={token}
          onUsername={setUsername}
          onToken={setToken}
          disabled={busy}
          problem={parsed && "problem" in parsed ? null : problem}
          optional={false}
        />
      </form>
    </ResponsiveSheet>
  );
}

/** A host's details: its credential, Check access on a repository, and its projects. */
function HostDetails({ host, onReplace, onRemove }: { host: HostView; onReplace: () => void; onRemove: () => void }) {
  const { client } = useAccount();
  const label = labelOf(host);
  const [repository, setRepository] = useState("");
  const [busy, setBusy] = useState(false);
  const [check, setCheck] = useState<HostCheck | null>(null);
  const [error, setError] = useState<string | null>(null);

  const checkAccess = async () => {
    if (busy || !repository.trim()) return;
    setBusy(true);
    setError(null);
    try {
      const { payload } = await client.checkGitHttpsHostAccess({ body: { host: host.host, port: host.port, repository: repository.trim() } });
      setCheck(payload.check);
      refreshHosts();
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not check access."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="min-w-0 space-y-5">
      <dl className="grid gap-x-4 gap-y-0.5 text-xs text-muted-foreground sm:grid-cols-[auto_1fr]">
        <dt>Username</dt>
        <dd className="min-w-0 break-all font-mono text-foreground">{host.username}</dd>
        <dt>Access token</dt>
        <dd>saved {formatWhen(host.createdAt)}, kept encrypted and never shown</dd>
        <dt>Last used</dt>
        <dd>{formatWhen(host.lastUsedAt, "not used yet")}</dd>
      </dl>
      <div className="flex flex-wrap gap-2">
        <Button type="button" size="sm" variant="outline" className={TOUCH_BUTTON} onClick={onReplace} disabled={busy}>
          <RefreshCw className="size-4" />
          Replace credential
        </Button>
        <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "text-destructive")} onClick={onRemove} disabled={busy}>
          <Trash2 className="size-4" />
          Remove
        </Button>
      </div>

      <section className="space-y-2">
        <h3 className="text-xs font-medium text-muted-foreground">Projects using this credential</h3>
        {host.projects.length ? (
          <ul className="space-y-0.5 text-xs">
            {host.projects.map((project) => (
              <li key={project.id} className="min-w-0">
                <Link to={APP_ROUTE_PATHS.projectSettings} params={{ projectId: project.id }} className="font-mono text-primary underline-offset-4 hover:underline">
                  {project.slug}
                </Link>{" "}
                <span className="break-all text-muted-foreground">{project.url}</span>
              </li>
            ))}
          </ul>
        ) : (
          <p className="text-xs text-muted-foreground">
            None yet. HTTPS remotes added from {label} use it unless you give them credentials of their own; agents' git commands use it anywhere.
          </p>
        )}
      </section>

      <section className="space-y-2">
        <h3 className="text-xs font-medium text-muted-foreground">Check access</h3>
        <form
          className="flex flex-wrap items-end gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            void checkAccess();
          }}
        >
          <div className="grid min-w-[14rem] flex-1 gap-1">
            <Label htmlFor={`https-host-check-${label}`} className="text-xs text-muted-foreground">
              Repository: path or HTTPS URL
            </Label>
            <Input
              id={`https-host-check-${label}`}
              value={repository}
              onChange={(event) => setRepository(event.target.value)}
              placeholder="group/repo.git"
              spellCheck={false}
              autoCapitalize="off"
              autoComplete="off"
              className="h-11 font-mono text-sm md:h-8"
            />
          </div>
          <Button type="submit" size="sm" className={TOUCH_BUTTON} disabled={busy || !repository.trim()}>
            {busy ? <Loader2 className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            Check access
          </Button>
        </form>
        <p className="text-xs text-muted-foreground">Reads the repository with this credential, and tests write access with a dry-run push, which changes nothing.</p>
        {error ? (
          <p role="alert" className="text-xs text-destructive">
            {error}
          </p>
        ) : null}
        {check ? (
          <div className="space-y-1 rounded-md border p-3">
            <p className="text-xs text-muted-foreground">
              Repository <span className="break-all font-mono">{check.repository}</span>
            </p>
            <AccessRow label="Read" result={check.read} notTested="not tested" />
            <AccessRow label="Write" result={check.write} notTested="not tested (read access failed)" />
            <p className="pt-1 text-xs text-muted-foreground">Checked {formatWhen(check.checkedAt)}</p>
          </div>
        ) : null}
      </section>
    </div>
  );
}

/** Settings → Git → HTTPS hosts. */
export function HttpsHostsSettings() {
  const { api, client, key, team } = useAccount();
  const query = api.listGitHttpsHosts.useQuery({ queryKey: key(HTTPS_HOSTS_QUERY_KEY), queryData: {} });
  const hosts = query.data?.payload.hosts ?? [];
  const loaded = Boolean(query.data);
  const [sheet, setSheet] = useState<{ open: boolean; host: HostView | null }>({ open: false, host: null });
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  const openHost = openLabel ? hosts.find((host) => labelOf(host) === openLabel) : undefined;
  const { confirm, dialog } = useConfirm();

  const remove = async (host: HostView) => {
    const label = labelOf(host);
    const confirmed = await confirm({
      title: `Remove your credential for ${label}?`,
      description: <p>{PRODUCT_NAME} deletes its token: HTTPS remotes that use it, and agents' git commands, no longer reach {label} with it.</p>,
      confirmLabel: "Remove credential",
      destructive: true,
    });
    if (!confirmed) return;
    const attempt = async (force: boolean) => {
      try {
        await client.deleteGitHttpsHost({ query: { host: host.host, port: host.port, ...(force ? { confirm: "true" as const } : {}) } });
        setOpenLabel((current) => (current === label ? null : current));
        refreshHosts();
        toast(`Removed the credential for ${label}`, { description: "If nothing else uses the token, revoke it on the host too." });
        return null;
      } catch (cause) {
        const projects = isErrorResponse(cause) && cause.status === 409 ? (cause.payload as { projects?: HostView["projects"] }).projects : undefined;
        if (Array.isArray(projects) && projects.length) return { error: apiErrorMessage(cause, "Projects use this credential."), projects };
        toast.error(`Could not remove the credential for ${label}`, apiErrorMessage(cause, "Try again."));
        return null;
      }
    };
    const inUse = await attempt(false);
    if (!inUse) return;
    const anyway = await confirm({
      title: `Projects use the credential for ${label}`,
      description: (
        <>
          <p className="font-medium text-destructive">{inUse.error}</p>
          <ul className="space-y-0.5 text-xs">
            {inUse.projects.map((project) => (
              <li key={project.id} className="font-mono">
                {project.slug}
              </li>
            ))}
          </ul>
          <p>These projects reach their remote without credentials (Pull, Push and agents' git commands to it) until each has credentials again.</p>
        </>
      ),
      confirmLabel: "Remove anyway",
      destructive: true,
    });
    if (anyway) await attempt(true);
  };

  return (
    <SettingsSection
      id="https-hosts"
      title={team ? "Access tokens" : "HTTPS hosts"}
      description={team ? `For ${team.name}'s repositories reached over HTTPS.` : "Account credentials for git hosts you reach over HTTPS: a username and access token per host."}
      docs={{ page: "platform/git-remotes", anchor: "https-hosts-account-credentials" }}
      actions={
        <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={!loaded} onClick={() => setSheet({ open: true, host: null })}>
          <Plus className="size-4" />
          Add host
        </Button>
      }
    >
      {team ? null : <MoreDetails summary="How HTTPS hosts work">
        <p>
          A project's HTTPS remote uses its own credential when you give it one, else your credential for its host here, else none (a public
          repository). Your agents' git commands use these credentials anywhere, for example <code>git clone</code> in a chat without a project. {PRODUCT_NAME}
          keeps tokens encrypted and never shows them; a token acts as you on its host, so give it only the access {PRODUCT_NAME} needs.
        </p>
      </MoreDetails>}
      {query.isLoading ? (
        <LoadingState label="Loading HTTPS hosts…" />
      ) : query.isError && !loaded ? (
        <ErrorState message={apiErrorMessage(query.error, "Could not load HTTPS hosts.")} onRetry={() => void query.refetch()} />
      ) : (
        <CompactList
          items={hosts}
          label="HTTPS hosts"
          getKey={labelOf}
          search={{ placeholder: "Search hosts", text: labelOf }}
          empty={<EmptyState>{team ? "No access tokens yet." : "No HTTPS hosts yet. Add one to use one access token for all your repositories there."}</EmptyState>}
          renderItem={(host) => {
            const label = labelOf(host);
            return (
              <ListRow
                title={
                  <span className="inline-flex items-center gap-1.5 font-mono">
                    <Globe aria-hidden className="size-3.5 text-muted-foreground" />
                    {label}
                  </span>
                }
                openLabel={`Open ${label}`}
                onOpen={() => setOpenLabel(label)}
                subtitle={
                  <>
                    <span className="font-mono">{host.username}</span> · <LastUsed value={host.lastUsedAt} /> · {projectCount(host.projects.length)}
                  </>
                }
                menu={
                  <RowMenu
                    label={`Actions for ${label}`}
                    items={[
                      { label: "Replace credential", icon: RefreshCw, onSelect: () => setSheet({ open: true, host }) },
                      { label: "Remove", icon: Trash2, destructive: true, separated: true, onSelect: () => void remove(host) },
                    ]}
                  />
                }
              />
            );
          }}
        />
      )}
      <CredentialSheet
        key={sheet.host ? `replace:${labelOf(sheet.host)}` : "new"}
        host={sheet.host}
        open={sheet.open}
        onOpenChange={(open) => setSheet((current) => ({ open, host: open ? current.host : null }))}
      />
      <ResponsiveSheet open={openHost !== undefined} onOpenChange={(open) => (open ? undefined : setOpenLabel(null))} title={openHost ? labelOf(openHost) : "HTTPS host"} wide>
        {openHost ? <HostDetails host={openHost} onReplace={() => setSheet({ open: true, host: openHost })} onRemove={() => void remove(openHost)} /> : null}
      </ResponsiveSheet>
      {dialog}
    </SettingsSection>
  );
}
