/**
 * Settings → Git → SSH host aliases: per host and port that remote URLs name, the
 * address r5d connects to instead, like `HostName` and `Port` in an SSH config's `Host` block. Rows with a ⋯ menu;
 * Add alias and Edit open a sheet, which shows the host key r5d read at the alias's address for confirmation.
 */
import { useState } from "react";
import { ArrowRight, Loader2, Pencil, Plus, Trash2 } from "lucide-react";
import { queryClient, type client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "@/components/ui/toast";
import { cn } from "@/lib/utils";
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
import { HostKeyPanel, sshConnectLabel as connectLabel } from "./SshRemoteSetup";
import { hostLabel, type GitSshHostKeyView } from "./ssh-remote-helpers";
import { PRODUCT_NAME } from "@/app/product-name";

type AliasView = Awaited<ReturnType<typeof client.listGitHostAliases>>["payload"]["aliases"][number];
export const SSH_HOST_ALIASES_QUERY_KEY = ["listGitHostAliases"];
const refreshAliases = () => {
  void queryClient.invalidateQueries({ queryKey: SSH_HOST_ALIASES_QUERY_KEY });
  // Remote panels and Git hosts show where r5d connects.
  void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection"] });
  void queryClient.invalidateQueries({ queryKey: ["listGitHosts"] });
};

const NAME = /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)*$/;
const portOf = (value: string | undefined) => (value === undefined ? 22 : Number(value));
const validPort = (port: number) => Number.isInteger(port) && port >= 1 && port <= 65535;

/** The host remote URLs name, as entered: `host` or `host:port`. */
function parseAliasHost(value: string): { host: string; port: number } | { problem: string } | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  const match = /^([^:/@\s]+)(?::(\d{1,5}))?$/.exec(text);
  if (!match || !NAME.test(match[1]!)) return { problem: "Enter the host name as your remote URLs name it, such as gitlab.example.com, with :port if they name one." };
  const port = portOf(match[2]);
  return validPort(port) ? { host: match[1]!, port } : { problem: "The port must be a number from 1 to 65535." };
}

/** Where r5d connects, as entered: a host name or IPv4 address with an optional `:port`, or an IPv6 address, in
 * brackets when it has a port. */
function parseConnect(value: string): { host: string; port: number } | { problem: string } | null {
  const text = value.trim().toLowerCase();
  if (!text) return null;
  const bracketed = /^\[([0-9a-f:.]+)\](?::(\d{1,5}))?$/.exec(text);
  const bare6 = !bracketed && (text.match(/:/g)?.length ?? 0) > 1 && /^[0-9a-f:.]+$/.test(text) ? text : null;
  const named = bracketed || bare6 ? null : /^([a-z0-9.-]+)(?::(\d{1,5}))?$/.exec(text);
  const host = bracketed?.[1] ?? bare6 ?? named?.[1];
  const port = portOf(bracketed?.[2] ?? named?.[2]);
  if (!host || (named && !NAME.test(host))) return { problem: "Enter a host name or an IP address, such as 192.168.123.123 or 192.168.123.123:2222." };
  return validPort(port) ? { host, port } : { problem: "The port must be a number from 1 to 65535." };
}

/** The add and edit sheet; the list mounts one per alias it edits (`key`), so its fields start from that alias. */
function AliasSheet({ editing, open, onOpenChange }: { editing: AliasView | null; open: boolean; onOpenChange: (open: boolean) => void }) {
  const { client } = useAccount();
  const [hostValue, setHostValue] = useState(() => (editing ? hostLabel(editing.host, editing.port) : ""));
  const [connectValue, setConnectValue] = useState(() => (editing ? connectLabel({ host: editing.hostName, port: editing.hostPort }) : ""));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<{ alias: AliasView; hostKey: GitSshHostKeyView } | null>(null);
  const { claimedHosts } = useGitProviders();
  const host = parseAliasHost(hostValue);
  const connect = parseConnect(connectValue);
  const claimed = host && !("problem" in host) ? claimedHosts.get(host.host) : undefined;
  const sameAddress = host && connect && !("problem" in host) && !("problem" in connect) && host.host === connect.host && host.port === connect.port;
  const problem =
    (host && "problem" in host ? host.problem : null) ??
    (claimed ? `${host && !("problem" in host) ? host.host : "This host"} uses your ${claimed.name} connection; host aliases are for SSH hosts.` : null) ??
    (connect && "problem" in connect ? connect.problem : null) ??
    (sameAddress ? "An alias connects somewhere else than the host itself." : null);
  const ready = Boolean(host && connect && !problem);

  const close = (next: boolean) => {
    if (!next) {
      setHostValue(editing ? hostLabel(editing.host, editing.port) : "");
      setConnectValue(editing ? connectLabel({ host: editing.hostName, port: editing.hostPort }) : "");
      setError(null);
      setSaved(null);
    }
    onOpenChange(next);
  };

  const submit = async () => {
    if (!ready || busy || !host || !connect || "problem" in host || "problem" in connect) return;
    setBusy(true);
    setError(null);
    try {
      if (editing && (editing.host !== host.host || editing.port !== host.port))
        await client.deleteGitHostAlias({ query: { host: editing.host, port: editing.port } });
      const { payload } = await client.setGitHostAlias({ body: { host: host.host, port: host.port, hostName: connect.host, hostPort: connect.port } });
      refreshAliases();
      setSaved(payload);
      toast(`${hostLabel(payload.alias.host, payload.alias.port)} → ${connectLabel({ host: payload.alias.hostName, port: payload.alias.hostPort })}`, {
        description: `${PRODUCT_NAME} connects to this address for the host from now on.`,
      });
    } catch (cause) {
      setError(apiErrorMessage(cause, "Could not save the alias."));
    } finally {
      setBusy(false);
    }
  };

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title={editing ? `Alias for ${hostLabel(editing.host, editing.port)}` : "Add SSH host alias"}
      description={`Like HostName and Port in ~/.ssh/config: remote URLs keep the host's name, and ${PRODUCT_NAME} connects to this address instead.`}
      dismissible={!busy}
      error={error}
      footer={
        saved ? (
          <Button type="button" className={TOUCH_BUTTON} onClick={() => close(false)}>
            Done
          </Button>
        ) : (
          <>
            <Button type="button" variant="ghost" className={TOUCH_BUTTON} onClick={() => close(false)} disabled={busy}>
              Cancel
            </Button>
            <Button type="submit" form="ssh-host-alias-form" className={TOUCH_BUTTON} disabled={!ready || busy}>
              {busy ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
              Save alias
            </Button>
          </>
        )
      }
    >
      {saved ? (
        <div className="space-y-3">
          <p className="text-sm">
            {PRODUCT_NAME} connects to <span className="font-mono">{connectLabel({ host: saved.alias.hostName, port: saved.alias.hostPort })}</span> for{" "}
            <span className="font-mono">{hostLabel(saved.alias.host, saved.alias.port)}</span>. Its host key is still the one pinned for{" "}
            {hostLabel(saved.alias.host, saved.alias.port)}:
          </p>
          <HostKeyPanel hostKey={saved.hostKey} onChanged={() => refreshAliases()} />
        </div>
      ) : (
        <form
          id="ssh-host-alias-form"
          className="space-y-4"
          onSubmit={(event) => {
            event.preventDefault();
            void submit();
          }}
        >
          <div className="grid gap-3 sm:grid-cols-[1fr_auto_1fr] sm:items-end">
            <div className="grid gap-1.5">
              <Label htmlFor="ssh-alias-host">Host in remote URLs</Label>
              <Input
                id="ssh-alias-host"
                autoFocus
                value={hostValue}
                onChange={(event) => setHostValue(event.target.value)}
                placeholder="gitlab.example.com"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                disabled={busy}
                className="h-11 font-mono text-sm md:h-9"
              />
            </div>
            <ArrowRight aria-hidden className="hidden size-4 text-muted-foreground sm:mb-2.5 sm:block" />
            <div className="grid gap-1.5">
              <Label htmlFor="ssh-alias-connect">Connect to</Label>
              <Input
                id="ssh-alias-connect"
                value={connectValue}
                onChange={(event) => setConnectValue(event.target.value)}
                placeholder="192.168.123.123:2222"
                spellCheck={false}
                autoCapitalize="off"
                autoComplete="off"
                disabled={busy}
                className="h-11 font-mono text-sm md:h-9"
              />
            </div>
          </div>
          <p className={cn("text-xs", problem ? "text-destructive" : "text-muted-foreground")}>
            {problem ??
              `The host as git@host:group/repo.git names it (add :port for ssh:// URLs that name one), and the host name or IP address with the SSH port ${PRODUCT_NAME} connects to.`}
          </p>
        </form>
      )}
    </ResponsiveSheet>
  );
}

/** Settings → Git → SSH host aliases. */
export function SshHostAliasesSettings() {
  const { api, client, key } = useAccount();
  const query = api.listGitHostAliases.useQuery({ queryKey: key(SSH_HOST_ALIASES_QUERY_KEY), queryData: {} });
  const aliases = query.data?.payload.aliases ?? [];
  const loaded = Boolean(query.data);
  const [sheet, setSheet] = useState<{ open: boolean; editing: AliasView | null }>({ open: false, editing: null });
  const [busy, setBusy] = useState<string | null>(null);
  const { confirm, dialog } = useConfirm();
  const keyOf = (alias: AliasView) => hostLabel(alias.host, alias.port);

  const remove = async (alias: AliasView) => {
    const label = keyOf(alias);
    const confirmed = await confirm({
      title: `Remove the alias for ${label}?`,
      description: <p>{PRODUCT_NAME} connects to {label} by its own name and port again, for imports, Pull, Push and agents' git commands.</p>,
      confirmLabel: "Remove alias",
      destructive: true,
    });
    if (!confirmed) return;
    setBusy(label);
    try {
      await client.deleteGitHostAlias({ query: { host: alias.host, port: alias.port } });
      refreshAliases();
      toast(`Removed the alias for ${label}`);
    } catch (cause) {
      toast.error(`Could not remove the alias for ${label}`, apiErrorMessage(cause, "Try again."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <SettingsSection
      id="ssh-host-aliases"
      title="SSH host aliases"
      description={`Where ${PRODUCT_NAME} connects for a host your SSH remote URLs name, like HostName and Port in ~/.ssh/config.`}
      docs={{ page: "platform/git-remotes", anchor: "ssh-host-aliases" }}
      actions={
        <Button type="button" size="sm" className={TOUCH_BUTTON} disabled={!loaded} onClick={() => setSheet({ open: true, editing: null })}>
          <Plus className="size-4" />
          Add alias
        </Button>
      }
    >
      <MoreDetails summary="How aliases work">
        <p>
          Remote URLs keep the host's name, such as <code>git@gitlab.example.com:group/repo.git</code>, and the host's keys and pinned host key stay its
          own. {PRODUCT_NAME} connects to the alias's address instead: from its server for imports, Check access and remote reads, from your workers for Pull and
          Push, and in your agents' git commands that use {PRODUCT_NAME}'s keys. Each of those must reach the address; change the alias when the address changes.
        </p>
      </MoreDetails>
      {query.isLoading ? (
        <LoadingState label="Loading host aliases…" />
      ) : query.isError && !loaded ? (
        <ErrorState message={apiErrorMessage(query.error, "Could not load host aliases.")} onRetry={() => void query.refetch()} />
      ) : (
        <CompactList
          items={aliases}
          label="SSH host aliases"
          getKey={keyOf}
          search={{ placeholder: "Search aliases", text: (alias) => `${keyOf(alias)} ${alias.hostName}` }}
          empty={<EmptyState>No aliases: {PRODUCT_NAME} connects to each SSH host by its own name and port.</EmptyState>}
          renderItem={(alias) => {
            const label = keyOf(alias);
            const updated = formatRelativeTime(alias.updatedAt);
            return (
              <ListRow
                title={
                  <span className="font-mono">
                    {label} → {connectLabel({ host: alias.hostName, port: alias.hostPort })}
                  </span>
                }
                openLabel={`Edit the alias for ${label}`}
                onOpen={() => setSheet({ open: true, editing: alias })}
                subtitle={updated ? <span title={formatDateTime(alias.updatedAt)}>Changed {updated}</span> : undefined}
                trailing={busy === label ? <Loader2 role="status" aria-label={`Working on ${label}`} className="size-4 animate-spin text-muted-foreground" /> : undefined}
                menu={
                  <RowMenu
                    label={`Actions for ${label}`}
                    items={[
                      { label: "Edit", icon: Pencil, disabled: busy !== null, onSelect: () => setSheet({ open: true, editing: alias }) },
                      { label: "Remove", icon: Trash2, destructive: true, separated: true, disabled: busy !== null, onSelect: () => void remove(alias) },
                    ]}
                  />
                }
              />
            );
          }}
        />
      )}
      <AliasSheet
        key={sheet.editing ? `edit:${keyOf(sheet.editing)}:${sheet.editing.updatedAt}` : "new"}
        editing={sheet.editing}
        open={sheet.open}
        onOpenChange={(open) => setSheet((current) => ({ open, editing: open ? current.editing : null }))}
      />
      {dialog}
    </SettingsSection>
  );
}
