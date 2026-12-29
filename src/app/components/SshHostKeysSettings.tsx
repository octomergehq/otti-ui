/**
 * Settings → Git → SSH host keys: the host keys the account confirmed, one per host and port, like
 * ~/.ssh/known_hosts: r5d connects to an SSH host only when it presents the key pinned for it. Each row names the
 * projects whose SSH remote uses the host and opens its details in a sheet (the pinned fingerprint, a changed key
 * waiting for confirmation, the projects). Remove forgets a key after a confirmation that says what waits until the
 * host's key is confirmed again.
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Loader2, Trash2 } from "lucide-react";
import { isErrorResponse, queryClient, type client } from "@/api/client";
import { useAccount } from "@/app/account-scope";
import { apiErrorMessage } from "@/api/api-error";
import { Button } from "@/components/ui/button";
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
  StatusBadge,
  TOUCH_BUTTON,
  useConfirm,
  type StatusTone,
} from "@/app/settings/settings-ui";
import { ProjectList } from "./GitHostsSettings";
import { HostKeyPanel, sshConnectLabel } from "./SshRemoteSetup";
import { hostLabel } from "./ssh-remote-helpers";
import { PRODUCT_NAME } from "@/app/product-name";

type HostKeyEntry = Awaited<ReturnType<typeof client.listGitSshHostKeys>>["payload"]["hostKeys"][number];
type HostKeyProjects = HostKeyEntry["projects"];
export const SSH_HOST_KEYS_QUERY_KEY = ["listGitSshHostKeys"];
const refreshHostKeys = () => {
  void queryClient.invalidateQueries({ queryKey: SSH_HOST_KEYS_QUERY_KEY });
  // Git hosts and the projects' remote settings show each host's key.
  void queryClient.invalidateQueries({ queryKey: ["listGitHosts"] });
  void queryClient.invalidateQueries({ queryKey: ["getProjectRepoConnection"] });
};
const labelOf = (entry: Pick<HostKeyEntry, "host" | "port">) => hostLabel(entry.host, entry.port);
const projectCount = (count: number) => (count === 0 ? "No projects" : count === 1 ? "1 project" : `${count} projects`);

/** What waits once a host's key is forgotten, in one sentence. */
const untilConfirmed = (label: string) =>
  `Until you confirm ${label}'s key again, Pull, Push, imports, remote reads and agents' git commands with ${PRODUCT_NAME}'s keys can't reach it.`;

function keyStatus(entry: HostKeyEntry): { text: string; title: string; tone: StatusTone } {
  return entry.observed
    ? { text: "Host key changed", title: "The host presented a different key than the pinned one: open it to review the new fingerprint", tone: "error" }
    : { text: "Confirmed", title: `You confirmed this host key ${formatDateTime(entry.confirmedAt)}`, tone: "ok" };
}

function ConfirmedWhen({ value }: { value: string | null }) {
  return <span title={formatDateTime(value)}>Confirmed {formatRelativeTime(value) ?? "earlier"}</span>;
}

/** What removing a host key means, for the confirmation: the key, what waits for it and who uses the host. */
function RemovalDescription({ entry }: { entry: HostKeyEntry }) {
  const label = labelOf(entry);
  const fingerprint = entry.fingerprints[0];
  return (
    <>
      <p>
        {PRODUCT_NAME} forgets the key{fingerprint ? (
          <>
            {" "}
            <span className="break-all font-mono">{fingerprint}</span>
          </>
        ) : null}{" "}
        you confirmed for {label}. {untilConfirmed(label)}
      </p>
      {entry.projects.length ? (
        <>
          <p className="font-medium text-foreground">
            {entry.projects.length === 1 ? "This project's remote uses" : `These ${entry.projects.length} projects' remotes use`} {label}:
          </p>
          <ProjectList projects={entry.projects} />
          <p>
            {entry.projects.length === 1 ? "Its last Check access is cleared, and the next one" : "Their last Check access is cleared, and the next one"} reads the key{" "}
            {label} presents and asks you to confirm it.
          </p>
        </>
      ) : (
        <p>No project's remote uses {label} now: {PRODUCT_NAME} asks you to confirm its key again when you next use it.</p>
      )}
      {entry.accountKey ? <p>Your account key for {label} stays, and is used there again once you confirm the host's key.</p> : null}
    </>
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

/** A host key's details: the pinned key (and a changed one to review), the projects on its host, and Remove. */
function HostKeyDetails({ entry, busy, onRemove }: { entry: HostKeyEntry; busy: boolean; onRemove: () => void }) {
  const label = labelOf(entry);
  return (
    <div className="min-w-0 space-y-5">
      <HostKeyPanel hostKey={entry} onChanged={() => refreshHostKeys()} />

      <DetailsSection title="Projects on this host">
        {entry.projects.length ? (
          <ProjectList projects={entry.projects} />
        ) : (
          <p className="text-xs text-muted-foreground">No project's remote uses {label} now.</p>
        )}
      </DetailsSection>

      {entry.accountKey || entry.connect ? (
        <DetailsSection title="Also on this host">
          <div className="space-y-1 text-xs text-muted-foreground">
            {entry.accountKey ? <p>Your account key for {label} (Git hosts): its Check access and agents' git commands connect with this host key.</p> : null}
            {entry.connect ? (
              <p>
                An SSH host alias: {PRODUCT_NAME} connects to <span className="font-mono text-foreground">{sshConnectLabel(entry.connect)}</span> for {label},
                which must present this key.
              </p>
            ) : null}
          </div>
        </DetailsSection>
      ) : null}

      <DetailsSection title="Remove">
        <p className="text-xs text-muted-foreground">
          {PRODUCT_NAME} forgets this key. {untilConfirmed(label)} The next Check access reads the key {label} presents and asks you to confirm it.
        </p>
        <Button type="button" size="sm" variant="outline" className={cn(TOUCH_BUTTON, "text-destructive")} onClick={onRemove} disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Trash2 className="size-4" />}
          Remove host key
        </Button>
      </DetailsSection>
    </div>
  );
}

/** Settings → Git → SSH host keys. */
export function SshHostKeysSettings() {
  const { api, client, key } = useAccount();
  const query = api.listGitSshHostKeys.useQuery({ queryKey: key(SSH_HOST_KEYS_QUERY_KEY), queryData: {} });
  const entries = query.data?.payload.hostKeys ?? [];
  const loaded = Boolean(query.data);
  const [openLabel, setOpenLabel] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const busyRef = useRef(false);
  const { confirm, dialog } = useConfirm();
  const openEntry = openLabel ? entries.find((entry) => labelOf(entry) === openLabel) : undefined;

  // A project's host key links to #ssh-host-keys: scroll once the list has loaded, after the router's own scroll handling.
  useEffect(() => {
    if (!loaded || typeof window === "undefined" || window.location.hash !== "#ssh-host-keys") return;
    const frame = window.requestAnimationFrame(() => document.getElementById("ssh-host-keys")?.scrollIntoView({ block: "start" }));
    return () => window.cancelAnimationFrame(frame);
  }, [loaded]);

  /** Forgets the key. With `confirmed`, the user saw that projects' remotes use the host; without, a 409 answers the
   * projects that do, for a second confirmation. */
  const removeKey = async (entry: HostKeyEntry, confirmed: boolean): Promise<HostKeyProjects | null> => {
    const label = labelOf(entry);
    if (busyRef.current) return null;
    busyRef.current = true;
    setBusy(label);
    try {
      const { payload } = await client.removeGitSshHostKey({
        query: { host: entry.host, port: entry.port, ...(confirmed ? { confirm: "true" as const } : {}) },
      });
      setOpenLabel((current) => (current === label ? null : current));
      if (payload.removed)
        toast(`Removed the host key of ${label}`, {
          description: payload.projects.length
            ? `Confirm its key again when Check access asks, in ${payload.projects.length === 1 ? `${payload.projects[0]!.slug}'s` : "each project's"} settings.`
            : `${PRODUCT_NAME} asks you to confirm its key again when you next use it.`,
        });
      else toast(`${label} has no confirmed host key now`);
      return null;
    } catch (cause) {
      const projects = isErrorResponse(cause) && cause.status === 409 ? (cause.payload as { projects?: HostKeyProjects }).projects : undefined;
      if (Array.isArray(projects) && projects.length) return projects;
      toast.error(`Could not remove the host key of ${label}`, apiErrorMessage(cause, "Try again."));
      return null;
    } finally {
      busyRef.current = false;
      setBusy(null);
      refreshHostKeys();
    }
  };

  const remove = async (entry: HostKeyEntry) => {
    const label = labelOf(entry);
    if (busyRef.current) return;
    const confirmed = await confirm({
      title: `Remove the host key of ${label}?`,
      description: <RemovalDescription entry={entry} />,
      confirmLabel: "Remove host key",
      destructive: true,
    });
    if (!confirmed) return;
    // A remote added since the list was read is answered here, for its own confirmation.
    const appeared = await removeKey(entry, entry.projects.length > 0);
    if (!appeared) return;
    const anyway = await confirm({
      title: `Projects use ${label}`,
      description: (
        <>
          <p className="font-medium text-foreground">
            {appeared.length === 1 ? "This project's remote uses" : `These ${appeared.length} projects' remotes use`} {label}:
          </p>
          <ProjectList projects={appeared} />
          <p>
            {untilConfirmed(label)} {appeared.length === 1 ? "Its" : "Their"} last Check access is cleared, and the next one asks you to confirm its key.
          </p>
        </>
      ),
      confirmLabel: "Remove anyway",
      destructive: true,
    });
    if (anyway) await removeKey(entry, true);
  };

  return (
    <SettingsSection
      id="ssh-host-keys"
      title="SSH host keys"
      description={`The host keys you confirmed, like ~/.ssh/known_hosts: ${PRODUCT_NAME} connects to an SSH host only when it presents its key.`}
      docs={{ page: "platform/git-remotes", anchor: "the-host-key" }}
    >
      <MoreDetails summary="How host keys work">
        <p>
          The first time {PRODUCT_NAME} connects to an SSH host for you, it shows the host's key fingerprint for you to confirm; github.com, gitlab.com
          and bitbucket.org publish theirs, so {PRODUCT_NAME} pins those without asking and they aren't listed here. If a host later presents another
          key, its remotes stop with a host key changed error until you review the new one.
        </p>
        <p>
          Removing a key makes {PRODUCT_NAME} forget it. Until you confirm the host's key again, Pull, Push, imports, remote reads and agents' git commands
          with {PRODUCT_NAME}'s keys can't reach the host, and the next Check access reads the key the host presents and asks you to confirm it.
        </p>
      </MoreDetails>

      {query.isLoading ? (
        <LoadingState label="Loading host keys…" />
      ) : query.isError && !loaded ? (
        <ErrorState message={apiErrorMessage(query.error, "Could not load host keys.")} onRetry={() => void query.refetch()} />
      ) : (
        <CompactList
          items={entries}
          label="SSH host keys"
          getKey={labelOf}
          search={{ placeholder: "Search host keys", text: (entry) => `${labelOf(entry)} ${entry.fingerprints.join(" ")}` }}
          empty={<EmptyState>No confirmed host keys. Check access asks you to confirm a host's key the first time {PRODUCT_NAME} connects to it.</EmptyState>}
          renderItem={(entry) => {
            const label = labelOf(entry);
            const status = keyStatus(entry);
            return (
              <ListRow
                title={<span className="font-mono">{label}</span>}
                openLabel={`Open ${label}`}
                onOpen={() => setOpenLabel(label)}
                badges={
                  <StatusBadge tone={status.tone} title={status.title}>
                    {status.text}
                  </StatusBadge>
                }
                subtitle={
                  <>
                    <ConfirmedWhen value={entry.confirmedAt} /> · {projectCount(entry.projects.length)}
                  </>
                }
                trailing={busy === label ? <Loader2 role="status" aria-label={`Working on ${label}`} className="size-4 animate-spin text-muted-foreground" /> : undefined}
                menu={
                  <RowMenu
                    label={`Actions for ${label}`}
                    items={[{ label: "Remove", icon: Trash2, destructive: true, disabled: busy !== null, onSelect: () => void remove(entry) }]}
                  />
                }
              />
            );
          }}
        />
      )}

      <ResponsiveSheet
        open={openEntry !== undefined}
        onOpenChange={(open) => {
          if (!open) setOpenLabel(null);
        }}
        title={openEntry ? labelOf(openEntry) : "SSH host key"}
        description={
          openEntry ? (
            <>
              <ConfirmedWhen value={openEntry.confirmedAt} /> · {projectCount(openEntry.projects.length)}
            </>
          ) : undefined
        }
        wide
      >
        {openEntry ? <HostKeyDetails entry={openEntry} busy={busy === labelOf(openEntry)} onRemove={() => void remove(openEntry)} /> : null}
      </ResponsiveSheet>
      {dialog}
    </SettingsSection>
  );
}
